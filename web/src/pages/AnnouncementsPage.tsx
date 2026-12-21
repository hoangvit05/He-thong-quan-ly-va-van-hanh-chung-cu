// =========================================================================
// TRANG QUẢN LÝ & PHÁT THÔNG BÁO TÒA NHÀ (ANNOUNCEMENTS PAGE)
// Phụ trách: Thành viên Oanh (Senior Full-Stack & UI/UX Integration Engineer)
// Định hướng thiết kế: Civic Clarity + Warm Modern (Dễ tiếp cận, thân thiện mọi lứa tuổi)
// Tuân thủ WCAG 2.2 AA, Touch target >= 44px, Nhãn tiếng Việt rõ ràng, Chống Race Condition
// =========================================================================

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import axiosClient from '../api/axiosClient';
import { API_ENDPOINTS } from '../api/endpoints';
import { getStoredUser, StoredUser, ApiEnvelope } from '../utils/auth';
import { fetchAllPaginatedItems, formatPaginationWarning } from '../utils/apiPagination';
import {
  validateAnnouncementPayload,
  AnnouncementStatsSummary,
} from '../utils/announcementsFeedbackValidation';
import '../styles/announcements.css';
import {
  ApiErrorShape,
  NotificationItem,
  PaginationMeta,
  RoomOption,
  ScopeFilterType,
} from './announcements/types';
import {
  AnnouncementDetailModal,
  CreateAnnouncementModal,
} from './announcements/AnnouncementModals';

export * from './announcements/types';

// -------------------------------------------------------------------------
// COMPONENT CHÍNH: AnnouncementsPage
// -------------------------------------------------------------------------

