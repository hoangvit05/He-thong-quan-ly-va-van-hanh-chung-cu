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
export interface ConfirmedMedia {
  publicId: string; secureUrl: string; resourceType: MediaKind; format: string; bytes: number; purpose: string;
}
// Separate client: resident JWT and JSON defaults must never reach Cloudinary.
export const uploadClient = axios.create({ timeout: 120000 });
export async function uploadAttachment(file: Attachment, signal: AbortSignal): Promise<ConfirmedMedia> {
  validateAttachment(file);
  const session = await tokenStore.snapshot();
  async function assertSession() {
    const current = await tokenStore.snapshot();
    if (signal.aborted) throw new Error('Đã hủy tải tệp.');
    if (!session.token || current.version !== session.version) throw new Error('Phiên đăng nhập đã thay đổi. Vui lòng chọn lại tệp.');
  }
  await assertSession();
  const signed = unwrap((await apiClient.post<Envelope<UploadSignature>>(API_ENDPOINTS.MEDIA.SIGNATURE,
    { purpose: 'tickets', resourceType: file.kind }, { signal })).data);
  await assertSession();
  if (!/^[a-zA-Z0-9_-]+$/.test(signed.cloudName) || signed.resourceType !== file.kind || signed.deliveryType !== 'authenticated' ||
    signed.uploadUrl !== 'https://api.cloudinary.com/v1_1/' + signed.cloudName + '/' + file.kind + '/upload')
    throw new Error('Máy chủ trả về địa chỉ tải tệp không hợp lệ.');
  if (!Array.isArray(signed.allowedFormats) || !signed.allowedFormats.includes(file.format) ||
    !Number.isFinite(signed.maxFileSize) || signed.maxFileSize <= 0 || file.bytes > signed.maxFileSize)
    throw new Error('Tệp không đáp ứng giới hạn tải lên của máy chủ.');
  if (![signed.apiKey, signed.signature, signed.folder, signed.publicId, signed.intentToken, signed.tags, signed.context].every(value => typeof value === 'string' && value.length > 0) ||
    !Number.isSafeInteger(signed.timestamp)) throw new Error('Thông tin ký tải tệp không đầy đủ.');
  const body = new FormData();
  body.append('file', { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);
  const fields = { api_key: signed.apiKey, timestamp: String(signed.timestamp), signature: signed.signature,
    folder: signed.folder, public_id: signed.publicId, type: signed.deliveryType, overwrite: 'false',
    tags: signed.tags, context: signed.context };
  Object.entries(fields).forEach(([key, value]) => body.append(key, value));
  const uploaded = (await uploadClient.post(signed.uploadUrl, body, {
    signal, headers: { 'Content-Type': 'multipart/form-data' },
  })).data as { public_id?: string; resource_type?: string };
  await assertSession();
  if (uploaded.public_id !== signed.folder + '/' + signed.publicId || uploaded.resource_type !== file.kind)
    throw new Error('Tệp tải lên không khớp phiên đã ký.');
  const confirmed = unwrap((await apiClient.post<Envelope<ConfirmedMedia>>(API_ENDPOINTS.MEDIA.CONFIRM,
    { publicId: uploaded.public_id, resourceType: file.kind, intentToken: signed.intentToken }, { signal })).data);
  await assertSession();
  if (confirmed.publicId !== uploaded.public_id || confirmed.resourceType !== file.kind || confirmed.purpose !== 'tickets' ||
    !confirmed.secureUrl?.startsWith('https://res.cloudinary.com/' + signed.cloudName + '/') ||
    !Number.isSafeInteger(confirmed.bytes) || confirmed.bytes <= 0 || confirmed.bytes > Math.min(signed.maxFileSize, mediaLimits[file.kind]) ||
    !signed.allowedFormats.includes(confirmed.format)) throw new Error('Máy chủ chưa xác nhận tệp hợp lệ.');
  return confirmed;
}
