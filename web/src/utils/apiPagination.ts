import axiosClient from '../api/axiosClient';
import { ApiEnvelope } from './auth';

/**
 * Nạp toàn bộ danh sách từ API hỗ trợ phân trang với limit <= 100 theo đúng giới hạn validator Backend.
 * Tránh truyền limit=200 gây lỗi HTTP 400 Bad Request hoặc cắt bớt dữ liệu vượt quá 100 bản ghi.
 */
export async function fetchAllPaginatedItems<T>(
  baseEndpoint: string,
  extraParams?: Record<string, string | number | boolean | undefined | null>,
  signal?: AbortSignal
): Promise<T[]> {
  const PAGE_LIMIT = 100;
  const MAX_PAGES = 50;
  const items: T[] = [];
  let page = 1;
  let totalPages = 1;

  while (page <= totalPages && page <= MAX_PAGES) {
    if (signal?.aborted) {
      break;
    }

    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('limit', String(PAGE_LIMIT));

    if (extraParams) {
      for (const [k, v] of Object.entries(extraParams)) {
        if (v !== undefined && v !== null && v !== '') {
          params.set(k, String(v));
        }
      }
    }

    const separator = baseEndpoint.includes('?') ? '&' : '?';
    const res = (await axiosClient.get(
      `${baseEndpoint}${separator}${params.toString()}`,
      signal ? { signal } : undefined
    )) as unknown as ApiEnvelope<T[]>;

    if (Array.isArray(res?.data)) {
      items.push(...res.data);
    }

    const serverTotalPages = res?.pagination?.totalPages;
    if (typeof serverTotalPages === 'number' && Number.isFinite(serverTotalPages) && serverTotalPages >= 1) {
      totalPages = serverTotalPages;
    } else if (!res?.data || res.data.length < PAGE_LIMIT) {
      break;
    }

    page += 1;
  }

  return items;
}
