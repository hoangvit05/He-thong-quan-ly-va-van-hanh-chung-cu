import type { ApiEnvelope } from './auth';

export const PAGINATION_PAGE_LIMIT = 100;
export const PAGINATION_MAX_PAGES = 50;
export const PAGINATION_MAX_RECORDS = PAGINATION_PAGE_LIMIT * PAGINATION_MAX_PAGES;

export type PaginationTruncationReason =
  | 'MAX_PAGES_REACHED'
  | 'INVALID_PAGINATION'
  | 'ABORTED';

export interface PaginatedFetchResult<T> {
  items: T[];
  isComplete: boolean;
  truncated: boolean;
  aborted: boolean;
  pagesFetched: number;
  totalPages: number | null;
  totalItems: number | null;
  maxRecordsLimit: number;
  truncationReason?: PaginationTruncationReason;
}

export interface PaginatedApiClientLike {
  get(url: string, config?: { signal?: AbortSignal }): Promise<unknown>;
}

export interface FetchAllPaginatedOptions {
  signal?: AbortSignal;
  client?: PaginatedApiClientLike;
  maxPages?: number;
  pageLimit?: number;
}

export function formatPaginationWarning(
  label: string,
  result: Pick<PaginatedFetchResult<unknown>, 'items' | 'totalItems' | 'maxRecordsLimit' | 'truncationReason'>
): string {
  if (result.truncationReason === 'INVALID_PAGINATION') {
    return `Máy chủ trả về thông tin phân trang ${label} không nhất quán; dữ liệu hiển thị (${result.items.length} mục) có thể chưa đầy đủ.`;
  }
  const totalHint =
    typeof result.totalItems === 'number' ? `/${result.totalItems.toLocaleString('vi-VN')}` : '';
  return `Danh sách ${label} vượt giới hạn tải ${result.maxRecordsLimit.toLocaleString('vi-VN')} bản ghi (mới nạp ${result.items.length.toLocaleString('vi-VN')}${totalHint} mục); dữ liệu có thể chưa đầy đủ.`;
}

function isAbortSignalError(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { name?: string; code?: string };
  return anyErr.name === 'AbortError' || anyErr.name === 'CanceledError' || anyErr.code === 'ERR_CANCELED';
}

/**
 * Nạp danh sách từ API phân trang (limit <= 100 theo giới hạn validator Backend) và trả kèm metadata
 * đầy đủ để UI cảnh báo khi chạm trần MAX_PAGES (5.000 bản ghi) hoặc gặp metadata phân trang không hợp lệ.
 */
