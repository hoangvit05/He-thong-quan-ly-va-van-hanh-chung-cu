// =========================================================================
// TRANG TIẾP NHẬN & PHẢN HỒI HÒM THƯ GÓP Ý CƯ DÂN (FEEDBACK MANAGEMENT)
// Phụ trách: Thành viên Oanh (Senior Full-Stack & UI/UX Integration Engineer)
// Định hướng thiết kế: Civic Clarity + Warm Modern (Dễ tiếp cận, thân thiện mọi lứa tuổi)
// Tuân thủ WCAG 2.2 AA, Touch target >= 44px, Nhãn tiếng Việt rõ ràng, Chống Race Condition
// =========================================================================

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import axiosClient from '../api/axiosClient';
import { API_ENDPOINTS } from '../api/endpoints';
import { getStoredUser, StoredUser, ApiEnvelope } from '../utils/auth';
import {
  validateFeedbackReplyPayload,
  FeedbackStatsSummary,
} from '../utils/announcementsFeedbackValidation';
import '../styles/feedback-management.css';
import {
  ApiErrorShape,
  FeedbackItem,
  FeedbackStatusFilter,
  PaginationMeta,
} from './feedback/types';
import {
  FeedbackDetailModal,
  FeedbackReplyModal,
} from './feedback/FeedbackModals';

export * from './feedback/types';

// -------------------------------------------------------------------------
// COMPONENT CHÍNH: FeedbackManagementPage
// -------------------------------------------------------------------------

