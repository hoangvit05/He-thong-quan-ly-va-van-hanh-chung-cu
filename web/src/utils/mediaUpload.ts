import type { ApiEnvelope } from './auth';

export const MEDIA_ENDPOINT_PATHS = {
  SIGNATURE: '/api/media/signature',
  CONFIRM: '/api/media/confirm',
  ACCESS: (publicId: string) =>
    `/api/media/access/${publicId
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/')}`,
} as const;

export type MediaResourceType = 'image' | 'video';
export type MediaPurpose = 'tickets' | 'materials' | 'announcements';
export type UploadStage = 'idle' | 'signing' | 'uploading' | 'confirming' | 'confirmed' | 'error';

export const WEB_MEDIA_LIMITS: Record<MediaResourceType, number> = {
  image: 5 * 1024 * 1024, // 5 MB
  video: 20 * 1024 * 1024, // 20 MB
};

export const ALLOWED_MEDIA_FORMATS: Record<MediaResourceType, readonly string[]> = {
  image: ['jpg', 'jpeg', 'png', 'webp'],
  video: ['mp4', 'mov'],
};

const MIME_TO_MEDIA_INFO: Record<string, { resourceType: MediaResourceType; format: string }> = {
  'image/jpeg': { resourceType: 'image', format: 'jpg' },
  'image/jpg': { resourceType: 'image', format: 'jpg' },
  'image/png': { resourceType: 'image', format: 'png' },
  'image/webp': { resourceType: 'image', format: 'webp' },
  'video/mp4': { resourceType: 'video', format: 'mp4' },
  'video/quicktime': { resourceType: 'video', format: 'mov' },
};

export interface UploadCandidateFile {
  name: string;
  type: string;
  size: number;
}

export interface MediaFileValidationResult {
  isValid: boolean;
  resourceType?: MediaResourceType;
  format?: string;
  errorCode?:
    | 'INVALID_FILE'
    | 'EMPTY_FILE'
    | 'INVALID_MIME_TYPE'
    | 'INVALID_EXTENSION'
    | 'MIME_EXTENSION_MISMATCH'
    | 'FILE_TOO_LARGE';
  error?: string;
}

export interface UploadSignatureResponse {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  publicId: string;
  resourceType: MediaResourceType;
  deliveryType: 'upload' | 'authenticated';
  uploadUrl: string;
  allowedFormats: string[];
  maxFileSize: number;
  tags: string;
  context: string;
  intentToken: string;
}

export interface ConfirmedMediaAsset {
  publicId: string;
  secureUrl: string;
  resourceType: MediaResourceType;
  format: string;
  bytes: number;
  purpose: MediaPurpose;
  ticketId?: number;
  uploaderId?: number;
  width?: number;
  height?: number;
  duration?: number;
  confirmedAt?: string;
}

export interface PendingMediaConfirm {
  publicId: string;
  intentToken: string;
  resourceType: MediaResourceType;
  purpose: MediaPurpose;
  ticketId?: number;
  cloudName: string;
}

export class MediaWorkflowStageError extends Error {
  stage: UploadStage;
  status?: number;
  retryableConfirm: boolean;
  pendingConfirm?: PendingMediaConfirm;
  isAbort: boolean;

  constructor(
    message: string,
    options: {
      stage: UploadStage;
      status?: number;
      retryableConfirm?: boolean;
      pendingConfirm?: PendingMediaConfirm;
      isAbort?: boolean;
      name?: string;
    }
  ) {
    super(message);
    this.name = options.name || (options.isAbort ? 'AbortError' : 'MediaWorkflowStageError');
    this.stage = options.stage;
    this.status = options.status;
    this.retryableConfirm = Boolean(options.retryableConfirm);
    this.pendingConfirm = options.pendingConfirm;
    this.isAbort = Boolean(options.isAbort);
  }
}

export interface MediaApiClientLike {
  post(url: string, data?: unknown, config?: { signal?: AbortSignal }): Promise<any>;
  get(url: string, config?: { signal?: AbortSignal }): Promise<any>;
}

