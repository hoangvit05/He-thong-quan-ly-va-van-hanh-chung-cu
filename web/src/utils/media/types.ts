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

export const MIME_TO_MEDIA_INFO: Record<string, { resourceType: MediaResourceType; format: string }> = {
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