export const FeedbackManagementPage: React.FC = () => {
  const isMountedRef = useRef<boolean>(true);
  const fetchSeqRef = useRef<number>(0);
  const statsSeqRef = useRef<number>(0);

  // Người dùng đăng nhập (Ban Quản Lý)
  const currentUser: StoredUser | null = useMemo(() => getStoredUser(), []);

  // Danh sách phản ánh & phân trang
  const [feedbacks, setFeedbacks] = useState<FeedbackItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 6,
    total: 0,
    totalPages: 1,
  });

  // Bộ lọc trạng thái & tìm kiếm
  const [statusFilter, setStatusFilter] = useState<FeedbackStatusFilter>('ALL');
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');

  // Thống kê tổng quan KPI
  const [stats, setStats] = useState<FeedbackStatsSummary>({
    total: 0,
    pending: 0,
    resolved: 0,
  });
  const [statsLoading, setStatsLoading] = useState<boolean>(false);

  // State Modal: Trả lời / Phản hồi phản ánh
  const [replyingFeedback, setReplyingFeedback] = useState<FeedbackItem | null>(null);
  const [replyContent, setReplyContent] = useState<string>('');
  const [replyIsResolved, setReplyIsResolved] = useState<boolean>(true);
  const [replySubmitting, setReplySubmitting] = useState<boolean>(false);
  const [replyError, setReplyError] = useState<string>('');

  // State Modal: Xem chi tiết phản ánh
  const [viewingFeedback, setViewingFeedback] = useState<FeedbackItem | null>(null);

  // State xử lý toggle trạng thái nhanh
  const [statusUpdatingId, setStatusUpdatingId] = useState<number | null>(null);

  // Toast phản hồi toàn cục
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Dọn dẹp mount ref
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Tự động tắt Toast sau 5 giây
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => {
      if (isMountedRef.current) setToast(null);
    }, 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Đóng modal bằng phím Escape (WCAG Keyboard Navigation)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (replyingFeedback && !replySubmitting) {
        setReplyingFeedback(null);
      } else if (viewingFeedback) {
        setViewingFeedback(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [replyingFeedback, replySubmitting, viewingFeedback]);

  // Debounce tìm kiếm 350ms
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 350);
    return () => clearTimeout(handler);
  }, [searchInput]);

  // Tiện ích trích xuất lỗi an toàn
  const parseErrorMessage = (err: unknown, fallback: string): string => {
    if (typeof err === 'object' && err !== null) {
      const apiErr = err as ApiErrorShape;
      if (typeof apiErr.message === 'string' && apiErr.message.trim()) {
        return apiErr.message;
      }
    }
    return fallback;
  };

  // Định dạng ngày giờ thân thiện cho người dùng Việt Nam
  const formatDateTime = (isoString?: string | null): string => {
    if (!isoString) return 'Chưa xác định';
    try {
      const date = new Date(isoString);
      if (isNaN(date.getTime())) return isoString;
      return new Intl.DateTimeFormat('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(date);
    } catch {
      return isoString;
    }
  };

  // -------------------------------------------------------------------------
  // NẠP THỐNG KÊ TỔNG QUAN (KPI COUNTERS)
  // -------------------------------------------------------------------------
  const fetchOverviewStats = useCallback(async () => {
    const seq = ++statsSeqRef.current;
    setStatsLoading(true);

    try {
      // Gọi song song 2 trạng thái isResolved=false và isResolved=true để lấy con số chính xác
      const [pendingRes, resolvedRes] = await Promise.all([
        axiosClient.get(`${API_ENDPOINTS.FEEDBACK.LIST}?isResolved=false&limit=1`) as Promise<ApiEnvelope<FeedbackItem[]>>,
        axiosClient.get(`${API_ENDPOINTS.FEEDBACK.LIST}?isResolved=true&limit=1`) as Promise<ApiEnvelope<FeedbackItem[]>>,
      ]);

      if (seq === statsSeqRef.current && isMountedRef.current) {
        const pendingCount = pendingRes?.pagination?.total ?? 0;
        const resolvedCount = resolvedRes?.pagination?.total ?? 0;
        const totalCount = pendingCount + resolvedCount;

        setStats({
          total: totalCount,
          pending: pendingCount,
          resolved: resolvedCount,
        });
      }
    } catch {
      // Bỏ qua lỗi thống kê phụ
    } finally {
      if (seq === statsSeqRef.current && isMountedRef.current) {
        setStatsLoading(false);
      }
    }
  }, []);

  // -------------------------------------------------------------------------
  // NẠP DANH SÁCH PHẢN ÁNH CÓ PHÂN TRANG VÀ BỘ LỌC (CHỐNG RACE CONDITION)
  // -------------------------------------------------------------------------
  const fetchFeedbacks = useCallback(
    async (pageToLoad: number = 1) => {
      const seq = ++fetchSeqRef.current;
      setLoading(true);
      setErrorMsg('');

      try {
        const params = new URLSearchParams();
        params.append('page', String(pageToLoad));
        params.append('limit', String(pagination.limit));

        if (statusFilter === 'PENDING') {
          params.append('isResolved', 'false');
        } else if (statusFilter === 'RESOLVED') {
          params.append('isResolved', 'true');
        }

        if (debouncedSearch.trim()) {
          params.append('search', debouncedSearch.trim());
        }

        const url = `${API_ENDPOINTS.FEEDBACK.LIST}?${params.toString()}`;
        const res = (await axiosClient.get(url)) as unknown as ApiEnvelope<FeedbackItem[]>;

        if (seq === fetchSeqRef.current && isMountedRef.current) {
          if (res && res.success && Array.isArray(res.data)) {
            const nextTotalPages = res.pagination ? Math.max(1, res.pagination.totalPages) : 1;
            const nextTotal = res.pagination?.total ?? res.data.length;
            if (res.data.length === 0 && pageToLoad > 1 && nextTotal > 0 && pageToLoad > nextTotalPages) {
              void fetchFeedbacks(nextTotalPages);
              return;
            }
            setFeedbacks(res.data);
            if (res.pagination) {
              setPagination({
                page: res.pagination.page,
                limit: res.pagination.limit,
                total: res.pagination.total,
                totalPages: nextTotalPages,
              });
            }
          } else {
            setFeedbacks([]);
            setErrorMsg(res?.message || 'Không thể tải danh sách phản ánh.');
          }
        }
      } catch (err: unknown) {
        if (seq === fetchSeqRef.current && isMountedRef.current) {
          setFeedbacks([]);
          setErrorMsg(parseErrorMessage(err, 'Lỗi kết nối máy chủ khi tải hòm thư góp ý.'));
        }
      } finally {
        if (seq === fetchSeqRef.current && isMountedRef.current) {
          setLoading(false);
        }
      }
    },
    [pagination.limit, statusFilter, debouncedSearch]
  );

  useEffect(() => {
    fetchFeedbacks(1);
  }, [fetchFeedbacks]);

  useEffect(() => {
    fetchOverviewStats();
  }, [fetchOverviewStats]);

  // -------------------------------------------------------------------------
  // HÀNH ĐỘNG 1: GỬI CÂU TRẢ LỜI PHẢN HỒI (POST /api/feedback/:id/reply)
  // -------------------------------------------------------------------------
  const openReplyModal = (feedback: FeedbackItem) => {
    setReplyingFeedback(feedback);
    setReplyContent(feedback.reply || '');
    setReplyIsResolved(true);
    setReplyError('');
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyingFeedback || replySubmitting) return;
    setReplyError('');

    // Kiểm định nội dung phản hồi
    const valResult = validateFeedbackReplyPayload(replyContent);
    if (!valResult.isValid || !valResult.data) {
      setReplyError(valResult.error || 'Nội dung phản hồi không hợp lệ.');
      return;
    }

    setReplySubmitting(true);

    try {
      const url = API_ENDPOINTS.FEEDBACK.REPLY(replyingFeedback.id);
      await axiosClient.post(url, {
        reply: valResult.data.reply,
        isResolved: replyIsResolved,
      });

      if (!isMountedRef.current) return;
      setToast({
        type: 'success',
        message: `Đã gửi câu trả lời phản hồi tới cư dân cho phản ánh #${replyingFeedback.id}.`,
      });
      setReplyingFeedback(null);
      fetchFeedbacks(pagination.page);
      fetchOverviewStats();
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setReplyError(parseErrorMessage(err, 'Lỗi khi gửi câu trả lời phản hồi.'));
    } finally {
      if (isMountedRef.current) {
        setReplySubmitting(false);
      }
    }
  };

  // -------------------------------------------------------------------------
  // HÀNH ĐỘNG 2: CẬP NHẬT TRẠNG THÁI NHANH (PATCH /api/feedback/:id/status)
  // -------------------------------------------------------------------------
  const handleToggleStatus = async (feedback: FeedbackItem) => {
    if (statusUpdatingId !== null) return;
    const nextStatus = !feedback.isResolved;
    setStatusUpdatingId(feedback.id);

    try {
      await axiosClient.patch(API_ENDPOINTS.FEEDBACK.UPDATE_STATUS(feedback.id), {
        isResolved: nextStatus,
      });

      if (!isMountedRef.current) return;
      setToast({
        type: 'success',
        message: nextStatus
          ? `Đã đánh dấu phản ánh #${feedback.id} là Đã giải quyết.`
          : `Đã mở lại trạng thái Chưa giải quyết cho phản ánh #${feedback.id}.`,
      });
      fetchFeedbacks(pagination.page);
      fetchOverviewStats();
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setToast({
        type: 'error',
        message: parseErrorMessage(err, 'Không thể cập nhật trạng thái phản ánh.'),
      });
    } finally {
      if (isMountedRef.current) {
        setStatusUpdatingId(null);
      }
    }
  };

  return (
    <div className="feedback-page">

      {/* 1. HEADER */}
      <header className="fb-header-card">
        <div>
          <span
            style={{
              display: 'inline-block',
              padding: '0.15rem 0.65rem',
              borderRadius: '9999px',
              fontSize: '0.7rem',
              fontWeight: 700,
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
              backgroundColor: '#ede9fe',
              color: '#5b21b6',
              border: '1px solid #ddd6fe',
              marginBottom: '0.5rem',
            }}
          >
            💬 Phản ánh & Đóng góp
          </span>
          <h1 className="fb-title">Hòm Thư Phản Ánh & Góp Ý Cư Dân</h1>
          <p className="fb-sub">
            Tiếp nhận tâm tư, ý kiến đóng góp của cư dân và gửi phản hồi giải quyết chính thức từ Ban Quản Lý
          </p>
        </div>
      </header>

      {/* 2. KPI METRICS CARDS */}
      <section className="fb-kpi-grid" aria-label="Thống kê hòm thư góp ý">
        <button
          type="button"
          onClick={() => setStatusFilter('ALL')}
          className={`kpi-card ${statusFilter === 'ALL' ? 'kpi-card-active' : ''}`}
        >
          <div className="kpi-label">
            <span>Tổng số ý kiến</span>
            <span>📬</span>
          </div>
          <div className="kpi-value" style={{ color: '#5b21b6' }}>{statsLoading ? '...' : stats.total}</div>
          <div className="kpi-subtext">Tất cả phản ánh đã tiếp nhận</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('PENDING')}
          className={`kpi-card kpi-card-pending ${statusFilter === 'PENDING' ? 'kpi-card-active' : ''}`}
        >
          <div className="kpi-label">
            <span>Chưa giải quyết</span>
            <span style={{ color: '#d97706' }}>⏳</span>
          </div>
          <div className="kpi-value" style={{ color: '#b45309' }}>
            {statsLoading ? '...' : stats.pending}
          </div>
          <div className="kpi-subtext">Cần BQL kiểm tra và phản hồi</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('RESOLVED')}
          className={`kpi-card kpi-card-resolved ${statusFilter === 'RESOLVED' ? 'kpi-card-active' : ''}`}
        >
          <div className="kpi-label">
            <span>Đã giải quyết xong</span>
            <span style={{ color: '#059669' }}>✅</span>
          </div>
          <div className="kpi-value" style={{ color: '#047857' }}>
            {statsLoading ? '...' : stats.resolved}
          </div>
          <div className="kpi-subtext">Đã gửi câu trả lời phản hồi</div>
        </button>
      </section>

      {/* 3. FILTER & SEARCH */}
      <section className="fb-controls-card">
        <div className="filter-pills-row" role="tablist" aria-label="Bộ lọc trạng thái phản ánh">
          <button
            type="button"
            className={`filter-pill-btn ${statusFilter === 'ALL' ? 'filter-pill-btn-active' : ''}`}
            onClick={() => setStatusFilter('ALL')}
          >
            Tất cả ({stats.total})
          </button>
          <button
            type="button"
            className={`filter-pill-btn ${statusFilter === 'PENDING' ? 'filter-pill-btn-active' : ''}`}
            onClick={() => setStatusFilter('PENDING')}
          >
            ⏳ Chưa giải quyết ({stats.pending})
          </button>
          <button
            type="button"
            className={`filter-pill-btn ${statusFilter === 'RESOLVED' ? 'filter-pill-btn-active' : ''}`}
            onClick={() => setStatusFilter('RESOLVED')}
          >
            ✅ Đã giải quyết ({stats.resolved})
          </button>
        </div>

        <div className="search-row">
          <input
            type="text"
            className="form-input"
            placeholder="🔍 Tìm kiếm theo tiêu đề, nội dung phản ánh..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              fetchFeedbacks(pagination.page);
              fetchOverviewStats();
            }}
            title="Làm mới danh sách phản ánh"
          >
            🔄 Tải lại dữ liệu
          </button>
        </div>
      </section>

      {/* 4. MAIN LIST */}
      <div className="feedback-list-container">
        {loading ? (
          <div className="state-empty-box">
            <div style={{ fontSize: '2rem' }}>⏳</div>
            <h2 className="state-empty-title">Đang tải danh sách hòm thư góp ý...</h2>
            <p className="state-empty-desc">Vui lòng chờ trong giây lát.</p>
          </div>
        ) : errorMsg ? (
          <div className="state-empty-box" style={{ borderColor: '#fca5a5', background: '#fef2f2' }}>
            <div style={{ fontSize: '2rem' }}>⚠️</div>
            <h2 className="state-empty-title" style={{ color: '#991b1b' }}>
              Không thể tải dữ liệu hòm thư góp ý
            </h2>
            <p className="state-empty-desc" style={{ color: '#b91c1c' }}>
              {errorMsg}
            </p>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ marginTop: '1rem', display: 'inline-flex' }}
              onClick={() => fetchFeedbacks(pagination.page)}
            >
              Thử lại
            </button>
          </div>
        ) : feedbacks.length === 0 ? (
          <div className="state-empty-box">
            <div style={{ fontSize: '2.5rem' }}>🎉</div>
            <h2 className="state-empty-title">Không có phản ánh nào</h2>
            <p className="state-empty-desc">
              {statusFilter !== 'ALL' || debouncedSearch
                ? 'Không tìm thấy phản ánh nào phù hợp với bộ lọc tìm kiếm hiện tại.'
                : 'Hiện tại hòm thư góp ý không có phản ánh nào đang chờ xử lý.'}
            </p>
          </div>
        ) : (
          <div className="fb-grid">
            {feedbacks.map((item) => (
              <article key={item.id} className="fb-card">
                {/* HEADER CARD */}
                <div className="fb-card-header">
                  <span style={{ fontSize: '0.9375rem', fontWeight: 700, color: '#0f172a' }}>
                    Phản ánh #{item.id}
                  </span>
                  <div>
                    {item.isResolved ? (
                      <span className="status-badge badge-resolved">
                        ✓ Đã giải quyết
                      </span>
                    ) : (
                      <span className="status-badge badge-pending">
                        ⏳ Chưa giải quyết
                      </span>
                    )}
                  </div>
                </div>

                {/* BODY CARD */}
                <div className="fb-card-body">
                  <div className="fb-meta-box">
                    <span>
                      📍 Vị trí:{' '}
                      <strong>
                        {item.room ? `P.${item.room.roomNumber} (Tầng ${item.room.floor || '?'})` : 'Khu vực chung'}
                      </strong>
                    </span>
                    <span>
                      Cư dân: <strong>{item.resident?.fullName || 'Cư dân'}</strong>
                    </span>
                  </div>

                  <div>
                    <h3 className="fb-card-title">{item.title}</h3>
                    <p className="fb-card-content" style={{ marginTop: '0.375rem' }}>
                      {item.content}
                    </p>
                  </div>

                  {/* KHỐI HIỂN THỊ CÂU TRẢ LỜI CỦA BQL (NẾU CÓ) */}
                  {item.reply ? (
                    <div className="fb-reply-box">
                      <div className="fb-reply-title">
                        <span>💬 Phản hồi từ Ban Quản Lý:</span>
                        {item.repliedAt && (
                          <span style={{ fontSize: '0.75rem', fontWeight: 400, color: '#15803d' }}>
                            {formatDateTime(item.repliedAt)}
                          </span>
                        )}
                      </div>
                      <p className="fb-reply-content">{item.reply}</p>
                    </div>
                  ) : (
                    <div style={{ fontSize: '0.8125rem', color: '#94a3b8', fontStyle: 'italic' }}>
                      Chưa có câu trả lời phản hồi từ Ban Quản Lý.
                    </div>
                  )}

                  <div style={{ fontSize: '0.8125rem', color: '#94a3b8', marginTop: 'auto' }}>
                    Thời gian gửi: {formatDateTime(item.createdAt)}
                  </div>
                </div>

                {/* FOOTER CARD */}
                <div className="fb-card-footer">
                  <div className="fb-actions-row">
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => openReplyModal(item)}
                    >
                      {item.reply ? '✏️ Sửa câu trả lời' : '💬 Soạn phản hồi'}
                    </button>

                    <button
                      type="button"
                      className={item.isResolved ? 'btn btn-secondary' : 'btn btn-success'}
                      disabled={statusUpdatingId === item.id}
                      onClick={() => handleToggleStatus(item)}
                    >
                      {statusUpdatingId === item.id
                        ? 'Đang lưu...'
                        : item.isResolved
                        ? '↩ Mở lại'
                        : '✓ Đã xong'}
                    </button>
                  </div>

                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ flex: 'none', width: '100%', minHeight: '38px', fontSize: '0.875rem' }}
                    onClick={() => setViewingFeedback(item)}
                  >
                    📄 Xem chi tiết toàn diện
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}

        {/* 5. PAGINATION */}
        {feedbacks.length > 0 && pagination.totalPages > 1 && (
          <nav className="pagination-bar" aria-label="Phân trang hòm thư góp ý">
            <div className="pagination-info">
              Trang <strong>{pagination.page}</strong> / <strong>{pagination.totalPages}</strong> (Tổng cộng {pagination.total} phản ánh)
            </div>
            <div className="pagination-btns">
              <button
                type="button"
                className="pagination-btn"
                disabled={pagination.page <= 1 || loading}
                onClick={() => fetchFeedbacks(pagination.page - 1)}
              >
                ◀ Trang trước
              </button>
              <button
                type="button"
                className="pagination-btn"
                disabled={pagination.page >= pagination.totalPages || loading}
                onClick={() => fetchFeedbacks(pagination.page + 1)}
              >
                Trang sau ▶
              </button>
            </div>
          </nav>
        )}
      </div>

      <FeedbackReplyModal
        feedback={replyingFeedback}
        replyContent={replyContent}
        onChangeReplyContent={setReplyContent}
        replyIsResolved={replyIsResolved}
        onChangeReplyIsResolved={setReplyIsResolved}
        submitting={replySubmitting}
        error={replyError}
        onClose={() => setReplyingFeedback(null)}
        onSubmit={handleSendReply}
      />

      <FeedbackDetailModal
        feedback={viewingFeedback}
        formatDateTime={formatDateTime}
        onClose={() => setViewingFeedback(null)}
      />

      {/* ========================================================================= */}
      {/* TOAST NOTIFICATION                                                        */}
      {/* ========================================================================= */}
      {toast && (
        <aside
          className={`toast-banner ${toast.type === 'success' ? 'toast-success' : 'toast-error'}`}
          role="status"
          aria-live="polite"
        >
          <span>{toast.type === 'success' ? '✓' : '⚠️'}</span>
          <span>{toast.message}</span>
          <button
            type="button"
            className="toast-close-btn"
            onClick={() => setToast(null)}
            aria-label="Tắt thông báo"
          >
            ×
          </button>
        </aside>
      )}
    </div>
  );
};

export default FeedbackManagementPage;