export type DirectCloudinaryUploader = (params: {
  uploadUrl: string;
  formData: FormData;
  signal?: AbortSignal;
  onProgress?: (percent: number) => void;
}) => Promise<{ public_id?: string; resource_type?: string; bytes?: number; format?: string; error?: { message?: string } }>;

/**
 * Thẩm định file ảnh/video trước khi yêu cầu chữ ký tải lên Backend.
 */
export function validateMediaCandidateFile(file: UploadCandidateFile | null | undefined): MediaFileValidationResult {
  if (!file || typeof file !== 'object' || typeof file.name !== 'string') {
    return {
      isValid: false,
      errorCode: 'INVALID_FILE',
      error: 'Vui lòng chọn tệp ảnh hoặc video hợp lệ từ thiết bị.',
    };
  }

  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      isValid: false,
      errorCode: 'EMPTY_FILE',
      error: 'Tệp được chọn bị rỗng (0 byte). Vui lòng chọn tệp hợp lệ khác.',
    };
  }

  const normalizedMime = typeof file.type === 'string' ? file.type.trim().toLowerCase() : '';
  const mimeInfo = MIME_TO_MEDIA_INFO[normalizedMime];
  if (!mimeInfo) {
    return {
      isValid: false,
      errorCode: 'INVALID_MIME_TYPE',
      error: 'Định dạng MIME không được hỗ trợ. Chỉ chấp nhận ảnh JPG/PNG/WebP hoặc video MP4/MOV.',
    };
  }

  const fileNameParts = file.name.trim().split('.');
  const extension = fileNameParts.length > 1 ? fileNameParts[fileNameParts.length - 1].toLowerCase() : '';
  if (extension) {
    const allAllowedExts = [...ALLOWED_MEDIA_FORMATS.image, ...ALLOWED_MEDIA_FORMATS.video];
    if (!allAllowedExts.includes(extension)) {
      return {
        isValid: false,
        errorCode: 'INVALID_EXTENSION',
        error: `Phần mở rộng .${extension} không được phép. Chỉ chấp nhận JPG, JPEG, PNG, WebP, MP4, MOV.`,
      };
    }

    if (!ALLOWED_MEDIA_FORMATS[mimeInfo.resourceType].includes(extension)) {
      return {
        isValid: false,
        errorCode: 'MIME_EXTENSION_MISMATCH',
        error: `Phần mở rộng tệp (.${extension}) không khớp với loại tệp (${normalizedMime}).`,
      };
    }
  }

  const maxBytes = WEB_MEDIA_LIMITS[mimeInfo.resourceType];
  if (file.size > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    const actualMb = (file.size / (1024 * 1024)).toFixed(2);
    return {
      isValid: false,
      errorCode: 'FILE_TOO_LARGE',
      error: `Dung lượng tệp (${actualMb} MB) vượt quá giới hạn tối đa ${maxMb} MB cho ${
        mimeInfo.resourceType === 'video' ? 'video' : 'ảnh'
      }.`,
    };
  }

  return {
    isValid: true,
    resourceType: mimeInfo.resourceType,
    format: extension || mimeInfo.format,
  };
}

/**
 * Xác thực tham số nghiệp vụ trước khi xin chữ ký từ Backend.
 */
export function validateSignaturePayloadForPurpose(params: {
  purpose: string;
  resourceType: string;
  ticketId?: number;
}): { isValid: boolean; error?: string } {
  if (!['tickets', 'materials', 'announcements'].includes(params.purpose)) {
    return { isValid: false, error: 'Mục đích tải lên (purpose) không hợp lệ.' };
  }
  if (!['image', 'video'].includes(params.resourceType)) {
    return { isValid: false, error: 'Loại tệp (resourceType) chỉ hỗ trợ image hoặc video.' };
  }
  if (
    params.purpose === 'materials' &&
    (!Number.isInteger(params.ticketId) || (params.ticketId as number) <= 0)
  ) {
    return {
      isValid: false,
      error: 'Tải ảnh/video nghiệm thu (materials) bắt buộc phải gắn với mã phiếu sự cố (ticketId) hợp lệ.',
    };
  }
  return { isValid: true };
}

/**
 * Kiểm tra chặt chẽ phản hồi chữ ký từ Backend trước khi gửi nhị phân tới Cloudinary.
 */