export const AnnouncementsPage: React.FC = () => {
  const isMountedRef = useRef<boolean>(true);
  const fetchSeqRef = useRef<number>(0);
  const statsSeqRef = useRef<number>(0);

  // Người dùng đăng nhập (Ban Quản Lý / Admin)
  const currentUser: StoredUser | null = useMemo(() => getStoredUser(), []);

  // Danh sách thông báo & phân trang
  const [announcements, setAnnouncements] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 6,
    total: 0,
    totalPages: 1,
  });

  // Bộ lọc phạm vi & tìm kiếm
  const [scopeFilter, setScopeFilter] = useState<ScopeFilterType>('ALL');
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');

  // Chỉ số thống kê KPI
  const [stats, setStats] = useState<AnnouncementStatsSummary>({
    total: 0,
    allBuilding: 0,
    targetedRoom: 0,
  });
  const [statsLoading, setStatsLoading] = useState<boolean>(false);

  // Danh mục phòng nạp cho dropdown tạo thông báo
  const [availableRooms, setAvailableRooms] = useState<RoomOption[]>([]);
  const [dataTruncationWarning, setDataTruncationWarning] = useState<string>('');
  const [statsTruncationWarning, setStatsTruncationWarning] = useState<string>('');
  const [roomsTruncationWarning, setRoomsTruncationWarning] = useState<string>('');

  // State Modal: Soạn thông báo mới
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [createTitle, setCreateTitle] = useState<string>('');
  const [createContent, setCreateContent] = useState<string>('');
  const [createScope, setCreateScope] = useState<'ALL' | 'ROOM'>('ALL');
  const [createTargetRoom, setCreateTargetRoom] = useState<string>('');
  const [createSubmitting, setCreateSubmitting] = useState<boolean>(false);
  const [createError, setCreateError] = useState<string>('');

  // State Modal: Xem chi tiết thông báo
  const [viewingItem, setViewingItem] = useState<NotificationItem | null>(null);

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

  // Đóng modal bằng phím Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isCreateModalOpen && !createSubmitting) {
        setIsCreateModalOpen(false);
      } else if (viewingItem) {
        setViewingItem(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCreateModalOpen, createSubmitting, viewingItem]);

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
  // NẠP DANH SÁCH PHÒNG PHỤC VỤ CHỌN CĂN HỘ NHẬN THÔNG BÁO
  // -------------------------------------------------------------------------
  const fetchAvailableRooms = useCallback(async () => {
    try {
      const roomsRes = await fetchAllPaginatedItems<RoomOption>(API_ENDPOINTS.ROOMS.LIST);
      if (isMountedRef.current) {
        setAvailableRooms(roomsRes.items);
        setRoomsTruncationWarning(
          roomsRes.truncated && !roomsRes.aborted
            ? formatPaginationWarning('căn hộ', roomsRes)
            : ''
        );
      }
    } catch {
      // Giữ danh sách rỗng nếu có lỗi cục bộ
    }
  }, []);

  useEffect(() => {
    fetchAvailableRooms();
  }, [fetchAvailableRooms]);

  // -------------------------------------------------------------------------
  // NẠP THỐNG KÊ TỔNG QUAN (KPI)
  // -------------------------------------------------------------------------
  const fetchOverviewStats = useCallback(async () => {
    const seq = ++statsSeqRef.current;
    setStatsLoading(true);

    try {
      const allRes = await fetchAllPaginatedItems<NotificationItem>(
        API_ENDPOINTS.NOTIFICATIONS.LIST,
        undefined,
        { pageLimit: 50 }
      );
      const allItems = allRes.items;

      if (seq === statsSeqRef.current && isMountedRef.current) {
        let general = 0;
        let targeted = 0;
        for (const item of allItems) {
          if (item.targetRoom && item.targetRoom.trim()) {
            targeted++;
          } else {
            general++;
          }
        }
        setStats({
          total: allItems.length,
          allBuilding: general,
          targetedRoom: targeted,
        });
        setStatsTruncationWarning(
          allRes.truncated && !allRes.aborted
            ? formatPaginationWarning('thống kê thông báo', allRes)
            : ''
        );
      }
    } catch {
      // Không chặn giao diện chính nếu lỗi thống kê
    } finally {
      if (seq === statsSeqRef.current && isMountedRef.current) {
        setStatsLoading(false);
      }
    }
  }, []);

  // -------------------------------------------------------------------------
  // NẠP DANH SÁCH THÔNG BÁO CÓ PHÂN TRANG VÀ BỘ LỌC
  // -------------------------------------------------------------------------
  const fetchAnnouncements = useCallback(
    async (pageToLoad: number = 1) => {
      const seq = ++fetchSeqRef.current;
      setLoading(true);
      setErrorMsg('');

      try {
        const hasLocalFilter = scopeFilter !== 'ALL' || Boolean(debouncedSearch.trim());

        if (!hasLocalFilter) {
          const params = new URLSearchParams();
          params.append('page', String(pageToLoad));
          params.append('limit', String(pagination.limit));

          const url = `${API_ENDPOINTS.NOTIFICATIONS.LIST}?${params.toString()}`;
          const res = (await axiosClient.get(url)) as unknown as ApiEnvelope<NotificationItem[]>;

          if (seq === fetchSeqRef.current && isMountedRef.current) {
            setDataTruncationWarning('');
            if (res && res.success && Array.isArray(res.data)) {
              setAnnouncements(res.data);
              if (res.pagination) {
                setPagination({
                  page: res.pagination.page,
                  limit: res.pagination.limit,
                  total: res.pagination.total,
                  totalPages: Math.max(1, res.pagination.totalPages),
                });
              }
            } else {
              setAnnouncements([]);
              setErrorMsg(res?.message || 'Không thể tải danh sách thông báo.');
            }
          }
        } else {
          // Backend /api/notifications giới hạn tối đa limit=50 mỗi trang
          const listRes = await fetchAllPaginatedItems<NotificationItem>(
            API_ENDPOINTS.NOTIFICATIONS.LIST,
            undefined,
            { pageLimit: 50 }
          );

          if (seq !== fetchSeqRef.current || !isMountedRef.current) return;

          setDataTruncationWarning(
            listRes.truncated && !listRes.aborted
              ? formatPaginationWarning('thông báo khi lọc', listRes)
              : ''
          );

          let list = listRes.items;

          if (scopeFilter === 'GENERAL') {
            list = list.filter((item) => !item.targetRoom || !item.targetRoom.trim());
          } else if (scopeFilter === 'TARGETED') {
            list = list.filter((item) => item.targetRoom && item.targetRoom.trim());
          }

          if (debouncedSearch.trim()) {
            const q = debouncedSearch.trim().toLowerCase();
            list = list.filter(
              (item) =>
                item.title.toLowerCase().includes(q) ||
                item.content.toLowerCase().includes(q) ||
                (item.targetRoom && item.targetRoom.toLowerCase().includes(q))
            );
          }

          const totalFiltered = list.length;
          const totalPagesFiltered = Math.max(1, Math.ceil(totalFiltered / pagination.limit));
          const safePage = Math.min(Math.max(1, pageToLoad), totalPagesFiltered);
          const startIdx = (safePage - 1) * pagination.limit;

          setAnnouncements(list.slice(startIdx, startIdx + pagination.limit));
          setPagination({
            page: safePage,
            limit: pagination.limit,
            total: totalFiltered,
            totalPages: totalPagesFiltered,
          });
        }
      } catch (err: unknown) {
        if (seq === fetchSeqRef.current && isMountedRef.current) {
          setAnnouncements([]);
          setErrorMsg(parseErrorMessage(err, 'Lỗi kết nối máy chủ khi nạp thông báo tòa nhà.'));
        }
      } finally {
        if (seq === fetchSeqRef.current && isMountedRef.current) {
          setLoading(false);
        }
      }
    },
    [pagination.limit, scopeFilter, debouncedSearch]
  );

  useEffect(() => {
    fetchAnnouncements(1);
  }, [fetchAnnouncements]);

  useEffect(() => {
    fetchOverviewStats();
  }, [fetchOverviewStats]);

  // -------------------------------------------------------------------------
  // HÀNH ĐỘNG: SOẠN & PHÁT THÔNG BÁO MỚI (POST /api/notifications)
  // -------------------------------------------------------------------------
  const openCreateModal = () => {
    setCreateTitle('');
    setCreateContent('');
    setCreateScope('ALL');
    setCreateTargetRoom('');
    setCreateError('');
    setIsCreateModalOpen(true);
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createSubmitting) return;
    setCreateError('');

    const targetRoomVal = createScope === 'ROOM' ? createTargetRoom.trim() : null;

    if (createScope === 'ROOM' && !targetRoomVal) {
      setCreateError('Vui lòng chọn hoặc nhập số căn hộ nhận thông báo.');
      return;
    }

    // Kiểm định tiền kiểm dữ liệu
    const validation = validateAnnouncementPayload({
      title: createTitle,
      content: createContent,
      targetRoom: targetRoomVal,
    });

    if (!validation.isValid || !validation.data) {
      setCreateError(validation.error || 'Dữ liệu thông báo không hợp lệ.');
      return;
    }

    setCreateSubmitting(true);

    try {
      await axiosClient.post(API_ENDPOINTS.NOTIFICATIONS.CREATE, validation.data);

      if (!isMountedRef.current) return;
      setToast({
        type: 'success',
        message: targetRoomVal
          ? `Đã phát hành thành công thông báo tới căn hộ [${targetRoomVal}].`
          : 'Đã phát hành thành công thông báo chung tới toàn bộ cư dân tòa nhà!',
      });
      setIsCreateModalOpen(false);
      fetchAnnouncements(1);
      fetchOverviewStats();
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setCreateError(parseErrorMessage(err, 'Lỗi máy chủ khi phát thông báo.'));
    } finally {
      if (isMountedRef.current) {
        setCreateSubmitting(false);
      }
    }
  };

  return (
    <div className="announcements-page">

      {/* 1. HEADER */}
      <header className="ann-header-card">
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
              backgroundColor: '#cffafe',
              color: '#155e75',
              border: '1px solid #a5f3fc',
              marginBottom: '0.5rem',
            }}
          >
            📢 Thông báo tòa nhà
          </span>
          <h1 className="ann-title">Quản Lý & Phát Thông Báo Tòa Nhà</h1>
          <p className="ann-sub">
            Soạn và gửi thông báo chính thức của Ban Quản Lý tới toàn thể cư dân hoặc từng căn hộ
          </p>
        </div>
        <div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={openCreateModal}
            title="Soạn thảo thông báo mới"
          >
            ➕ Soạn thông báo mới
          </button>
        </div>
      </header>

      {/* 2. KPI METRICS CARDS */}
      <section className="ann-kpi-grid" aria-label="Thống kê thông báo">
        <button
          type="button"
          onClick={() => setScopeFilter('ALL')}
          className={`kpi-card ${scopeFilter === 'ALL' ? 'kpi-card-active' : ''}`}
        >
          <div className="kpi-label">
            <span>Tổng số thông báo</span>
            <span>📢</span>
          </div>
          <div className="kpi-value" style={{ color: '#0e7490' }}>{statsLoading ? '...' : stats.total}</div>
          <div className="kpi-subtext">Đã phát hành trên hệ thống</div>
        </button>

        <button
          type="button"
          onClick={() => setScopeFilter('GENERAL')}
          className={`kpi-card kpi-card-general ${scopeFilter === 'GENERAL' ? 'kpi-card-active' : ''}`}
        >
          <div className="kpi-label">
            <span>Thông báo toàn tòa nhà</span>
            <span style={{ color: '#0284c7' }}>🏢</span>
          </div>
          <div className="kpi-value" style={{ color: '#0369a1' }}>
            {statsLoading ? '...' : stats.allBuilding}
          </div>
          <div className="kpi-subtext">Gửi chung cho toàn cư dân</div>
        </button>

        <button
          type="button"
          onClick={() => setScopeFilter('TARGETED')}
          className={`kpi-card kpi-card-targeted ${scopeFilter === 'TARGETED' ? 'kpi-card-active' : ''}`}
        >
          <div className="kpi-label">
            <span>Thông báo riêng căn hộ</span>
            <span style={{ color: '#7c3aed' }}>🏠</span>
          </div>
          <div className="kpi-value" style={{ color: '#6b21a8' }}>
            {statsLoading ? '...' : stats.targetedRoom}
          </div>
          <div className="kpi-subtext">Gửi đích danh theo số phòng</div>
        </button>
      </section>

      {/* 3. FILTER & SEARCH */}
      <section className="ann-controls-card">
        <div className="filter-pills-row" role="tablist" aria-label="Bộ lọc phạm vi thông báo">
          <button
            type="button"
            className={`filter-pill-btn ${scopeFilter === 'ALL' ? 'filter-pill-btn-active' : ''}`}
            onClick={() => setScopeFilter('ALL')}
          >
            Tất cả ({stats.total})
          </button>
          <button
            type="button"
            className={`filter-pill-btn ${scopeFilter === 'GENERAL' ? 'filter-pill-btn-active' : ''}`}
            onClick={() => setScopeFilter('GENERAL')}
          >
            📢 Toàn tòa nhà ({stats.allBuilding})
          </button>
          <button
            type="button"
            className={`filter-pill-btn ${scopeFilter === 'TARGETED' ? 'filter-pill-btn-active' : ''}`}
            onClick={() => setScopeFilter('TARGETED')}
          >
            🏠 Riêng căn hộ ({stats.targetedRoom})
          </button>
        </div>

        <div className="search-row">
          <input
            type="text"
            className="form-input"
            placeholder="🔍 Tìm kiếm theo tiêu đề, nội dung hoặc số phòng..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              fetchAnnouncements(pagination.page);
              fetchOverviewStats();
            }}
            title="Làm mới danh sách thông báo"
          >
            🔄 Tải lại dữ liệu
          </button>
        </div>
      </section>

      {/* 4. MAIN LIST */}
      <div className="announcements-list-container">
        {(statsTruncationWarning || dataTruncationWarning) && (
          <div
            role="status"
            aria-live="polite"
            style={{
              marginBottom: '1rem',
              padding: '0.75rem 1rem',
              borderRadius: '0.5rem',
              border: '1px solid #fcd34d',
              background: '#fffbeb',
              color: '#92400e',
              fontSize: '0.875rem',
              fontWeight: 500,
            }}
          >
            ⚠️ {[statsTruncationWarning, dataTruncationWarning].filter(Boolean).join(' ')}
          </div>
        )}
        {loading ? (
          <div className="state-empty-box">
            <div style={{ fontSize: '2rem' }}>⏳</div>
            <h2 className="state-empty-title">Đang tải danh sách thông báo tòa nhà...</h2>
            <p className="state-empty-desc">Vui lòng chờ trong giây lát.</p>
          </div>
        ) : errorMsg ? (
          <div className="state-empty-box" style={{ borderColor: '#fca5a5', background: '#fef2f2' }}>
            <div style={{ fontSize: '2rem' }}>⚠️</div>
            <h2 className="state-empty-title" style={{ color: '#991b1b' }}>
              Không thể tải dữ liệu thông báo
            </h2>
            <p className="state-empty-desc" style={{ color: '#b91c1c' }}>
              {errorMsg}
            </p>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ marginTop: '1rem', display: 'inline-flex' }}
              onClick={() => fetchAnnouncements(pagination.page)}
            >
              Thử lại
            </button>
          </div>
        ) : announcements.length === 0 ? (
          <div className="state-empty-box">
            <div style={{ fontSize: '2.5rem' }}>📭</div>
            <h2 className="state-empty-title">Không tìm thấy thông báo nào</h2>
            <p className="state-empty-desc">
              {scopeFilter !== 'ALL' || debouncedSearch
                ? 'Không có thông báo nào phù hợp với bộ lọc tìm kiếm hiện tại.'
                : 'Chưa có thông báo nào được phát hành. Bấm "Soạn thông báo mới" để gửi tin tức tới cư dân.'}
            </p>
          </div>
        ) : (
          <div className="ann-grid">
            {announcements.map((item) => (
              <article key={item.id} className="ann-card">
                {/* HEADER CARD */}
                <div className="ann-card-header">
                  <div>
                    {item.targetRoom && item.targetRoom.trim() ? (
                      <span className="scope-badge badge-room" title="Chỉ gửi cho căn hộ này">
                        🏠 Căn hộ: P.{item.targetRoom}
                      </span>
                    ) : (
                      <span className="scope-badge badge-general" title="Gửi cho toàn thể cư dân tòa nhà">
                        📢 Toàn Tòa Nhà
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.8125rem', color: '#64748b' }}>
                    {formatDateTime(item.createdAt)}
                  </div>
                </div>

                {/* BODY CARD */}
                <div className="ann-card-body">
                  <h3 className="ann-card-title">{item.title}</h3>
                  <p className="ann-card-content">{item.content}</p>
                </div>

                {/* FOOTER CARD */}
                <div className="ann-card-footer">
                  <div style={{ fontSize: '0.8125rem', color: '#475569' }}>
                    <span>Người đăng: </span>
                    <strong>{item.author?.fullName || item.author?.username || 'Ban Quản Lý'}</strong>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ minHeight: '38px', padding: '0.375rem 0.875rem', fontSize: '0.875rem' }}
                    onClick={() => setViewingItem(item)}
                  >
                    📄 Đọc toàn bộ nội dung
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}

        {/* 5. PAGINATION */}
        {announcements.length > 0 && pagination.totalPages > 1 && (
          <nav className="pagination-bar" aria-label="Phân trang thông báo">
            <div className="pagination-info">
              Trang <strong>{pagination.page}</strong> / <strong>{pagination.totalPages}</strong> (Tổng cộng {pagination.total} thông báo)
            </div>
            <div className="pagination-btns">
              <button
                type="button"
                className="pagination-btn"
                disabled={pagination.page <= 1 || loading}
                onClick={() => fetchAnnouncements(pagination.page - 1)}
              >
                ◀ Trang trước
              </button>
              <button
                type="button"
                className="pagination-btn"
                disabled={pagination.page >= pagination.totalPages || loading}
                onClick={() => fetchAnnouncements(pagination.page + 1)}
              >
                Trang sau ▶
              </button>
            </div>
          </nav>
        )}
      </div>

      <CreateAnnouncementModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSubmit={handleCreateAnnouncement}
        title={createTitle}
        onChangeTitle={setCreateTitle}
        scope={createScope}
        onChangeScope={setCreateScope}
        targetRoom={createTargetRoom}
        onChangeTargetRoom={setCreateTargetRoom}
        content={createContent}
        onChangeContent={setCreateContent}
        availableRooms={availableRooms}
        roomsTruncationWarning={roomsTruncationWarning}
        submitting={createSubmitting}
        error={createError}
      />

      <AnnouncementDetailModal
        item={viewingItem}
        formatDateTime={formatDateTime}
        onClose={() => setViewingItem(null)}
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

export default AnnouncementsPage;
