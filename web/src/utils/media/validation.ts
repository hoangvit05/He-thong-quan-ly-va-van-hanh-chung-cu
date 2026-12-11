import {
  ALLOWED_MEDIA_FORMATS,
  MIME_TO_MEDIA_INFO,
  WEB_MEDIA_LIMITS,
  type MediaFileValidationResult,
  type MediaResourceType,
  type UploadCandidateFile,
  type UploadSignatureResponse,
  type UploadStage,
} from './types.ts';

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