export function validateUploadSignatureContract(
  signed: UploadSignatureResponse | null | undefined,
  candidateFormat: string,
  candidateBytes: number,
  expectedResourceType: MediaResourceType
): { isValid: boolean; error?: string } {
  if (!signed || typeof signed !== 'object') {
    return { isValid: false, error: 'Máy chủ không trả về thông tin chữ ký tải lên hợp lệ.' };
  }

  if (!/^[a-zA-Z0-9_-]+$/.test(signed.cloudName || '')) {
    return { isValid: false, error: 'Tên Cloud Cloudinary từ máy chủ không hợp lệ.' };
  }

  if (signed.resourceType !== expectedResourceType) {
    return { isValid: false, error: 'Loại tài nguyên được cấp phép không khớp với tệp đã chọn.' };
  }

  const expectedUploadUrl = `https://api.cloudinary.com/v1_1/${signed.cloudName}/${signed.resourceType}/upload`;
  if (signed.uploadUrl !== expectedUploadUrl) {
    return { isValid: false, error: 'Địa chỉ tải lên Cloudinary không hợp lệ.' };
  }

  const requiredStrings = [
    signed.apiKey,
    signed.signature,
    signed.folder,
    signed.publicId,
    signed.intentToken,
    signed.tags,
    signed.context,
  ];
  if (!requiredStrings.every((v) => typeof v === 'string' && v.trim().length > 0)) {
    return { isValid: false, error: 'Thiếu trường bảo mật bắt buộc trong chữ ký tải lên.' };
  }

  if (!Number.isSafeInteger(signed.timestamp) || signed.timestamp <= 0) {
    return { isValid: false, error: 'Timestamp chữ ký tải lên không hợp lệ.' };
  }

  const normalizedFmt = candidateFormat.toLowerCase();
  const allowedFormats = Array.isArray(signed.allowedFormats)
    ? signed.allowedFormats.map((f) => String(f).toLowerCase())
    : [];
  const formatAllowed =
    allowedFormats.includes(normalizedFmt) ||
    (normalizedFmt === 'jpg' && allowedFormats.includes('jpeg')) ||
    (normalizedFmt === 'jpeg' && allowedFormats.includes('jpg'));

  if (!formatAllowed) {
    return {
      isValid: false,
      error: `Định dạng tệp (.${candidateFormat}) không nằm trong danh sách được máy chủ cho phép.`,
    };
  }

  if (!Number.isFinite(signed.maxFileSize) || signed.maxFileSize <= 0 || candidateBytes > signed.maxFileSize) {
    return { isValid: false, error: 'Dung lượng tệp vượt quá giới hạn tối đa mà máy chủ cho phép.' };
  }

  return { isValid: true };
}

/**
 * Tạo FormData tải lên trực tiếp Cloudinary từ các trường đã được Backend ký.
 * Tuyệt đối không chèn Authorization Bearer token vào request tới Cloudinary.
 */
export function buildCloudinaryFormData(file: Blob, signed: UploadSignatureResponse): FormData {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('api_key', signed.apiKey);
  formData.append('timestamp', String(signed.timestamp));
  formData.append('signature', signed.signature);
  formData.append('folder', signed.folder);
  formData.append('public_id', signed.publicId);
  if (signed.deliveryType) {
    formData.append('type', signed.deliveryType);
  }
  formData.append('overwrite', 'false');
  formData.append('tags', signed.tags);
  formData.append('context', signed.context);
  return formData;
}

function createAbortError(): Error {
  const err = new Error('Quá trình tải tệp đã bị hủy.');
  err.name = 'AbortError';
  return err;
}

/**
 * Upload nhị phân trực tiếp lên Cloudinary (không đi qua axiosClient, không kèm JWT Backend).
 * Dùng XMLHttpRequest trên trình duyệt để hỗ trợ % tiến trình và hủy giữa chừng, fallback fetch nếu cần.
 */
