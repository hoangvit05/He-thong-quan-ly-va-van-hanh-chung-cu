import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  fetchAllPaginatedItems,
  formatPaginationWarning,
  PAGINATION_MAX_PAGES,
  PAGINATION_PAGE_LIMIT,
  PAGINATION_MAX_RECORDS,
} from '../src/utils/apiPagination.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webRoot = path.join(__dirname, '..');

function makeItems(count, startId = 1) {
  return Array.from({ length: count }, (_, i) => ({ id: startId + i }));
}

describe('1. WEB PAGINATION COMPLETENESS & BOUNDARY PROTECTION (PHASE E)', () => {
  it('PG-01: Dữ liệu dưới giới hạn -> trả isComplete=true, truncated=false và gom đủ các trang', async () => {
    const requestedUrls = [];
    const client = {
      get: async (url) => {
        requestedUrls.push(url);
        const page = Number(new URLSearchParams(url.split('?')[1]).get('page'));
        return {
          success: true,
          data: page === 3 ? makeItems(40, 201) : makeItems(100, (page - 1) * 100 + 1),
          pagination: { page, limit: 100, total: 240, totalPages: 3 },
        };
      },
    };

    const result = await fetchAllPaginatedItems('/api/rooms', { role: 'BQL' }, { client });
    assert.strictEqual(result.items.length, 240);
    assert.strictEqual(result.isComplete, true);
    assert.strictEqual(result.truncated, false);
    assert.strictEqual(result.aborted, false);
    assert.strictEqual(result.pagesFetched, 3);
    assert.strictEqual(result.totalPages, 3);
    assert.strictEqual(result.totalItems, 240);
    assert.strictEqual(requestedUrls.length, 3);
    assert.match(requestedUrls[0], /limit=100/);
    assert.match(requestedUrls[0], /role=BQL/);
  });

  it('PG-02: Đúng giới hạn MAX_PAGES (50 trang) -> vẫn là isComplete=true, không báo cắt nhầm', async () => {
    let calls = 0;
    const client = {
      get: async (url) => {
        calls++;
        const page = Number(new URLSearchParams(url.split('?')[1]).get('page'));
        return {
          success: true,
          data: makeItems(100, (page - 1) * 100 + 1),
          pagination: {
            page,
            limit: PAGINATION_PAGE_LIMIT,
            total: PAGINATION_MAX_RECORDS,
            totalPages: PAGINATION_MAX_PAGES,
          },
        };
      },
    };

    const result = await fetchAllPaginatedItems('/api/notifications', undefined, { client });
    assert.strictEqual(calls, PAGINATION_MAX_PAGES);
    assert.strictEqual(result.pagesFetched, PAGINATION_MAX_PAGES);
    assert.strictEqual(result.items.length, PAGINATION_MAX_RECORDS);
    assert.strictEqual(result.isComplete, true);
    assert.strictEqual(result.truncated, false);
    assert.strictEqual(result.truncationReason, undefined);
  });

  it('PG-03: Vượt giới hạn MAX_PAGES (55 trang hoặc thiếu pagination metadata ở trang 50) -> dừng an toàn và báo truncated=true', async () => {
    let calls = 0;
    const client = {
      get: async (url) => {
        calls++;
        const page = Number(new URLSearchParams(url.split('?')[1]).get('page'));
        return {
          success: true,
          data: makeItems(100, (page - 1) * 100 + 1),
          pagination: { page, limit: 100, total: 5500, totalPages: 55 },
        };
      },
    };

    const result = await fetchAllPaginatedItems('/api/notifications', undefined, { client });
    assert.strictEqual(calls, PAGINATION_MAX_PAGES);
    assert.strictEqual(result.items.length, PAGINATION_MAX_RECORDS);
    assert.strictEqual(result.isComplete, false);
    assert.strictEqual(result.truncated, true);
    assert.strictEqual(result.truncationReason, 'MAX_PAGES_REACHED');
    assert.strictEqual(result.totalItems, 5500);
    assert.match(formatPaginationWarning('thông báo', result), /5\.000/);

    // Trường hợp server không trả metadata pagination nhưng trả full page đến giới hạn
    let noMetaCalls = 0;
    const noMetaClient = {
      get: async () => {
        noMetaCalls++;
        return { success: true, data: makeItems(10, noMetaCalls * 10) };
      },
    };
    const noMetaRes = await fetchAllPaginatedItems('/api/rooms', undefined, {
      client: noMetaClient,
      maxPages: 3,
      pageLimit: 10,
    });
    assert.strictEqual(noMetaCalls, 3);
    assert.strictEqual(noMetaRes.isComplete, false);
    assert.strictEqual(noMetaRes.truncated, true);
    assert.strictEqual(noMetaRes.truncationReason, 'MAX_PAGES_REACHED');
  });

  it('PG-04: Backend trả totalPages không hợp lệ -> dừng ngay không lặp vô hạn và báo INVALID_PAGINATION', async () => {
    for (const badPagination of [
      { page: 1, limit: 100, total: 50, totalPages: 0 },
      { page: 1, limit: 100, total: 50, totalPages: -3 },
      { page: 1, limit: 100, total: 50, totalPages: Number.NaN },
      { page: 1, limit: 100, total: 50, totalPages: Number.POSITIVE_INFINITY },
      { page: 1, limit: 100, total: 50, totalPages: 'invalid' },
      { page: 1, limit: 100, total: -1, totalPages: 2 },
    ]) {
      let calls = 0;
      const result = await fetchAllPaginatedItems('/api/rooms', undefined, {
        client: {
          get: async () => {
            calls++;
            return { success: true, data: makeItems(10), pagination: badPagination };
          },
        },
      });
      assert.strictEqual(calls, 1);
      assert.strictEqual(result.isComplete, false);
      assert.strictEqual(result.truncated, true);
      assert.strictEqual(result.truncationReason, 'INVALID_PAGINATION');
    }

    // Trang kế tiếp rỗng dù server báo totalPages > page -> dừng không lãng phí request
    let emptyGapCalls = 0;
    const gapResult = await fetchAllPaginatedItems('/api/rooms', undefined, {
      client: {
        get: async () => {
          emptyGapCalls++;
          return {
            success: true,
            data: emptyGapCalls === 1 ? makeItems(10) : [],
            pagination: { page: emptyGapCalls, limit: 100, total: 500, totalPages: 5 },
          };
        },
      },
    });
    assert.strictEqual(emptyGapCalls, 2);
    assert.strictEqual(gapResult.isComplete, false);
    assert.strictEqual(gapResult.truncationReason, 'INVALID_PAGINATION');
  });

  it('PG-05: API lỗi giữa chừng -> ném lỗi để caller xử lý, không im lặng trả trang 1', async () => {
    let calls = 0;
    await assert.rejects(
      () =>
        fetchAllPaginatedItems('/api/rooms', undefined, {
          client: {
            get: async () => {
              calls++;
              if (calls === 1) {
                return {
                  success: true,
                  data: makeItems(100),
                  pagination: { page: 1, limit: 100, total: 200, totalPages: 2 },
                };
              }
              const err = new Error('Máy chủ lỗi 503');
              err.status = 503;
              throw err;
            },
          },
        }),
      /503/
    );
    assert.strictEqual(calls, 2);
  });

  it('PG-06: Request bị hủy bởi AbortController -> dừng và đánh dấu aborted=true, isComplete=false', async () => {
    const controller = new AbortController();
    let calls = 0;
    const res = await fetchAllPaginatedItems('/api/rooms', undefined, {
      signal: controller.signal,
      client: {
        get: async () => {
          calls++;
          controller.abort();
          return {
            success: true,
            data: makeItems(100),
            pagination: { page: 1, limit: 100, total: 300, totalPages: 3 },
          };
        },
      },
    });
    assert.strictEqual(calls, 1);
    assert.strictEqual(res.aborted, true);
    assert.strictEqual(res.isComplete, false);
    assert.strictEqual(res.truncated, true);
    assert.strictEqual(res.truncationReason, 'ABORTED');
  });

  it('PG-07: Không có dữ liệu (rỗng, total=0, totalPages=0 hoặc 1) -> isComplete=true, truncated=false', async () => {
    for (const totalPages of [0, 1]) {
      const res = await fetchAllPaginatedItems('/api/notifications', undefined, {
        client: {
          get: async () => ({
            success: true,
            data: [],
            pagination: { page: 1, limit: 100, total: 0, totalPages },
          }),
        },
      });
      assert.deepStrictEqual(res.items, []);
      assert.strictEqual(res.isComplete, true);
      assert.strictEqual(res.truncated, false);
      assert.strictEqual(res.aborted, false);
    }
  });

  it('PG-08: Mọi trang Web dùng fetchAllPaginatedItems đều xử lý cảnh báo khi dữ liệu bị cắt', () => {
    for (const pageFile of [
      'src/pages/AnnouncementsPage.tsx',
      'src/pages/BillingManagerPage.tsx',
      'src/pages/ResidentsPage.tsx',
      'src/pages/TicketDispatchPage.tsx',
    ]) {
      const src = fs.readFileSync(path.join(webRoot, pageFile), 'utf8');
      assert.strictEqual(
        src.includes('formatPaginationWarning'),
        true,
        `${pageFile} phải gọi formatPaginationWarning khi kết quả bị truncated`
      );
      assert.strictEqual(
        src.includes('.truncated'),
        true,
        `${pageFile} phải kiểm tra cờ .truncated`
      );
    }
  });
});
