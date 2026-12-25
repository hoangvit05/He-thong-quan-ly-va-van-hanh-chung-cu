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
import { validateAnnouncementPayload } from '../utils/announcementsFeedbackValidation';
import '../styles/announcements.css';
import {
  ApiErrorShape,
  NotificationItem,
  PaginationMeta,
  RoomOption,
  ScopeFilterType,
  TECHNICIAN_NOTIFICATION_TARGET,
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

  // Danh mục phòng nạp cho dropdown tạo thông báo
  const [availableRooms, setAvailableRooms] = useState<RoomOption[]>([]);
  const [dataTruncationWarning, setDataTruncationWarning] = useState<string>('');
  const [roomsTruncationWarning, setRoomsTruncationWarning] = useState<string>('');

  // State Modal: Soạn thông báo mới
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [createTitle, setCreateTitle] = useState<string>('');
  const [createContent, setCreateContent] = useState<string>('');
  const [createScope, setCreateScope] = useState<'ALL' | 'ROOM' | 'TECHNICIAN'>('ALL');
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
          } else if (scopeFilter === 'TECHNICIAN') {
            list = list.filter(
              (item) => item.targetRoom?.trim() === TECHNICIAN_NOTIFICATION_TARGET
            );
          } else if (scopeFilter === 'TARGETED') {
            list = list.filter(
              (item) =>
                item.targetRoom &&
                item.targetRoom.trim() &&
                item.targetRoom.trim() !== TECHNICIAN_NOTIFICATION_TARGET
            );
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

    const targetRoomVal =
      createScope === 'TECHNICIAN'
        ? TECHNICIAN_NOTIFICATION_TARGET
        : createScope === 'ROOM'
          ? createTargetRoom.trim()
          : null;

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
        message:
          createScope === 'TECHNICIAN'
            ? 'Đã phát hành thành công thông báo riêng tới Ban Kỹ Thuật!'
            : targetRoomVal
              ? `Đã phát hành thành công thông báo tới căn hộ [${targetRoomVal}].`
              : 'Đã phát hành thành công thông báo chung tới toàn bộ cư dân tòa nhà!',
      });
      setIsCreateModalOpen(false);
      fetchAnnouncements(1);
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
            Thông báo tòa nhà
          </span>
          <h1 className="ann-title">Quản Lý & Phát Thông Báo Tòa Nhà</h1>
          <p className="ann-sub">
            Soạn và gửi thông báo của Ban Quản Lý tới toàn thể cư dân, từng căn hộ hoặc Ban Kỹ Thuật
          </p>
        </div>
        <div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={openCreateModal}
            title="Tạo thông báo mới"
          >
            Tạo thông báo mới
          </button>
        </div>
      </header>

      {/* 2. FILTER & SEARCH */}
      <section className="ann-controls-card">
        <div className="search-row">
          <input
            type="text"
            className="form-input"
            placeholder="Tìm kiếm theo tiêu đề, nội dung hoặc số phòng..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          <select
            aria-label="Lọc phạm vi thông báo"
            className="form-select"
            style={{ width: 'auto', minWidth: '180px' }}
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value as ScopeFilterType)}
          >
            <option value="ALL">Tất cả phạm vi</option>
            <option value="GENERAL">Toàn tòa nhà</option>
            <option value="TARGETED">Riêng căn hộ</option>
            <option value="TECHNICIAN">Riêng Ban Kỹ Thuật (BKT)</option>
          </select>
        </div>
      </section>

      {/* 3. MAIN LIST */}
      <div className="announcements-list-container">
        {dataTruncationWarning && (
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
            {dataTruncationWarning}
          </div>
        )}
        {loading ? (
          <div className="state-empty-box">
            <div style={{ fontSize: '2rem' }}></div>
            <h2 className="state-empty-title">Đang tải danh sách thông báo tòa nhà...</h2>
            <p className="state-empty-desc">Vui lòng chờ trong giây lát.</p>
          </div>
        ) : errorMsg ? (
          <div className="state-empty-box" style={{ borderColor: '#fca5a5', background: '#fef2f2' }}>
            <div style={{ fontSize: '2rem' }}></div>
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
            <div style={{ fontSize: '2.5rem' }}></div>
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
              <article
                key={item.id}
                className="ann-card"
                role="button"
                tabIndex={0}
                style={{ cursor: 'pointer' }}
                onClick={() => setViewingItem(item)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setViewingItem(item);
                  }
                }}
              >
                <div className="ann-card-header">
                  <div>
                    {item.targetRoom?.trim() === TECHNICIAN_NOTIFICATION_TARGET ? (
                      <span className="scope-badge badge-tech" title="Gửi riêng cho Ban Kỹ Thuật">
                        Ban Kỹ Thuật (BKT)
                      </span>
                    ) : item.targetRoom && item.targetRoom.trim() ? (
                      <span className="scope-badge badge-room" title="Chỉ gửi cho căn hộ này">
                        Căn hộ: P.{item.targetRoom}
                      </span>
                    ) : (
                      <span className="scope-badge badge-general" title="Gửi cho toàn thể cư dân tòa nhà">
                        Toàn Tòa Nhà
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.8125rem', color: '#64748b' }}>
                    {formatDateTime(item.createdAt)}
                  </div>
                </div>

                <div className="ann-card-body">
                  <h3 className="ann-card-title">{item.title}</h3>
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
                Trang trước
              </button>
              <button
                type="button"
                className="pagination-btn"
                disabled={pagination.page >= pagination.totalPages || loading}
                onClick={() => fetchAnnouncements(pagination.page + 1)}
              >
                Trang sau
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
          <span>{toast.type === 'success' ? '' : ''}</span>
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