export const defaultDirectCloudinaryUploader: DirectCloudinaryUploader = ({
  uploadUrl,
  formData,
  signal,
  onProgress,
}) => {
  if (signal?.aborted) {
    return Promise.reject(createAbortError());
  }

  if (typeof XMLHttpRequest !== 'undefined') {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      let settled = false;

      const cleanupAbortListener = () => {
        if (signal && onAbort) {
          signal.removeEventListener('abort', onAbort);
        }
      };

      const onAbort = () => {
        if (!settled) {
          settled = true;
          xhr.abort();
          reject(createAbortError());
        }
      };

      if (signal) {
        signal.addEventListener('abort', onAbort, { once: true });
      }

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0 && onProgress) {
          const pct = Math.min(99, Math.max(1, Math.round((event.loaded / event.total) * 100)));
          onProgress(pct);
        }
      };

      xhr.onload = () => {
        cleanupAbortListener();
        if (settled) return;
        settled = true;

        let parsed: any = null;
        try {
          parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
        } catch {
          parsed = null;
        }

        if (xhr.status >= 200 && xhr.status < 300 && parsed) {
          onProgress?.(100);
          resolve(parsed);
        } else {
          const cloudMsg = parsed?.error?.message || `Lỗi tải lên Cloudinary (HTTP ${xhr.status}).`;
          reject(new Error(cloudMsg));
        }
      };

      xhr.onerror = () => {
        cleanupAbortListener();
        if (settled) return;
        settled = true;
        reject(new Error('Không thể kết nối tới dịch vụ lưu trữ Cloudinary để tải tệp.'));
      };

      xhr.onabort = () => {
        cleanupAbortListener();
        if (settled) return;
        settled = true;
        reject(createAbortError());
      };

      xhr.open('POST', uploadUrl, true);
      xhr.send(formData);
    });
  }

  return fetch(uploadUrl, {
    method: 'POST',
    body: formData,
    signal,
  }).then(async (response) => {
    const parsed = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(parsed?.error?.message || `Lỗi tải lên Cloudinary (HTTP ${response.status}).`);
    }
    onProgress?.(100);
    return parsed || {};
  });
};

export function isValidCloudinaryHttpsUrl(url: unknown, expectedCloudName?: string): boolean {
  if (!url || typeof url !== 'string' || url.length > 1000) return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.hostname !== 'res.cloudinary.com') return false;
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length < 4) return false;
    const [cloudName, resourceType, deliveryType] = segments;
    if (expectedCloudName && cloudName !== expectedCloudName) return false;
    if (!['image', 'video'].includes(resourceType)) return false;
    if (!['upload', 'authenticated', 'private'].includes(deliveryType)) return false;
    return true;
  } catch {
    return false;
  }
}

export function formatMediaWorkflowError(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const anyErr = err as {
      name?: string;
      status?: number;
      message?: string;
      code?: string;
      stage?: UploadStage;
      response?: { status?: number; data?: { message?: string } };
    };
    if (anyErr.name === 'AbortError' || anyErr.code === 'ERR_CANCELED') {
      if (anyErr.stage === 'confirming' && typeof anyErr.message === 'string' && anyErr.message.trim()) {
        return anyErr.message;
      }
      return 'Đã hủy thao tác tải tệp lên.';
    }
    const status = anyErr.status ?? anyErr.response?.status;
    const detail = anyErr.response?.data?.message || anyErr.message;
    if (status === 401) {
      return 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ (401). Vui lòng đăng nhập lại.';
    }
    if (status === 403) {
      return detail || 'Bạn không có quyền thực hiện thao tác media này (403).';
    }
    if (status === 404) {
      return detail || 'Không tìm thấy phiếu sự cố hoặc tệp media yêu cầu (404).';
    }
    if (status === 400) {
      return detail || 'Yêu cầu tải hoặc xác nhận tệp không hợp lệ (400).';
    }
    if (status === 503) {
      return detail || 'Dịch vụ lưu trữ tệp hoặc cơ sở dữ liệu hiện không khả dụng (503).';
    }
    if (typeof detail === 'string' && detail.trim()) {
      return detail;
    }
  }
  return fallback;
}

function getHttpStatusFromError(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const anyErr = err as { status?: unknown; response?: { status?: unknown } };
  if (typeof anyErr.status === 'number') return anyErr.status;
  if (typeof anyErr.response?.status === 'number') return anyErr.response.status;
  return undefined;
}

