import type { ApiEnvelope } from '../auth.ts';
import {
  MEDIA_ENDPOINT_PATHS,
  MediaWorkflowStageError,
  type ConfirmedMediaAsset,
  type DirectCloudinaryUploader,
  type MediaApiClientLike,
  type MediaPurpose,
  type PendingMediaConfirm,
  type UploadCandidateFile,
  type UploadSignatureResponse,
  type UploadStage,
} from './types.ts';
import {
  isValidCloudinaryHttpsUrl,
  validateMediaCandidateFile,
  validateSignaturePayloadForPurpose,
  validateUploadSignatureContract,
} from './validation.ts';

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
