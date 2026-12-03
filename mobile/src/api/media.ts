import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system';
import { Platform } from 'react-native';
import { apiClient, tokenStore } from './apiClient';
import { API_ENDPOINTS } from './endpoints';
import { Envelope, unwrap } from './resident';

export type MediaKind = 'image' | 'video';
export interface Attachment { uri: string; name: string; format: string; mimeType: string; kind: MediaKind; bytes: number }
export const mediaLimits = { image: 5 * 1024 * 1024, video: 20 * 1024 * 1024 };
const formats = { image: ['jpg', 'jpeg', 'png', 'webp'], video: ['mp4', 'mov'] };
const mimeFormats: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/quicktime': 'mov',
};
const mimeTypes: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4', mov: 'video/quicktime' };

export function validateAttachment(file: Attachment): void {
  if (!/^file:\/\//i.test(file.uri) && !/^content:\/\//i.test(file.uri)) throw new Error('Chỉ chọn tệp trên thiết bị.');
  if (!formats[file.kind]?.includes(file.format) || mimeTypes[file.format] !== file.mimeType)
    throw new Error('Chọn ảnh JPG/PNG/WebP hoặc video MP4/MOV.');
  if (!Number.isSafeInteger(file.bytes) || file.bytes <= 0) throw new Error('Không xác định được dung lượng tệp.');
  if (file.bytes > mediaLimits[file.kind]) throw new Error(file.kind === 'image' ? 'Ảnh không được lớn hơn 5 MB.' : 'Video không được lớn hơn 20 MB.');
}

export async function pickAttachment(camera = false): Promise<Attachment | null> {
  if (Platform.OS === 'web') throw new Error('Chọn tệp trên ứng dụng Android hoặc iOS.');
  if (camera) {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new Error('Chưa có quyền camera. Bạn có thể cấp quyền trong Cài đặt hoặc chọn tệp có sẵn.');
  }
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: camera ? ImagePicker.MediaTypeOptions.Images : ImagePicker.MediaTypeOptions.All,
    allowsEditing: false, allowsMultipleSelection: false, base64: false, exif: false, quality: 1,
  };
  const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  const kind: MediaKind = asset.type === 'video' ? 'video' : 'image';
  const extension = (asset.fileName || asset.uri.split('?')[0]).split('.').pop()?.toLowerCase() || '';
  const format = asset.mimeType ? mimeFormats[asset.mimeType.toLowerCase()] : extension;
  if (!format) throw new Error('Định dạng tệp chưa được hỗ trợ. Chọn JPG/PNG/WebP hoặc MP4/MOV.');
  let bytes = asset.fileSize;
  if (bytes == null) {
    const info = await FileSystem.getInfoAsync(asset.uri);
    bytes = info.exists && !info.isDirectory ? info.size : undefined;
  }
  const attachment: Attachment = { uri: asset.uri, kind, format, name: 'attachment.' + format, mimeType: mimeTypes[format] || '', bytes: bytes ?? 0 };
  validateAttachment(attachment);
  return attachment;
}
interface UploadSignature {
  cloudName: string; apiKey: string; timestamp: number; signature: string; folder: string; publicId: string;
  resourceType: MediaKind; deliveryType: string; uploadUrl: string; allowedFormats: string[]; maxFileSize: number;
  tags: string; context: string; intentToken: string;
}
export type MediaTransferStage = 'signature' | 'upload' | 'confirm';
export interface PendingMediaConfirm {
  uri: string; sessionVersion: number; publicId: string; intentToken: string; resourceType: MediaKind;
  cloudName: string; allowedFormats: string[]; maxFileSize: number;
}
export class MediaTransferError extends Error {
  stage: MediaTransferStage;
  retryableConfirm: boolean;
  pendingConfirm?: PendingMediaConfirm;
  aborted: boolean;
  status?: number;
  constructor(
    message: string,
    options: {
      stage: MediaTransferStage;
      retryableConfirm?: boolean;
      pendingConfirm?: PendingMediaConfirm;
      aborted?: boolean;
      status?: number;
    }
  ) {
    super(message);
    this.name = 'MediaTransferError';
    this.stage = options.stage;
    this.retryableConfirm = Boolean(options.retryableConfirm);
    this.pendingConfirm = options.pendingConfirm;
    this.aborted = Boolean(options.aborted);
    this.status = options.status;
  }
}
export interface ConfirmedMedia {
  publicId: string; secureUrl: string; resourceType: MediaKind; format: string; bytes: number; purpose: string;
}
export interface UploadAttachmentOptions {
  pendingConfirm?: PendingMediaConfirm | null;
  onStage?: (stage: MediaTransferStage) => void;
  onPendingConfirm?: (pending: PendingMediaConfirm | null) => void;
}
export type MediaRecoveryStage = 'pending_confirm' | 'confirmed_waiting_ticket';
export type RecoveredPendingMedia =
  | {
      stage: 'pending_confirm';
      attachment: Attachment;
      pending: PendingMediaConfirm;
      savedAt: number;
    }
  | {
      stage: 'confirmed_waiting_ticket';
      attachment: Attachment;
      confirmed: ConfirmedMedia;
      sessionVersion: number;
      savedAt: number;
    };