function getMessageFromError(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const anyErr = err as { message?: unknown; response?: { data?: { message?: unknown } } };
    if (typeof anyErr.response?.data?.message === 'string' && anyErr.response.data.message.trim()) {
      return anyErr.response.data.message;
    }
    if (typeof anyErr.message === 'string' && anyErr.message.trim()) {
      return anyErr.message;
    }
  }
  return fallback;
}

function isAbortLikeError(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { name?: string; code?: string; isAbort?: boolean };
  return (
    Boolean(anyErr.isAbort) ||
    anyErr.name === 'AbortError' ||
    anyErr.name === 'CanceledError' ||
    anyErr.code === 'ERR_CANCELED'
  );
}

function isNonRetryableConfirmStatus(status?: number): boolean {
  return status === 400 || status === 401 || status === 403 || status === 404 || status === 422;
}

export async function confirmDirectUploadedAsset(
  pending: PendingMediaConfirm,
  options: {
    signal?: AbortSignal;
    apiClient: MediaApiClientLike;
    confirmEndpoint?: string;
  }
): Promise<ConfirmedMediaAsset> {
  const confirmUrl = options.confirmEndpoint || MEDIA_ENDPOINT_PATHS.CONFIRM;
  if (options.signal?.aborted) {
    throw new MediaWorkflowStageError(
      'Đã dừng chờ xác nhận tệp trên trình duyệt (lưu ý: máy chủ không tự động hoàn tác nếu đã tiếp nhận yêu cầu). Bạn có thể thử xác nhận lại hoặc xóa tệp.',
      { stage: 'confirming', retryableConfirm: true, pendingConfirm: pending, isAbort: true }
    );
  }

  let confirmEnvelope: ApiEnvelope<ConfirmedMediaAsset>;
  try {
    confirmEnvelope = (await options.apiClient.post(
      confirmUrl,
      {
        publicId: pending.publicId,
        intentToken: pending.intentToken,
        resourceType: pending.resourceType,
      },
      { signal: options.signal }
    )) as unknown as ApiEnvelope<ConfirmedMediaAsset>;
  } catch (err: unknown) {
    if (isAbortLikeError(err, options.signal)) {
      throw new MediaWorkflowStageError(
        'Đã dừng chờ xác nhận tệp trên trình duyệt (lưu ý: máy chủ không tự động hoàn tác nếu đã tiếp nhận yêu cầu). Bạn có thể thử xác nhận lại hoặc xóa tệp.',
        { stage: 'confirming', retryableConfirm: true, pendingConfirm: pending, isAbort: true }
      );
    }
    const status = getHttpStatusFromError(err);
    const retryable = !isNonRetryableConfirmStatus(status);
    throw new MediaWorkflowStageError(
      getMessageFromError(
        err,
        retryable
          ? 'Không thể xác nhận tệp với máy chủ lúc này. Tệp đã lên lưu trữ, bạn có thể thử xác nhận lại.'
          : 'Không thể xác nhận tệp với máy chủ.'
      ),
      {
        stage: 'confirming',
        status,
        retryableConfirm: retryable,
        ...(retryable ? { pendingConfirm: pending } : {}),
      }
    );
  }

  const confirmed = confirmEnvelope?.data;
  if (
    !confirmEnvelope?.success ||
    !confirmed ||
    confirmed.publicId !== pending.publicId ||
    confirmed.resourceType !== pending.resourceType ||
    confirmed.purpose !== pending.purpose ||
    !isValidCloudinaryHttpsUrl(confirmed.secureUrl, pending.cloudName)
  ) {
    throw new MediaWorkflowStageError(
      confirmEnvelope?.message || 'Máy chủ chưa xác nhận tệp tải lên hợp lệ.',
      { stage: 'confirming', retryableConfirm: false }
    );
  }

  return confirmed;
}

