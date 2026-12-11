// =========================================================================
// TRANG KHÔNG GIAN LÀM VIỆC CỦA THỢ KỸ THUẬT (TECHNICIAN TASKS WORKSPACE)
// Phụ trách: Thành viên Oanh (Senior Full-Stack & UI/UX Integration Engineer)
// Định hướng thiết kế: Civic Clarity + Warm Modern (Dễ tiếp cận, thân thiện mọi lứa tuổi)
// Tuân thủ WCAG 2.2 AA, Touch target >= 44px, Nhãn tiếng Việt rõ ràng, Chống Race Condition
// =========================================================================

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import axiosClient from '../api/axiosClient';
import { API_ENDPOINTS } from '../api/endpoints';
import { getStoredUser, StoredUser, ApiEnvelope } from '../utils/auth';
import {
  validateTechnicianTransition,
  validateMaterialsInput,
} from '../utils/technicianTaskValidation';
import {
  ConfirmedMediaAsset,
  MediaResourceType,
  MediaWorkflowStageError,
  PendingMediaConfirm,
  UploadStage,
  executeDirectSignedUpload,
  formatMediaWorkflowError,
  validateMediaCandidateFile,
} from '../utils/mediaUpload';
import '../styles/technician-tasks.css';
import {
  ApiErrorShape,
  CATEGORY_OPTIONS,
  PaginationMeta,
  PreviewMediaState,
  StatusFilterType,
  TaskOverviewStats,
  TechnicianTicketItem,
  TicketStatusType,
} from './technician-tasks/types';
import { TechnicianTaskCard } from './technician-tasks/TechnicianTaskCard';
import {
  AcceptTaskModal,
  CompleteTaskModal,
  MaterialsModal,
  MediaPreviewModal,
  TicketDetailModal,
} from './technician-tasks/TechnicianTaskModals';

export * from './technician-tasks/types';

// -------------------------------------------------------------------------
// COMPONENT CHÍNH: TechnicianTasksPage
// -------------------------------------------------------------------------