const PENDING_MEDIA_KEY = '@apartment-management/pending-ticket-media';
const PENDING_MEDIA_MAX_AGE_MS = 24 * 60 * 60 * 1000;
let pendingStorageQueue: Promise<unknown> = Promise.resolve();
function runPendingStorage<T>(job: () => Promise<T>): Promise<T> {
  const next = pendingStorageQueue.then(job);
  pendingStorageQueue = next.catch(() => undefined);
  return next;
}
// Non-reversible fingerprint so persisted pending records never store raw JWTs yet remain bound to one session.
function sessionDigestForToken(token: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < token.length; i++) {
    const code = token.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}
export async function clearPendingMedia(): Promise<void> {
  await runPendingStorage(async () => {
    try { await AsyncStorage.removeItem(PENDING_MEDIA_KEY); }
    catch { /* ignore local storage clear errors */ }
  });
}
export async function savePendingMedia(
  pending: PendingMediaConfirm,
  file: Attachment,
  expectedSessionVersion: number
): Promise<void> {
  await runPendingStorage(async () => {
    try {
      const snapshot = await tokenStore.snapshot();
      if (!snapshot.token || snapshot.version !== expectedSessionVersion) return;
      const record = {
        stage: 'pending_confirm' as const,
        sessionDigest: sessionDigestForToken(snapshot.token),
        attachment: {
          uri: file.uri, name: file.name, format: file.format, mimeType: file.mimeType, kind: file.kind, bytes: file.bytes,
        },
        pending: {
          uri: pending.uri,
          publicId: pending.publicId,
          intentToken: pending.intentToken,
          resourceType: pending.resourceType,
          cloudName: pending.cloudName,
          allowedFormats: pending.allowedFormats,
          maxFileSize: pending.maxFileSize,
        },
        savedAt: Date.now(),
      };
      await AsyncStorage.setItem(PENDING_MEDIA_KEY, JSON.stringify(record));
    } catch { /* best-effort persistence; never fail upload flow due to cache storage */ }
  });
}
export async function saveConfirmedMedia(
  confirmed: ConfirmedMedia,
  file: Attachment,
  expectedSessionVersion: number
): Promise<void> {
  await runPendingStorage(async () => {
    try {
      const snapshot = await tokenStore.snapshot();
      if (!snapshot.token || snapshot.version !== expectedSessionVersion) return;
      // Only persist non-secret confirmed MediaAsset metadata; never store JWT, intentToken or API secrets.
      const record = {
        stage: 'confirmed_waiting_ticket' as const,
        sessionDigest: sessionDigestForToken(snapshot.token),
        attachment: {
          uri: file.uri, name: file.name, format: file.format, mimeType: file.mimeType, kind: file.kind, bytes: file.bytes,
        },
        confirmed: {
          publicId: confirmed.publicId,
          secureUrl: confirmed.secureUrl,
          resourceType: confirmed.resourceType,
          format: confirmed.format,
          bytes: confirmed.bytes,
          purpose: confirmed.purpose,
        },
        savedAt: Date.now(),
      };
      await AsyncStorage.setItem(PENDING_MEDIA_KEY, JSON.stringify(record));
    } catch { /* best-effort persistence */ }
  });
}
export async function loadPendingMedia(): Promise<RecoveredPendingMedia | null> {
  return runPendingStorage(async () => {
    try {
      const snapshot = await tokenStore.snapshot();
      if (!snapshot.token) {
        await AsyncStorage.removeItem(PENDING_MEDIA_KEY);
        return null;
      }
      const raw = await AsyncStorage.getItem(PENDING_MEDIA_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as {
        stage?: MediaRecoveryStage;
        sessionDigest?: string;
        attachment?: Attachment;
        pending?: Omit<PendingMediaConfirm, 'sessionVersion'>;
        confirmed?: ConfirmedMedia;
        savedAt?: number;
      };
      if (
        !parsed ||
        parsed.sessionDigest !== sessionDigestForToken(snapshot.token) ||
        !parsed.attachment ||
        typeof parsed.savedAt !== 'number' ||
        !Number.isFinite(parsed.savedAt) ||
        Date.now() - parsed.savedAt > PENDING_MEDIA_MAX_AGE_MS ||
        Date.now() - parsed.savedAt < -60000
      ) {
        await AsyncStorage.removeItem(PENDING_MEDIA_KEY);
        return null;
      }
      validateAttachment(parsed.attachment);

      if (parsed.stage === 'confirmed_waiting_ticket') {
        const c = parsed.confirmed;
        if (
          !c ||
          typeof c.publicId !== 'string' || !c.publicId ||
          typeof c.secureUrl !== 'string' || !/^https:\/\/res\.cloudinary\.com\//.test(c.secureUrl) ||
          c.resourceType !== parsed.attachment.kind ||
          c.purpose !== 'tickets' ||
          typeof c.format !== 'string' || !c.format ||
          !Number.isSafeInteger(c.bytes) || c.bytes <= 0 || c.bytes > mediaLimits[parsed.attachment.kind]
        ) {
          await AsyncStorage.removeItem(PENDING_MEDIA_KEY);
          return null;
        }
        return {
          stage: 'confirmed_waiting_ticket',
          attachment: parsed.attachment,
          confirmed: c,
          sessionVersion: snapshot.version,
          savedAt: parsed.savedAt,
        };
      }

      if (
        (parsed.stage === undefined || parsed.stage === 'pending_confirm') &&
        parsed.pending &&
        parsed.pending.uri === parsed.attachment.uri &&
        typeof parsed.pending.publicId === 'string' && parsed.pending.publicId &&
        typeof parsed.pending.intentToken === 'string' && parsed.pending.intentToken &&
        typeof parsed.pending.cloudName === 'string' && parsed.pending.cloudName &&
        Array.isArray(parsed.pending.allowedFormats)
      ) {
        return {
          stage: 'pending_confirm',
          attachment: parsed.attachment,
          pending: { ...parsed.pending, sessionVersion: snapshot.version },
          savedAt: parsed.savedAt,
        };
      }

      await AsyncStorage.removeItem(PENDING_MEDIA_KEY);
      return null;
    } catch {
      try { await AsyncStorage.removeItem(PENDING_MEDIA_KEY); } catch { /* ignore */ }
      return null;
    }
  });
}
tokenStore.subscribe((event) => {
  if (event !== 'set') void clearPendingMedia();
});
// Separate client: resident JWT and JSON defaults must never reach Cloudinary.
export const uploadClient = axios.create({ timeout: 120000 });
function extractHttpStatus(cause: unknown): number | undefined {
  if (axios.isAxiosError(cause)) return cause.response?.status;
  const status = (cause as { status?: unknown } | null | undefined)?.status;
  return typeof status === 'number' ? status : undefined;
}
function isAbortCause(cause: unknown, signal: AbortSignal): boolean {
  if (signal.aborted || axios.isCancel(cause)) return true;
  if (!cause || typeof cause !== 'object') return false;
  const { name, code } = cause as { name?: string; code?: string };
  return name === 'AbortError' || name === 'CanceledError' || code === 'ERR_CANCELED';
}
function isNonRetryableConfirmStatus(status?: number): boolean {
  return status === 400 || status === 401 || status === 403 || status === 404 || status === 422;
}
function confirmAbortError(pending: PendingMediaConfirm): MediaTransferError {
  return new MediaTransferError(
    'Đã dừng chờ xác nhận tệp trên thiết bị (máy chủ không tự động hoàn tác nếu đã tiếp nhận yêu cầu). Bạn có thể thử gửi lại hoặc bỏ tệp.',
    { stage: 'confirm', retryableConfirm: true, pendingConfirm: pending, aborted: true }
  );
}
function withAbort<T>(promise: Promise<T>, signal: AbortSignal, makeAbort: () => Error): Promise<T> {
  if (signal.aborted) return Promise.reject(makeAbort());
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(makeAbort());
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      value => { signal.removeEventListener('abort', onAbort); resolve(value); },
      reason => { signal.removeEventListener('abort', onAbort); reject(reason); }
    );
  });
}
function confirmErrorMessage(cause: unknown, status?: number): string {
  if (axios.isAxiosError(cause)) {
    const serverMessage = cause.response?.data?.message;
    if (typeof serverMessage === 'string' && serverMessage.trim()) return serverMessage;
    if (status === 401) return 'Phiên đăng nhập đã hết hạn hoặc bị thu hồi. Vui lòng đăng nhập lại.';
    if (status === 403) return 'Bạn không còn quyền xác nhận tệp đính kèm này.';
    if (status === 404) return 'Không tìm thấy tệp đã tải lên trên kho lưu trữ. Vui lòng thử tải lại.';
    if (status === 400) return 'Phiên xác nhận tệp đã hết hạn hoặc không hợp lệ. Vui lòng gửi lại để tải tệp mới.';
    if (cause.code === 'ECONNABORTED') return 'Xác nhận tệp quá thời gian chờ. Tệp đã tải lên được giữ lại, vui lòng thử lại.';
    if (!cause.response) return 'Mất kết nối khi xác nhận tệp. Tệp đã tải lên được giữ lại, vui lòng thử lại.';
    return 'Máy chủ chưa thể xác nhận tệp lúc này. Vui lòng thử lại.';
  }
  return cause instanceof Error && cause.message ? cause.message : 'Máy chủ chưa xác nhận tệp hợp lệ.';
}
export async function confirmUploadedMedia(
  pending: PendingMediaConfirm,
  file: Attachment,
  signal: AbortSignal
): Promise<ConfirmedMedia> {
  async function assertConfirmSession() {
    const current = await tokenStore.snapshot();
    if (signal.aborted) throw confirmAbortError(pending);
    if (!current.token || current.version !== pending.sessionVersion) {
      await clearPendingMedia();
      throw new MediaTransferError('Phiên đăng nhập đã thay đổi. Vui lòng chọn lại tệp.', {
        stage: 'confirm', retryableConfirm: false,
      });
    }
  }
  await assertConfirmSession();
  let responseData: Envelope<ConfirmedMedia>;
  try {
    responseData = (await withAbort(
      apiClient.post<Envelope<ConfirmedMedia>>(API_ENDPOINTS.MEDIA.CONFIRM,
        { publicId: pending.publicId, resourceType: pending.resourceType, intentToken: pending.intentToken }, { signal }),
      signal,
      () => confirmAbortError(pending)
    )).data;
  } catch (cause) {
    if (isAbortCause(cause, signal)) throw confirmAbortError(pending);
    const status = extractHttpStatus(cause);
    const retryable = !isNonRetryableConfirmStatus(status);
    if (!retryable) await clearPendingMedia();
    throw new MediaTransferError(confirmErrorMessage(cause, status), {
      stage: 'confirm', retryableConfirm: retryable, ...(retryable ? { pendingConfirm: pending } : {}), status,
    });
  }
  await assertConfirmSession();
  let confirmed: ConfirmedMedia;
  try {
    confirmed = unwrap(responseData);
  } catch (cause) {
    await clearPendingMedia();
    throw cause;
  }
  if (confirmed.publicId !== pending.publicId || confirmed.resourceType !== file.kind || confirmed.purpose !== 'tickets' ||
    !confirmed.secureUrl?.startsWith('https://res.cloudinary.com/' + pending.cloudName + '/') ||
    !Number.isSafeInteger(confirmed.bytes) || confirmed.bytes <= 0 || confirmed.bytes > Math.min(pending.maxFileSize, mediaLimits[file.kind]) ||
    !pending.allowedFormats.includes(confirmed.format)) {
    await clearPendingMedia();
    throw new MediaTransferError('Máy chủ chưa xác nhận tệp hợp lệ.', { stage: 'confirm', retryableConfirm: false });
  }
  // Persist confirmed state until Ticket creation succeeds or attachment is explicitly removed.
  await saveConfirmedMedia(confirmed, file, pending.sessionVersion);
  return confirmed;
}
export async function uploadAttachment(
  file: Attachment,
  signal: AbortSignal,
  options?: UploadAttachmentOptions
): Promise<ConfirmedMedia> {
  validateAttachment(file);
  const session = await tokenStore.snapshot();
  async function assertSession(stage: MediaTransferStage) {
    const current = await tokenStore.snapshot();
    if (signal.aborted) {
      throw new MediaTransferError('Đã hủy tải tệp.', { stage, aborted: true });
    }
    if (!session.token || current.version !== session.version) {
      throw new MediaTransferError('Phiên đăng nhập đã thay đổi. Vui lòng chọn lại tệp.', { stage });
    }
  }
  const reusablePending = options?.pendingConfirm &&
    options.pendingConfirm.uri === file.uri &&
    options.pendingConfirm.sessionVersion === session.version &&
    options.pendingConfirm.resourceType === file.kind
    ? options.pendingConfirm
    : null;
  if (reusablePending) {
    await assertSession('confirm');
    options?.onStage?.('confirm');
    const confirmed = await confirmUploadedMedia(reusablePending, file, signal);
    options?.onPendingConfirm?.(null);
    return confirmed;
  }
  await assertSession('signature');
  options?.onStage?.('signature');
  let signed: UploadSignature;
  try {
    signed = unwrap((await withAbort(
      apiClient.post<Envelope<UploadSignature>>(API_ENDPOINTS.MEDIA.SIGNATURE,
        { purpose: 'tickets', resourceType: file.kind }, { signal }),
      signal,
      () => new MediaTransferError('Đã hủy tải tệp.', { stage: 'signature', aborted: true })
    )).data);
  } catch (cause) {
    if (isAbortCause(cause, signal)) throw new MediaTransferError('Đã hủy tải tệp.', { stage: 'signature', aborted: true });
    if (cause instanceof MediaTransferError) throw cause;
    throw new MediaTransferError(
      axios.isAxiosError(cause) && typeof cause.response?.data?.message === 'string' && cause.response.data.message
        ? cause.response.data.message
        : (cause instanceof Error && cause.message ? cause.message : 'Không thể xin quyền tải tệp từ máy chủ.'),
      { stage: 'signature', status: extractHttpStatus(cause) }
    );
  }
  await assertSession('upload');
  if (!/^[a-zA-Z0-9_-]+$/.test(signed.cloudName) || signed.resourceType !== file.kind || signed.deliveryType !== 'authenticated' ||
    signed.uploadUrl !== 'https://api.cloudinary.com/v1_1/' + signed.cloudName + '/' + file.kind + '/upload')
    throw new MediaTransferError('Máy chủ trả về địa chỉ tải tệp không hợp lệ.', { stage: 'signature' });
  if (!Array.isArray(signed.allowedFormats) || !signed.allowedFormats.includes(file.format) ||
    !Number.isFinite(signed.maxFileSize) || signed.maxFileSize <= 0 || file.bytes > signed.maxFileSize)
    throw new MediaTransferError('Tệp không đáp ứng giới hạn tải lên của máy chủ.', { stage: 'signature' });
  if (![signed.apiKey, signed.signature, signed.folder, signed.publicId, signed.intentToken, signed.tags, signed.context].every(value => typeof value === 'string' && value.length > 0) ||
    !Number.isSafeInteger(signed.timestamp)) throw new MediaTransferError('Thông tin ký tải tệp không đầy đủ.', { stage: 'signature' });
  options?.onStage?.('upload');
  const body = new FormData();
  body.append('file', { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);
  const fields = { api_key: signed.apiKey, timestamp: String(signed.timestamp), signature: signed.signature,
    folder: signed.folder, public_id: signed.publicId, type: signed.deliveryType, overwrite: 'false',
    tags: signed.tags, context: signed.context };
  Object.entries(fields).forEach(([key, value]) => body.append(key, value));
  let uploaded: { public_id?: string; resource_type?: string };
  try {
    uploaded = (await withAbort(
      uploadClient.post(signed.uploadUrl, body, {
        signal, headers: { 'Content-Type': 'multipart/form-data' },
      }),
      signal,
      () => new MediaTransferError('Đã hủy tải tệp.', { stage: 'upload', aborted: true })
    )).data as { public_id?: string; resource_type?: string };
  } catch (cause) {
    if (isAbortCause(cause, signal)) throw new MediaTransferError('Đã hủy tải tệp.', { stage: 'upload', aborted: true });
    throw new MediaTransferError(
      axios.isAxiosError(cause) && typeof cause.response?.data?.message === 'string' && cause.response.data.message
        ? cause.response.data.message
        : (axios.isAxiosError(cause) && cause.response?.data?.error?.message
          ? String(cause.response.data.error.message)
          : (cause instanceof Error && cause.message ? cause.message : 'Không tải được tệp lên dịch vụ lưu trữ.')),
      { stage: 'upload', status: extractHttpStatus(cause) }
    );
  }
  await assertSession('confirm');
  const expectedFullPublicId = signed.folder && !signed.publicId.startsWith(signed.folder + '/')
    ? signed.folder + '/' + signed.publicId
    : signed.publicId;
  if (uploaded.public_id !== expectedFullPublicId || uploaded.resource_type !== file.kind)
    throw new MediaTransferError('Tệp tải lên không khớp phiên đã ký.', { stage: 'upload' });
  const pending: PendingMediaConfirm = {
    uri: file.uri,
    sessionVersion: session.version,
    publicId: uploaded.public_id,
    intentToken: signed.intentToken,
    resourceType: file.kind,
    cloudName: signed.cloudName,
    allowedFormats: signed.allowedFormats,
    maxFileSize: signed.maxFileSize,
  };
  await savePendingMedia(pending, file, session.version);
  options?.onPendingConfirm?.(pending);
  options?.onStage?.('confirm');
  const confirmed = await confirmUploadedMedia(pending, file, signal);
  options?.onPendingConfirm?.(null);
  return confirmed;
}