/**
 * Thực thi quy trình Direct Signed Upload 3 bước cho Technician / BQL:
 * 1. Xin chữ ký & Intent Token từ Backend (`POST /api/media/signature`)
 * 2. Tải trực tiếp nhị phân lên Cloudinary (`signed.uploadUrl`, không gửi Bearer JWT)
 * 3. Xác nhận tài sản với Backend (`POST /api/media/confirm`) để lưu MediaAsset bền vững
 * Nếu truyền `pendingConfirm` hợp lệ từ lần thử trước bị lỗi tạm thời ở bước 3, hàm sẽ xác nhận lại trực tiếp để tránh tạo tệp dư thừa.
 */
export async function executeDirectSignedUpload(
  file: Blob & UploadCandidateFile,
  options: {
    purpose: MediaPurpose;
    ticketId?: number;
    signal?: AbortSignal;
    pendingConfirm?: PendingMediaConfirm | null;
    onPendingConfirm?: (pending: PendingMediaConfirm | null) => void;
    onStageChange?: (stage: UploadStage) => void;
    onProgress?: (percent: number) => void;
    apiClient: MediaApiClientLike;
    endpoints?: {
      SIGNATURE: string;
      CONFIRM: string;
    };
    uploadTransport?: DirectCloudinaryUploader;
  }
): Promise<ConfirmedMediaAsset> {
  const client = options.apiClient;
  const endpoints = options.endpoints || MEDIA_ENDPOINT_PATHS;
  const uploader = options.uploadTransport || defaultDirectCloudinaryUploader;

  const fileCheck = validateMediaCandidateFile(file);
  if (!fileCheck.isValid || !fileCheck.resourceType || !fileCheck.format) {
    throw new MediaWorkflowStageError(fileCheck.error || 'Tệp không hợp lệ để tải lên.', {
      stage: 'idle',
    });
  }

  const purposeCheck = validateSignaturePayloadForPurpose({
    purpose: options.purpose,
    resourceType: fileCheck.resourceType,
    ticketId: options.ticketId,
  });
  if (!purposeCheck.isValid) {
    throw new MediaWorkflowStageError(purposeCheck.error || 'Tham số tải lên không hợp lệ.', {
      stage: 'idle',
    });
  }

  if (options.signal?.aborted) {
    throw createAbortError();
  }

  const reusablePending =
    options.pendingConfirm &&
    options.pendingConfirm.purpose === options.purpose &&
    options.pendingConfirm.ticketId === options.ticketId &&
    options.pendingConfirm.resourceType === fileCheck.resourceType
      ? options.pendingConfirm
      : null;

  if (reusablePending) {
    options.onStageChange?.('confirming');
    options.onProgress?.(100);
    try {
      const confirmed = await confirmDirectUploadedAsset(reusablePending, {
        signal: options.signal,
        apiClient: client,
        confirmEndpoint: endpoints.CONFIRM,
      });
      options.onPendingConfirm?.(null);
      options.onStageChange?.('confirmed');
      options.onProgress?.(100);
      return confirmed;
    } catch (err) {
      if (err instanceof MediaWorkflowStageError && !err.retryableConfirm) {
        options.onPendingConfirm?.(null);
      }
      throw err;
    }
  }

  // Bước 1: Xin chữ ký tải lên từ Backend
  options.onStageChange?.('signing');
  options.onProgress?.(0);
  let sigEnvelope: ApiEnvelope<UploadSignatureResponse>;
  try {
    sigEnvelope = (await client.post(
      endpoints.SIGNATURE,
      {
        purpose: options.purpose,
        resourceType: fileCheck.resourceType,
        ...(options.ticketId !== undefined ? { ticketId: options.ticketId } : {}),
      },
      { signal: options.signal }
    )) as unknown as ApiEnvelope<UploadSignatureResponse>;
  } catch (err) {
    if (isAbortLikeError(err, options.signal)) throw createAbortError();
    throw new MediaWorkflowStageError(
      getMessageFromError(err, 'Không thể khởi tạo phiên tải tệp từ máy chủ.'),
      { stage: 'signing', status: getHttpStatusFromError(err) }
    );
  }

  const signed = sigEnvelope?.data;
  const sigValidation = validateUploadSignatureContract(
    signed,
    fileCheck.format,
    file.size,
    fileCheck.resourceType
  );
  if (!sigValidation.isValid || !signed) {
    throw new MediaWorkflowStageError(
      sigValidation.error || 'Chữ ký tải lên từ máy chủ không hợp lệ.',
      { stage: 'signing' }
    );
  }

  if (options.signal?.aborted) {
    throw createAbortError();
  }

  // Bước 2: Tải nhị phân trực tiếp lên Cloudinary (không gửi JWT Backend)
  options.onStageChange?.('uploading');
  const formData = buildCloudinaryFormData(file, signed);
  let uploadResult: { public_id?: string; resource_type?: string };
  try {
    uploadResult = await uploader({
      uploadUrl: signed.uploadUrl,
      formData,
      signal: options.signal,
      onProgress: options.onProgress,
    });
  } catch (err) {
    if (isAbortLikeError(err, options.signal)) throw createAbortError();
    throw new MediaWorkflowStageError(
      getMessageFromError(err, 'Không thể tải tệp lên dịch vụ lưu trữ Cloudinary.'),
      { stage: 'uploading', status: getHttpStatusFromError(err) }
    );
  }

  const expectedFullPublicId =
    signed.folder && !signed.publicId.startsWith(`${signed.folder}/`)
      ? `${signed.folder}/${signed.publicId}`
      : signed.publicId;

  if (
    !uploadResult ||
    uploadResult.public_id !== expectedFullPublicId ||
    uploadResult.resource_type !== fileCheck.resourceType
  ) {
    throw new MediaWorkflowStageError(
      'Phản hồi tải lên từ Cloudinary không khớp với phiên đã được cấp phép.',
      { stage: 'uploading' }
    );
  }

  const pendingConfirm: PendingMediaConfirm = {
    publicId: uploadResult.public_id,
    intentToken: signed.intentToken,
    resourceType: fileCheck.resourceType,
    purpose: options.purpose,
    ticketId: options.ticketId,
    cloudName: signed.cloudName,
  };
  options.onPendingConfirm?.(pendingConfirm);

  if (options.signal?.aborted) {
    throw new MediaWorkflowStageError(
      'Đã dừng chờ xác nhận tệp trên trình duyệt (lưu ý: máy chủ không tự động hoàn tác nếu đã tiếp nhận yêu cầu). Bạn có thể thử xác nhận lại hoặc xóa tệp.',
      { stage: 'confirming', retryableConfirm: true, pendingConfirm, isAbort: true }
    );
  }

  // Bước 3: Xác nhận và kiểm duyệt tài sản qua Backend (`POST /api/media/confirm`)
  options.onStageChange?.('confirming');
  try {
    const confirmed = await confirmDirectUploadedAsset(pendingConfirm, {
      signal: options.signal,
      apiClient: client,
      confirmEndpoint: endpoints.CONFIRM,
    });
    options.onPendingConfirm?.(null);
    options.onStageChange?.('confirmed');
    options.onProgress?.(100);
    return confirmed;
  } catch (err) {
    if (err instanceof MediaWorkflowStageError && !err.retryableConfirm) {
      options.onPendingConfirm?.(null);
    }
    throw err;
  }
}