export const TechnicianTasksPage: React.FC = () => {
  const isMountedRef = useRef<boolean>(true);
  const fetchSeqRef = useRef<number>(0);
  const statsSeqRef = useRef<number>(0);

  // Thông tin kỹ thuật viên đang đăng nhập
  const currentUser: StoredUser | null = useMemo(() => getStoredUser(), []);

  // Danh sách công việc và phân trang
  const [tickets, setTickets] = useState<TechnicianTicketItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [tableError, setTableError] = useState<string>('');

  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 8,
    total: 0,
    totalPages: 1,
  });

  // Bộ lọc tìm kiếm và trạng thái
  const [statusFilter, setStatusFilter] = useState<StatusFilterType>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');

  // Thống kê tổng quan KPI (Civic Clarity)
  const [stats, setStats] = useState<TaskOverviewStats>({
    total: 0,
    assigned: 0,
    inProgress: 0,
    completed: 0,
    closed: 0,
  });
  const [statsLoading, setStatsLoading] = useState<boolean>(false);

  // State các Modal tương tác
  const [acceptingTicket, setAcceptingTicket] = useState<TechnicianTicketItem | null>(null);
  const [acceptSubmitting, setAcceptSubmitting] = useState<boolean>(false);
  const [acceptError, setAcceptError] = useState<string>('');

  const [materialsTicket, setMaterialsTicket] = useState<TechnicianTicketItem | null>(null);
  const [materialsInput, setMaterialsInput] = useState<string>('');
  const [materialsSubmitting, setMaterialsSubmitting] = useState<boolean>(false);
  const [materialsError, setMaterialsError] = useState<string>('');

  const [completingTicket, setCompletingTicket] = useState<TechnicianTicketItem | null>(null);
  const [completingMaterials, setCompletingMaterials] = useState<string>('');
  const [completeSubmitting, setCompleteSubmitting] = useState<boolean>(false);
  const [completeError, setCompleteError] = useState<string>('');

  // State Direct Signed Upload Cloudinary cho Modal hoàn thành
  const [uploadStage, setUploadStage] = useState<UploadStage>('idle');
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [uploadError, setUploadError] = useState<string>('');
  const [selectedMediaFile, setSelectedMediaFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string>('');
  const [localPreviewType, setLocalPreviewType] = useState<MediaResourceType>('image');
  const [confirmedUploadAsset, setConfirmedUploadAsset] = useState<ConfirmedMediaAsset | null>(null);
  const [pendingUploadConfirm, setPendingUploadConfirm] = useState<PendingMediaConfirm | null>(null);
  const pendingConfirmRef = useRef<PendingMediaConfirm | null>(null);
  const uploadAbortControllerRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [viewingDetailTicket, setViewingDetailTicket] = useState<TechnicianTicketItem | null>(null);
  const [previewMedia, setPreviewMedia] = useState<PreviewMediaState | null>(null);

  // Thông báo toast phản hồi toàn cục
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Dọn dẹp mount ref và hủy upload dở dang nếu component unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      uploadAbortControllerRef.current?.abort();
      uploadAbortControllerRef.current = null;
    };
  }, []);

  // Thu hồi object URL tạm khi thay đổi hoặc unmount
  useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

  // Tự động tắt Toast sau 5 giây
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => {
      if (isMountedRef.current) setToast(null);
    }, 5000);
    return () => clearTimeout(timer);
  }, [toast]);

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

  // -------------------------------------------------------------------------
  // API: NẠP THỐNG KÊ TỔNG QUAN (KPI COUNTERS)
  // -------------------------------------------------------------------------
  const fetchOverviewStats = useCallback(async () => {
    const seq = ++statsSeqRef.current;
    setStatsLoading(true);

    try {
      // Gọi song song các trạng thái để có con số chính xác
      const [assignedRes, inProgressRes, completedRes, closedRes] = await Promise.all([
        axiosClient.get(`${API_ENDPOINTS.TICKETS.TECHNICIAN_TICKETS}?status=ASSIGNED&limit=1`) as Promise<ApiEnvelope<TechnicianTicketItem[]>>,
        axiosClient.get(`${API_ENDPOINTS.TICKETS.TECHNICIAN_TICKETS}?status=IN_PROGRESS&limit=1`) as Promise<ApiEnvelope<TechnicianTicketItem[]>>,
        axiosClient.get(`${API_ENDPOINTS.TICKETS.TECHNICIAN_TICKETS}?status=COMPLETED&limit=1`) as Promise<ApiEnvelope<TechnicianTicketItem[]>>,
        axiosClient.get(`${API_ENDPOINTS.TICKETS.TECHNICIAN_TICKETS}?status=CLOSED&limit=1`) as Promise<ApiEnvelope<TechnicianTicketItem[]>>,
      ]);

      if (seq === statsSeqRef.current && isMountedRef.current) {
        const assignedCount = assignedRes?.pagination?.total ?? 0;
        const inProgressCount = inProgressRes?.pagination?.total ?? 0;
        const completedCount = completedRes?.pagination?.total ?? 0;
        const closedCount = closedRes?.pagination?.total ?? 0;
        const totalCount = assignedCount + inProgressCount + completedCount + closedCount;

        setStats({
          total: totalCount,
          assigned: assignedCount,
          inProgress: inProgressCount,
          completed: completedCount,
          closed: closedCount,
        });
      }
    } catch {
      // Thống kê phụ, không chặn giao diện chính nếu có lỗi mạng cục bộ
    } finally {
      if (seq === statsSeqRef.current && isMountedRef.current) {
        setStatsLoading(false);
      }
    }
  }, []);

  // -------------------------------------------------------------------------
  // API: NẠP DANH SÁCH CÔNG VIỆC THEO BỘ LỌC VÀ PHÂN TRANG (CHỐNG RACE CONDITION)
  // -------------------------------------------------------------------------
  const fetchTickets = useCallback(
    async (pageToLoad: number = 1) => {
      const seq = ++fetchSeqRef.current;
      setLoading(true);
      setTableError('');

      try {
        const params = new URLSearchParams();
        params.append('page', String(pageToLoad));
        params.append('limit', String(pagination.limit));

        if (statusFilter !== 'ALL') {
          params.append('status', statusFilter);
        }
        if (categoryFilter.trim()) {
          params.append('category', categoryFilter.trim());
        }
        if (debouncedSearch.trim()) {
          params.append('search', debouncedSearch.trim());
        }

        const url = `${API_ENDPOINTS.TICKETS.TECHNICIAN_TICKETS}?${params.toString()}`;
        const res = (await axiosClient.get(url)) as unknown as ApiEnvelope<TechnicianTicketItem[]>;

        if (seq === fetchSeqRef.current && isMountedRef.current) {
          if (res && res.success && Array.isArray(res.data)) {
            setTickets(res.data);
            if (res.pagination) {
              setPagination({
                page: res.pagination.page,
                limit: res.pagination.limit,
                total: res.pagination.total,
                totalPages: Math.max(1, res.pagination.totalPages),
              });
            }
          } else {
            setTickets([]);
            setTableError(res?.message || 'Không thể tải danh sách công việc.');
          }
        }
      } catch (err: unknown) {
        if (seq === fetchSeqRef.current && isMountedRef.current) {
          setTickets([]);
          setTableError(parseErrorMessage(err, 'Lỗi kết nối máy chủ khi lấy danh sách nhiệm vụ.'));
        }
      } finally {
        if (seq === fetchSeqRef.current && isMountedRef.current) {
          setLoading(false);
        }
      }
    },
    [pagination.limit, statusFilter, categoryFilter, debouncedSearch]
  );

  // Kích hoạt nạp dữ liệu khi bộ lọc hoặc trang thay đổi
  useEffect(() => {
    fetchTickets(1);
    fetchOverviewStats();
  }, [fetchTickets, fetchOverviewStats]);

  // -------------------------------------------------------------------------
  // HÀNH ĐỘNG 1: THỢ NHẬN VIỆC (ASSIGNED -> IN_PROGRESS)
  // -------------------------------------------------------------------------
  const confirmAcceptTask = async () => {
    if (!acceptingTicket) return;

    // Kiểm tra tính hợp lệ trước khi gọi API (Client-side Preflight Guard)
    const check = validateTechnicianTransition(acceptingTicket.status, 'IN_PROGRESS');
    if (!check.allowed) {
      setAcceptError(check.reason || 'Bước chuyển trạng thái không hợp lệ.');
      return;
    }

    setAcceptSubmitting(true);
    setAcceptError('');

    try {
      const url = API_ENDPOINTS.TICKETS.UPDATE_STATUS(acceptingTicket.id);
      await axiosClient.put(url, { status: 'IN_PROGRESS' });

      if (!isMountedRef.current) return;
      setToast({
        type: 'success',
        message: `Đã nhận việc thành công! Sự cố #${acceptingTicket.id} chuyển sang trạng thái Đang sửa chữa.`,
      });
      setAcceptingTicket(null);
      fetchTickets(pagination.page);
      fetchOverviewStats();
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setAcceptError(parseErrorMessage(err, 'Không thể nhận việc. Vui lòng thử lại sau.'));
    } finally {
      if (isMountedRef.current) {
        setAcceptSubmitting(false);
      }
    }
  };

  // -------------------------------------------------------------------------
  // HÀNH ĐỘNG 2: THỢ KÊ KHAI VẬT TƯ THAY THẾ
  // -------------------------------------------------------------------------
  const openMaterialsModal = (ticket: TechnicianTicketItem) => {
    setMaterialsTicket(ticket);
    setMaterialsInput(ticket.materials || '');
    setMaterialsError('');
  };

  const confirmSaveMaterials = async () => {
    if (!materialsTicket) return;

    // Thẩm định danh mục vật tư
    const valResult = validateMaterialsInput(materialsInput);
    if (!valResult.isValid) {
      setMaterialsError(valResult.error || 'Danh mục vật tư không hợp lệ.');
      return;
    }

    setMaterialsSubmitting(true);
    setMaterialsError('');

    try {
      const url = API_ENDPOINTS.TICKETS.SUBMIT_MATERIALS(materialsTicket.id);
      await axiosClient.post(url, { materials: valResult.sanitized! });

      if (!isMountedRef.current) return;
      setToast({
        type: 'success',
        message: `Đã cập nhật danh mục vật tư thay thế cho phiếu #${materialsTicket.id}.`,
      });
      setMaterialsTicket(null);
      fetchTickets(pagination.page);
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setMaterialsError(parseErrorMessage(err, 'Lỗi khi lưu danh mục vật tư thay thế.'));
    } finally {
      if (isMountedRef.current) {
        setMaterialsSubmitting(false);
      }
    }
  };

  // -------------------------------------------------------------------------
  // HÀNH ĐỘNG 3: BÁO HOÀN THÀNH SỬA CHỮA (IN_PROGRESS -> COMPLETED + DIRECT SIGNED UPLOAD)
  // -------------------------------------------------------------------------
  const resetSignedUploadState = useCallback(() => {
    uploadAbortControllerRef.current?.abort();
    uploadAbortControllerRef.current = null;
    pendingConfirmRef.current = null;
    setUploadStage('idle');
    setUploadProgress(0);
    setUploadError('');
    setSelectedMediaFile(null);
    setLocalPreviewUrl('');
    setLocalPreviewType('image');
    setConfirmedUploadAsset(null);
    setPendingUploadConfirm(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  const closeCompleteModal = useCallback(() => {
    if (completeSubmitting) return;
    resetSignedUploadState();
    setCompletingTicket(null);
    setCompleteError('');
  }, [completeSubmitting, resetSignedUploadState]);

  const startSignedUploadForFile = useCallback(
    async (file: File, ticketId: number, existingPending: PendingMediaConfirm | null = null) => {
      uploadAbortControllerRef.current?.abort();
      const controller = new AbortController();
      uploadAbortControllerRef.current = controller;

      const reusablePending =
        existingPending && existingPending.ticketId === ticketId ? existingPending : null;
      pendingConfirmRef.current = reusablePending;
      setPendingUploadConfirm(reusablePending);
      setUploadError('');
      setCompleteError('');
      setConfirmedUploadAsset(null);
      setUploadProgress(reusablePending ? 100 : 0);

      try {
        const confirmed = await executeDirectSignedUpload(file, {
          purpose: 'materials',
          ticketId,
          signal: controller.signal,
          pendingConfirm: reusablePending,
          onPendingConfirm: (pending) => {
            if (!isMountedRef.current) return;
            pendingConfirmRef.current = pending;
            setPendingUploadConfirm(pending);
          },
          apiClient: axiosClient,
          endpoints: API_ENDPOINTS.MEDIA,
          onStageChange: (stage) => {
            if (isMountedRef.current && !controller.signal.aborted) {
              setUploadStage(stage);
            }
          },
          onProgress: (pct) => {
            if (isMountedRef.current && !controller.signal.aborted) {
              setUploadProgress(pct);
            }
          },
        });

        if (!isMountedRef.current || controller.signal.aborted) return;
        pendingConfirmRef.current = null;
        setPendingUploadConfirm(null);
        setConfirmedUploadAsset(confirmed);
        setUploadStage('confirmed');
        setUploadProgress(100);
      } catch (err: unknown) {
        if (!isMountedRef.current) return;
        const nextPending =
          err instanceof MediaWorkflowStageError && err.retryableConfirm && err.pendingConfirm
            ? err.pendingConfirm
            : null;
        pendingConfirmRef.current = nextPending;
        setPendingUploadConfirm(nextPending);
        if (controller.signal.aborted) {
          if (nextPending) {
            setUploadStage('error');
            setUploadError(
              formatMediaWorkflowError(
                err,
                'Đã dừng chờ xác nhận tệp trên trình duyệt (máy chủ không tự động hoàn tác). Bạn có thể thử xác nhận lại hoặc xóa tệp.'
              )
            );
          } else {
            setUploadStage('idle');
            setUploadProgress(0);
          }
          return;
        }
        setUploadStage('error');
        setUploadError(
          formatMediaWorkflowError(
            err,
            'Tải lên hoặc xác nhận tệp nghiệm thu thất bại. Vui lòng thử lại hoặc xóa tệp.'
          )
        );
      } finally {
        if (uploadAbortControllerRef.current === controller) {
          uploadAbortControllerRef.current = null;
        }
      }
    },
    []
  );

  const handleMediaFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (!file || !completingTicket) return;

    uploadAbortControllerRef.current?.abort();
    uploadAbortControllerRef.current = null;
    pendingConfirmRef.current = null;
    setPendingUploadConfirm(null);
    setConfirmedUploadAsset(null);
    setUploadProgress(0);
    setCompleteError('');

    const validation = validateMediaCandidateFile(file);
    if (!validation.isValid || !validation.resourceType) {
      setSelectedMediaFile(file);
      setLocalPreviewUrl('');
      setUploadStage('error');
      setUploadError(validation.error || 'Tệp được chọn không hợp lệ.');
      return;
    }

    const previewObjectUrl = URL.createObjectURL(file);
    setSelectedMediaFile(file);
    setLocalPreviewType(validation.resourceType);
    setLocalPreviewUrl(previewObjectUrl);
    void startSignedUploadForFile(file, completingTicket.id, null);
  };

  const handleCancelUpload = () => {
    resetSignedUploadState();
  };

  const handleRetryUpload = () => {
    if (!completingTicket || !selectedMediaFile) return;
    const validation = validateMediaCandidateFile(selectedMediaFile);
    if (!validation.isValid) {
      pendingConfirmRef.current = null;
      setPendingUploadConfirm(null);
      setUploadStage('error');
      setUploadError(validation.error || 'Tệp không hợp lệ.');
      return;
    }
    const existingPending =
      pendingConfirmRef.current?.ticketId === completingTicket.id ? pendingConfirmRef.current : null;
    void startSignedUploadForFile(selectedMediaFile, completingTicket.id, existingPending);
  };

  // Đóng các modal bằng phím Escape (dọn dẹp an toàn nếu đang upload)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (previewMedia) {
        setPreviewMedia(null);
      } else if (viewingDetailTicket) {
        setViewingDetailTicket(null);
      } else if (completingTicket && !completeSubmitting) {
        closeCompleteModal();
      } else if (materialsTicket && !materialsSubmitting) {
        setMaterialsTicket(null);
      } else if (acceptingTicket && !acceptSubmitting) {
        setAcceptingTicket(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    previewMedia,
    viewingDetailTicket,
    completingTicket,
    completeSubmitting,
    closeCompleteModal,
    materialsTicket,
    materialsSubmitting,
    acceptingTicket,
    acceptSubmitting,
  ]);

  const openCompleteModal = (ticket: TechnicianTicketItem) => {
    resetSignedUploadState();
    setCompletingTicket(ticket);
    setCompletingMaterials(ticket.materials || '');
    setCompleteError('');
  };

  const isUploadInProgress =
    uploadStage === 'signing' || uploadStage === 'uploading' || uploadStage === 'confirming';

  const confirmCompleteTask = async () => {
    if (!completingTicket || completeSubmitting) return;

    // Chặn tuyệt đối chuyển COMPLETED nếu upload/confirm đang chạy hoặc đang thất bại
    if (isUploadInProgress) {
      setCompleteError('Đang tải và xác nhận tệp lên máy chủ. Vui lòng đợi hoàn tất hoặc bấm Hủy tệp.');
      return;
    }

    if (uploadStage === 'error') {
      setCompleteError(
        'Tệp nghiệm thu tải lên hoặc xác nhận thất bại. Vui lòng bấm "Thử lại" hoặc "Xóa tệp đính kèm" trước khi hoàn thành.'
      );
      return;
    }

    // Thẩm định bước chuyển trạng thái sang COMPLETED
    const check = validateTechnicianTransition(completingTicket.status, 'COMPLETED');
    if (!check.allowed) {
      setCompleteError(check.reason || 'Bước chuyển trạng thái không hợp lệ.');
      return;
    }

    // Thẩm định vật tư nếu có nhập
    let sanitizedMaterials: string | undefined;
    if (completingMaterials.trim()) {
      const matResult = validateMaterialsInput(completingMaterials);
      if (!matResult.isValid) {
        setCompleteError(matResult.error || 'Danh mục vật tư không hợp lệ.');
        return;
      }
      sanitizedMaterials = matResult.sanitized;
    }

    setCompleteSubmitting(true);
    setCompleteError('');

    try {
      // 1. Cập nhật vật tư trước nếu thợ có nhập/chỉnh sửa
      if (sanitizedMaterials && sanitizedMaterials !== completingTicket.materials) {
        const matUrl = API_ENDPOINTS.TICKETS.SUBMIT_MATERIALS(completingTicket.id);
        await axiosClient.post(matUrl, { materials: sanitizedMaterials });
      }

      // 2. Chuyển trạng thái sang COMPLETED (chỉ gửi completedMediaUrl nếu đã confirm với Backend)
      const statusUrl = API_ENDPOINTS.TICKETS.UPDATE_STATUS(completingTicket.id);
      const payload: { status: TicketStatusType; completedMediaUrl?: string } = {
        status: 'COMPLETED',
      };
      if (confirmedUploadAsset?.secureUrl && uploadStage === 'confirmed') {
        payload.completedMediaUrl = confirmedUploadAsset.secureUrl;
      }

      await axiosClient.put(statusUrl, payload);

      if (!isMountedRef.current) return;
      setToast({
        type: 'success',
        message: `Đã báo hoàn thành công việc #${completingTicket.id}! Phiếu đang chờ cư dân nghiệm thu.`,
      });
      resetSignedUploadState();
      setCompletingTicket(null);
      fetchTickets(pagination.page);
      fetchOverviewStats();
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setCompleteError(parseErrorMessage(err, 'Không thể chuyển trạng thái hoàn thành. Vui lòng kiểm tra lại.'));
    } finally {
      if (isMountedRef.current) {
        setCompleteSubmitting(false);
      }
    }
  };

  return (
    <div className="tech-tasks-page">

      {/* 1. GREETING & HEADER BANNER */}
      <header className="tech-header-card">
        <div>
          <h1 className="tech-greeting-title">Không Gian Làm Việc Kỹ Thuật Viên</h1>
          <p className="tech-greeting-sub">
            Tiếp nhận sự cố kỹ thuật, cập nhật tiến độ sửa chữa tại hiện trường và kê khai vật tư thay thế
          </p>
        </div>
        <div className="tech-user-pill">
          <span>🛠️ Thợ phụ trách:</span>
          <strong>{currentUser?.fullName || currentUser?.username || 'Kỹ thuật viên'}</strong>
        </div>
      </header>

      {/* 2. OVERVIEW KPI CARDS (CIVIC CLARITY QUICK FILTER) */}
      <section className="tech-kpi-grid" aria-label="Thống kê công việc">
        <button
          type="button"
          onClick={() => setStatusFilter('ALL')}
          className={`kpi-card ${statusFilter === 'ALL' ? 'kpi-card-active' : ''}`}
        >
          <div className="kpi-label">
            <span>Tổng số việc được giao</span>
            <span>📋</span>
          </div>
          <div className="kpi-value">{statsLoading ? '...' : stats.total}</div>
          <div className="kpi-subtext">Tất cả sự cố liên kết</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('ASSIGNED')}
          className={`kpi-card ${statusFilter === 'ASSIGNED' ? 'kpi-card-active' : ''}`}
        >
          <div className="kpi-label">
            <span>Chờ nhận việc</span>
            <span style={{ color: '#d97706' }}>⏳</span>
          </div>
          <div className="kpi-value" style={{ color: '#b45309' }}>
            {statsLoading ? '...' : stats.assigned}
          </div>
          <div className="kpi-subtext">Cần xác nhận bắt đầu sửa</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('IN_PROGRESS')}
          className={`kpi-card ${statusFilter === 'IN_PROGRESS' ? 'kpi-card-active' : ''}`}
        >
          <div className="kpi-label">
            <span>Đang sửa chữa</span>
            <span style={{ color: '#2563eb' }}>🔧</span>
          </div>
          <div className="kpi-value" style={{ color: '#1d4ed8' }}>
            {statsLoading ? '...' : stats.inProgress}
          </div>
          <div className="kpi-subtext">Đang thi công tại căn hộ</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('COMPLETED')}
          className={`kpi-card ${statusFilter === 'COMPLETED' ? 'kpi-card-active' : ''}`}
        >
          <div className="kpi-label">
            <span>Chờ nghiệm thu</span>
            <span style={{ color: '#059669' }}>✅</span>
          </div>
          <div className="kpi-value" style={{ color: '#047857' }}>
            {statsLoading ? '...' : stats.completed}
          </div>
          <div className="kpi-subtext">Chờ cư dân đánh giá</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('CLOSED')}
          className={`kpi-card ${statusFilter === 'CLOSED' ? 'kpi-card-active' : ''}`}
        >
          <div className="kpi-label">
            <span>Đã hoàn tất đóng</span>
            <span style={{ color: '#64748b' }}>🔒</span>
          </div>
          <div className="kpi-value" style={{ color: '#475569' }}>
            {statsLoading ? '...' : stats.closed}
          </div>
          <div className="kpi-subtext">Đã nghiệm thu xong</div>
        </button>
      </section>

      {/* 3. FILTER CONTROLS & SEARCH */}
      <section className="tech-controls-card">
        {/* Hàng nút lọc nhanh theo trạng thái */}
        <div className="status-pills-row" role="tablist" aria-label="Lọc theo trạng thái sự cố">
          <button
            type="button"
            className={`status-pill-btn ${statusFilter === 'ALL' ? 'status-pill-btn-active' : ''}`}
            onClick={() => setStatusFilter('ALL')}
          >
            Tất cả ({stats.total})
          </button>
          <button
            type="button"
            className={`status-pill-btn ${statusFilter === 'ASSIGNED' ? 'status-pill-btn-active' : ''}`}
            onClick={() => setStatusFilter('ASSIGNED')}
          >
            <span className="badge-dot dot-assigned" /> Chờ nhận việc ({stats.assigned})
          </button>
          <button
            type="button"
            className={`status-pill-btn ${statusFilter === 'IN_PROGRESS' ? 'status-pill-btn-active' : ''}`}
            onClick={() => setStatusFilter('IN_PROGRESS')}
          >
            <span className="badge-dot dot-in-progress" /> Đang sửa chữa ({stats.inProgress})
          </button>
          <button
            type="button"
            className={`status-pill-btn ${statusFilter === 'COMPLETED' ? 'status-pill-btn-active' : ''}`}
            onClick={() => setStatusFilter('COMPLETED')}
          >
            <span className="badge-dot dot-completed" /> Chờ nghiệm thu ({stats.completed})
          </button>
          <button
            type="button"
            className={`status-pill-btn ${statusFilter === 'CLOSED' ? 'status-pill-btn-active' : ''}`}
            onClick={() => setStatusFilter('CLOSED')}
          >
            <span className="badge-dot dot-closed" /> Đã đóng ({stats.closed})
          </button>
        </div>

        {/* Hàng ô tìm kiếm & phân loại */}
        <div className="filter-inputs-row">
          <input
            type="text"
            className="form-input"
            placeholder="🔍 Tìm theo số phòng, tiêu đề hoặc nội dung sự cố..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />

          <select
            className="form-select"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Lọc theo phân loại sự cố"
          >
            {CATEGORY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="refresh-btn"
            onClick={() => {
              fetchTickets(pagination.page);
              fetchOverviewStats();
            }}
            title="Làm mới danh sách công việc"
          >
            🔄 Tải lại dữ liệu
          </button>
        </div>
      </section>

      {/* 4. MAIN TASK CARDS LIST */}
      <div className="technician-tasks-list-container">
        {loading ? (
          <div className="state-empty-box">
            <div style={{ fontSize: '2rem' }}>⏳</div>
            <h2 className="state-empty-title">Đang tải danh sách công việc kỹ thuật...</h2>
            <p className="state-empty-desc">Vui lòng chờ trong giây lát.</p>
          </div>
        ) : tableError ? (
          <div className="state-empty-box" style={{ borderColor: '#fca5a5', background: '#fef2f2' }}>
            <div style={{ fontSize: '2rem' }}>⚠️</div>
            <h2 className="state-empty-title" style={{ color: '#991b1b' }}>
              Không thể tải dữ liệu
            </h2>
            <p className="state-empty-desc" style={{ color: '#b91c1c' }}>
              {tableError}
            </p>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ marginTop: '1rem', display: 'inline-flex', maxWidth: '200px' }}
              onClick={() => fetchTickets(pagination.page)}
            >
              Thử lại
            </button>
          </div>
        ) : tickets.length === 0 ? (
          <div className="state-empty-box">
            <div style={{ fontSize: '2.5rem' }}>🎉</div>
            <h2 className="state-empty-title">Không có sự cố nào cần xử lý</h2>
            <p className="state-empty-desc">
              {statusFilter !== 'ALL' || categoryFilter || debouncedSearch
                ? 'Không tìm thấy công việc nào phù hợp với bộ lọc hiện tại. Hãy thử thay đổi bộ lọc.'
                : 'Hiện tại bạn không có nhiệm vụ kỹ thuật nào đang chờ xử lý.'}
            </p>
          </div>
        ) : (
          <div className="tasks-grid">
            {tickets.map((ticket) => (
              <TechnicianTaskCard
                key={ticket.id}
                ticket={ticket}
                onAccept={(t) => {
                  setAcceptingTicket(t);
                  setAcceptError('');
                }}
                onOpenMaterials={openMaterialsModal}
                onOpenComplete={openCompleteModal}
                onViewDetail={(t) => setViewingDetailTicket(t)}
                onPreviewMedia={(media) => setPreviewMedia(media)}
              />
            ))}
          </div>
        )}

        {/* 5. PHÂN TRANG */}
        {tickets.length > 0 && pagination.totalPages > 1 && (
          <nav className="pagination-bar" aria-label="Phân trang công việc">
            <div className="pagination-info">
              Hiển thị trang <strong>{pagination.page}</strong> / <strong>{pagination.totalPages}</strong> (Tổng cộng {pagination.total} công việc)
            </div>
            <div className="pagination-btns">
              <button
                type="button"
                className="pagination-btn"
                disabled={pagination.page <= 1 || loading}
                onClick={() => fetchTickets(pagination.page - 1)}
              >
                ◀ Trang trước
              </button>
              <button
                type="button"
                className="pagination-btn"
                disabled={pagination.page >= pagination.totalPages || loading}
                onClick={() => fetchTickets(pagination.page + 1)}
              >
                Trang sau ▶
              </button>
            </div>
          </nav>
        )}
      </div>

      <AcceptTaskModal
        ticket={acceptingTicket}
        submitting={acceptSubmitting}
        error={acceptError}
        onClose={() => setAcceptingTicket(null)}
        onConfirm={confirmAcceptTask}
      />

      <MaterialsModal
        ticket={materialsTicket}
        materialsInput={materialsInput}
        onChangeInput={setMaterialsInput}
        submitting={materialsSubmitting}
        error={materialsError}
        onClose={() => setMaterialsTicket(null)}
        onConfirm={confirmSaveMaterials}
      />

      <CompleteTaskModal
        ticket={completingTicket}
        materials={completingMaterials}
        onChangeMaterials={setCompletingMaterials}
        fileInputRef={fileInputRef}
        selectedMediaFile={selectedMediaFile}
        localPreviewUrl={localPreviewUrl}
        localPreviewType={localPreviewType}
        uploadStage={uploadStage}
        uploadProgress={uploadProgress}
        uploadError={uploadError}
        confirmedUploadAsset={confirmedUploadAsset}
        pendingUploadConfirm={pendingUploadConfirm}
        isUploadInProgress={isUploadInProgress}
        submitting={completeSubmitting}
        completeError={completeError}
        onFileChange={handleMediaFileChange}
        onCancelUpload={handleCancelUpload}
        onRetryUpload={handleRetryUpload}
        onClose={closeCompleteModal}
        onConfirm={confirmCompleteTask}
      />

      <TicketDetailModal
        ticket={viewingDetailTicket}
        onClose={() => setViewingDetailTicket(null)}
      />

      <MediaPreviewModal
        previewMedia={previewMedia}
        onClose={() => setPreviewMedia(null)}
      />

      {/* ========================================================================= */}
      {/* TOAST BANNER THÔNG BÁO PHẢN HỒI                                           */}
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

export default TechnicianTasksPage;
