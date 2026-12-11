import type { ApiEnvelope } from '../auth.ts';
import {
  MEDIA_ENDPOINT_PATHS,
  type MediaApiClientLike,
  type MediaResourceType,
} from './types.ts';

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