export interface ParsedMediaDescriptor {
  kind: 'cloudinary' | 'external' | 'invalid';
  rawUrl: string;
  resourceType: MediaResourceType;
  deliveryType?: 'upload' | 'authenticated' | 'private';
  publicId?: string;
}

const VIDEO_EXTENSIONS = new Set(['mp4', 'mov', 'webm', 'm4v']);

/**
 * Phân tích mô tả URL media một cách thuần túy cho mục đích hiển thị trên UI.
 * Không thực hiện bất kỳ kiểm tra phân quyền hay ký URL nào ở client.
 */
export function parseMediaDescriptor(url?: string | null): ParsedMediaDescriptor {
  if (!url || typeof url !== 'string') {
    return { kind: 'invalid', rawUrl: '', resourceType: 'image' };
  }

  const trimmed = url.trim();
  if (!trimmed) {
    return { kind: 'invalid', rawUrl: '', resourceType: 'image' };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { kind: 'invalid', rawUrl: trimmed, resourceType: 'image' };
    }
    if (parsed.username || parsed.password) {
      return { kind: 'invalid', rawUrl: trimmed, resourceType: 'image' };
    }

    const pathnameLower = parsed.pathname.toLowerCase();
    const lastSeg = pathnameLower.split('/').pop() || '';
    const ext = lastSeg.includes('.') ? lastSeg.split('.').pop() || '' : '';

    if (parsed.hostname === 'res.cloudinary.com') {
      if (parsed.protocol !== 'https:') {
        return { kind: 'invalid', rawUrl: trimmed, resourceType: 'image' };
      }

      const segments = parsed.pathname.split('/').filter(Boolean);
      if (segments.length < 4) {
        return { kind: 'invalid', rawUrl: trimmed, resourceType: 'image' };
      }

      const [, rawResourceType, rawDeliveryType, ...rest] = segments;
      if (
        (rawResourceType !== 'image' && rawResourceType !== 'video') ||
        (rawDeliveryType !== 'upload' &&
          rawDeliveryType !== 'authenticated' &&
          rawDeliveryType !== 'private')
      ) {
        return { kind: 'invalid', rawUrl: trimmed, resourceType: 'image' };
      }

      let idSegments = [...rest];
      if (idSegments.length > 0 && /^v\d+$/.test(idSegments[0])) {
        idSegments = idSegments.slice(1);
      }
      if (idSegments.length === 0) {
        return { kind: 'invalid', rawUrl: trimmed, resourceType: rawResourceType };
      }

      const joined = idSegments.map((s) => decodeURIComponent(s)).join('/');
      const lastDot = joined.lastIndexOf('.');
      const publicId = lastDot !== -1 ? joined.substring(0, lastDot) : joined;
      if (!publicId || publicId.includes('..')) {
        return { kind: 'invalid', rawUrl: trimmed, resourceType: rawResourceType };
      }

      return {
        kind: 'cloudinary',
        rawUrl: trimmed,
        resourceType: rawResourceType,
        deliveryType: rawDeliveryType,
        publicId,
      };
    }

    return {
      kind: 'external',
      rawUrl: trimmed,
      resourceType: VIDEO_EXTENSIONS.has(ext) ? 'video' : 'image',
    };
  } catch {
    return { kind: 'invalid', rawUrl: trimmed, resourceType: 'image' };
  }
}