export async function fetchAllPaginatedItems<T>(
  baseEndpoint: string,
  extraParams?: Record<string, string | number | boolean | undefined | null>,
  signalOrOptions?: AbortSignal | FetchAllPaginatedOptions
): Promise<PaginatedFetchResult<T>> {
  const opts: FetchAllPaginatedOptions =
    signalOrOptions && typeof signalOrOptions === 'object' && 'aborted' in signalOrOptions
      ? { signal: signalOrOptions as AbortSignal }
      : (signalOrOptions as FetchAllPaginatedOptions) || {};

  const signal = opts.signal;
  const client =
    opts.client || ((await import('../api/axiosClient')).default as unknown as PaginatedApiClientLike);
  const pageLimit =
    typeof opts.pageLimit === 'number' && Number.isInteger(opts.pageLimit) && opts.pageLimit >= 1
      ? Math.min(opts.pageLimit, PAGINATION_PAGE_LIMIT)
      : PAGINATION_PAGE_LIMIT;
  const maxPages =
    typeof opts.maxPages === 'number' && Number.isInteger(opts.maxPages) && opts.maxPages >= 1
      ? Math.min(opts.maxPages, PAGINATION_MAX_PAGES)
      : PAGINATION_MAX_PAGES;

  const items: T[] = [];
  let page = 1;
  let pagesFetched = 0;
  let expectedTotalPages: number | null = null;
  let expectedTotalItems: number | null = null;
  let baselineLimit: number | null = null;
  let hasBaseline = false;
  let isComplete = true;
  let aborted = false;
  let truncationReason: PaginationTruncationReason | undefined;

  const markIncomplete = (reason: PaginationTruncationReason) => {
    isComplete = false;
    if (reason === 'ABORTED') aborted = true;
    truncationReason = reason;
  };

  while (page <= maxPages) {
    if (signal?.aborted) {
      markIncomplete('ABORTED');
      break;
    }

    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('limit', String(pageLimit));

    if (extraParams) {
      for (const [k, v] of Object.entries(extraParams)) {
        if (v !== undefined && v !== null && v !== '') {
          params.set(k, String(v));
        }
      }
    }

    const separator = baseEndpoint.includes('?') ? '&' : '?';
    let res: ApiEnvelope<T[]>;
    try {
      res = (await client.get(
        `${baseEndpoint}${separator}${params.toString()}`,
        signal ? { signal } : undefined
      )) as ApiEnvelope<T[]>;
    } catch (err: unknown) {
      if (isAbortSignalError(err, signal)) {
        markIncomplete('ABORTED');
        break;
      }
      throw err;
    }

    if (signal?.aborted) {
      markIncomplete('ABORTED');
      break;
    }

    if (res && res.success === false) {
      throw new Error(res.message || 'Máy chủ trả về lỗi khi tải dữ liệu phân trang.');
    }
    if (!res || !Array.isArray(res.data)) {
      throw new Error('Dữ liệu phân trang từ máy chủ không hợp lệ.');
    }

    pagesFetched += 1;
    items.push(...res.data);

    const pagination = res.pagination as
      | { page?: unknown; limit?: unknown; total?: unknown; totalPages?: unknown }
      | undefined;

    if (pagination !== undefined) {
      if (pagination === null || typeof pagination !== 'object') {
        markIncomplete('INVALID_PAGINATION');
        break;
      }

      if (pagination.page !== undefined && pagination.page !== null) {
        if (typeof pagination.page !== 'number' || !Number.isInteger(pagination.page) || pagination.page !== page) {
          markIncomplete('INVALID_PAGINATION');
          break;
        }
      }

      let resolvedLimit: number | null = null;
      if (pagination.limit !== undefined && pagination.limit !== null) {
        if (
          typeof pagination.limit !== 'number' ||
          !Number.isInteger(pagination.limit) ||
          pagination.limit < 1 ||
          pagination.limit > PAGINATION_PAGE_LIMIT
        ) {
          markIncomplete('INVALID_PAGINATION');
          break;
        }
        resolvedLimit = pagination.limit;
      }

      let resolvedTotal: number | null = null;
      if (pagination.total !== undefined && pagination.total !== null) {
        if (typeof pagination.total !== 'number' || !Number.isInteger(pagination.total) || pagination.total < 0) {
          markIncomplete('INVALID_PAGINATION');
          break;
        }
        resolvedTotal = pagination.total;
      }

      const rawTotalPages = pagination.totalPages;
      const validEmpty =
        res.data.length === 0 &&
        (resolvedTotal === 0 || resolvedTotal === null) &&
        (rawTotalPages === 0 || rawTotalPages === 1);

      if (validEmpty && page === 1 && !hasBaseline) {
        expectedTotalPages = rawTotalPages as number;
        expectedTotalItems = resolvedTotal ?? 0;
        break;
      }

      if (typeof rawTotalPages !== 'number' || !Number.isInteger(rawTotalPages) || rawTotalPages < 1) {
        markIncomplete('INVALID_PAGINATION');
        break;
      }

      const effectiveLimit = resolvedLimit ?? baselineLimit ?? pageLimit;
      if (res.data.length > effectiveLimit) {
        markIncomplete('INVALID_PAGINATION');
        break;
      }

      if (resolvedTotal !== null) {
        if (resolvedTotal === 0 && (res.data.length > 0 || rawTotalPages > 1)) {
          markIncomplete('INVALID_PAGINATION');
          break;
        }
        if (resolvedTotal > 0) {
          const expectedPagesFromTotal = Math.ceil(resolvedTotal / effectiveLimit);
          if (rawTotalPages !== expectedPagesFromTotal) {
            markIncomplete('INVALID_PAGINATION');
            break;
          }
          if (res.data.length === 0) {
            markIncomplete('INVALID_PAGINATION');
            break;
          }
        }
      }

      if (!hasBaseline) {
        hasBaseline = true;
        expectedTotalPages = rawTotalPages;
        expectedTotalItems = resolvedTotal;
        baselineLimit = resolvedLimit;
      } else {
        if (rawTotalPages !== expectedTotalPages) {
          markIncomplete('INVALID_PAGINATION');
          break;
        }
        if (expectedTotalItems !== resolvedTotal) {
          markIncomplete('INVALID_PAGINATION');
          break;
        }
        if (baselineLimit !== resolvedLimit) {
          markIncomplete('INVALID_PAGINATION');
          break;
        }
      }

      if (page >= rawTotalPages) {
        if (expectedTotalItems !== null && items.length !== expectedTotalItems) {
          markIncomplete('INVALID_PAGINATION');
        }
        break;
      }

      if (res.data.length === 0) {
        markIncomplete('INVALID_PAGINATION');
        break;
      }

      if (page >= maxPages) {
        markIncomplete('MAX_PAGES_REACHED');
        break;
      }
    } else {
      if (res.data.length < pageLimit) {
        expectedTotalPages = page;
        break;
      }
      if (page >= maxPages) {
        markIncomplete('MAX_PAGES_REACHED');
        break;
      }
    }

    page += 1;
  }

  return {
    items,
    isComplete,
    truncated: !isComplete,
    aborted,
    pagesFetched,
    totalPages: expectedTotalPages,
    totalItems: expectedTotalItems,
    maxRecordsLimit: pageLimit * maxPages,
    ...(truncationReason ? { truncationReason } : {}),
  };
}