/**
 * Lấy Signed Access URL từ Backend qua `GET /api/media/access/:publicId` cho mọi tài sản Cloudinary.
 * Tuyệt đối không fallback về raw Cloudinary URL khi chưa xác nhận hoặc bị từ chối quyền.
 */
export async function resolveDisplayMediaUrl(
  rawUrl: string,
  options: {
    signal?: AbortSignal;
    apiClient: MediaApiClientLike;
    accessEndpointBuilder?: (publicId: string) => string;
  }
): Promise<{ displayUrl: string; resourceType: MediaResourceType; usedSignedEndpoint: boolean }> {
  const descriptor = parseMediaDescriptor(rawUrl);
  if (descriptor.kind === 'invalid') {
    throw new Error('Liên kết tệp đa phương tiện không hợp lệ.');
  }

  if (descriptor.kind === 'external') {
    return {
      displayUrl: descriptor.rawUrl,
      resourceType: descriptor.resourceType,
      usedSignedEndpoint: false,
    };
  }

  const publicId = descriptor.publicId;
  if (!publicId) {
    throw new Error('Không xác định được mã định danh tài sản media.');
  }

  const client = options.apiClient;
  const buildAccessPath = options.accessEndpointBuilder || MEDIA_ENDPOINT_PATHS.ACCESS;
  const response = (await client.get(buildAccessPath(publicId), {
    signal: options.signal,
  })) as unknown as ApiEnvelope<{ publicId: string; accessUrl: string }>;

  const accessUrl = response?.data?.accessUrl;
  if (!response?.success || typeof accessUrl !== 'string' || !accessUrl.startsWith('https://')) {
    throw new Error(response?.message || 'Không nhận được đường dẫn truy cập tệp hợp lệ từ máy chủ.');
  }

  return {
    displayUrl: accessUrl,
    resourceType: descriptor.resourceType,
    usedSignedEndpoint: true,
  };
}
