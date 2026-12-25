import React, { Suspense, useState, useEffect, useRef } from 'react';
import axiosClient from '../api/axiosClient';
import { API_ENDPOINTS } from '../api/endpoints';
import { getStoredUser, ApiEnvelope } from '../utils/auth';
import {
  Button,
  AlertBanner,
  FeatureHeader,
  LoadingSpinner,
  Modal,
} from '../components/common';
import {
  AdminSystemSummary,
  DashboardStats,
  RecentFeedback,
  RecentTicket,
} from './dashboard/types';
import { AdminDashboardView } from './dashboard/AdminDashboardView';
import { BqlDashboardDetailsSection } from './dashboard/BqlDashboardDetailsSection';

const TicketDispatchPage = React.lazy(() =>
  import('./TicketDispatchPage').then((m) => ({ default: m.TicketDispatchPage }))
);
const FeedbackManagementPage = React.lazy(() =>
  import('./FeedbackManagementPage').then((m) => ({ default: m.FeedbackManagementPage }))
);

export const DashboardPage: React.FC = () => {
  const user = getStoredUser();
  const isBql = user?.role === 'BQL';
  const isAdmin = user?.role === 'ADMIN';
  const isMountedRef = useRef<boolean>(true);
  const fetchSeqRef = useRef<number>(0);

  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [stats, setStats] = useState<DashboardStats>({
    ticketsPending: 0,
    ticketsAssigned: 0,
    ticketsInProgress: 0,
    ticketsNeedCompletion: 0,
    feedbackPending: 0,
  });

  const [urgentTickets, setUrgentTickets] = useState<RecentTicket[]>([]);
  const [urgentFeedback, setUrgentFeedback] = useState<RecentFeedback[]>([]);
  const [adminSummary, setAdminSummary] = useState<AdminSystemSummary | null>(null);
  const [activeModal, setActiveModal] = useState<'tickets' | 'feedback' | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadDashboardData = async () => {
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    setErrorMsg('');

    try {
      if (isAdmin) {
        const summaryRes = (await axiosClient.get(
          API_ENDPOINTS.AUTH.ADMIN_USERS_SUMMARY
        )) as unknown as ApiEnvelope<AdminSystemSummary>;
        if (seq !== fetchSeqRef.current || !isMountedRef.current) return;
        if (summaryRes?.success && summaryRes.data) {
          setAdminSummary(summaryRes.data);
        } else {
          setErrorMsg('Không thể tải thống kê hệ thống tài khoản.');
        }
        return;
      }

      const [
        urgentTicketsRes,
        ticketsAssignedRes,
        ticketsInProgressRes,
        urgentFeedbackRes,
      ] = await Promise.allSettled([
        axiosClient.get(`${API_ENDPOINTS.TICKETS.LIST}?status=PENDING&page=1&limit=5`),
        axiosClient.get(`${API_ENDPOINTS.TICKETS.LIST}?status=ASSIGNED&page=1&limit=1`),
        axiosClient.get(`${API_ENDPOINTS.TICKETS.LIST}?status=IN_PROGRESS&page=1&limit=1`),
        axiosClient.get(`${API_ENDPOINTS.FEEDBACK.LIST}?isResolved=false&page=1&limit=5`),
      ]);

      if (seq !== fetchSeqRef.current || !isMountedRef.current) return;

      const getTotal = (res: PromiseSettledResult<unknown>): number => {
        if (res.status === 'fulfilled') {
          const env = res.value as ApiEnvelope<unknown>;
          return env?.pagination?.total ?? 0;
        }
        return 0;
      };

      const getData = <T,>(res: PromiseSettledResult<unknown>): T[] => {
        if (res.status === 'fulfilled') {
          const env = res.value as ApiEnvelope<T[]>;
          if (Array.isArray(env?.data)) return env.data;
        }
        return [];
      };

      const allSettledResults = [
        urgentTicketsRes,
        ticketsAssignedRes,
        ticketsInProgressRes,
        urgentFeedbackRes,
      ];
      const rejectedResults = allSettledResults.filter((r) => r.status === 'rejected');
      if (rejectedResults.length === allSettledResults.length) {
        setErrorMsg('Không thể tải dữ liệu bảng điều khiển từ máy chủ. Vui lòng thử lại.');
      } else if (rejectedResults.length > 0) {
        setErrorMsg(
          `Một phần dữ liệu thống kê không thể tải về (${rejectedResults.length}/${allSettledResults.length} truy vấn thất bại).`
        );
      }

      const ticketsPending = getTotal(urgentTicketsRes);
      const ticketsAssigned = getTotal(ticketsAssignedRes);
      const ticketsInProgress = getTotal(ticketsInProgressRes);

      setStats({
        ticketsPending,
        ticketsAssigned,
        ticketsInProgress,
        ticketsNeedCompletion: ticketsPending + ticketsAssigned + ticketsInProgress,
        feedbackPending: getTotal(urgentFeedbackRes),
      });

      setUrgentTickets(getData<RecentTicket>(urgentTicketsRes));
      setUrgentFeedback(getData<RecentFeedback>(urgentFeedbackRes));
    } catch (err: unknown) {
      if (seq === fetchSeqRef.current && isMountedRef.current) {
        const errObj = err as { message?: string };
        setErrorMsg(errObj?.message || 'Không thể nạp đầy đủ dữ liệu bảng điều khiển.');
      }
    } finally {
      if (seq === fetchSeqRef.current && isMountedRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    loadDashboardData();
  }, []);

  const handleCloseModal = () => {
    setActiveModal(null);
    loadDashboardData();
  };

  if (isAdmin) {
    return (
      <AdminDashboardView
        title="Bảng Điều Khiển Quản Trị Hệ Thống"
        loading={loading}
        errorMsg={errorMsg}
        onDismissError={() => setErrorMsg('')}
        onRefresh={loadDashboardData}
        adminSummary={adminSummary}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. Header Trang & Nút Làm Mới */}
      <FeatureHeader
        accent="indigo"
        eyebrow="Ban Quản Lý Tòa Nhà"
        icon=""
        title={isAdmin ? 'Bảng Điều Khiển Quản Trị Hệ Thống' : 'Bàn Làm Việc Ban Quản Lý'}
        description={
          isAdmin
            ? 'Tổng quan chỉ số vận hành toàn tòa nhà (chế độ theo dõi cho Quản trị viên). Quản trị nhân sự tại phân hệ Tài khoản.'
            : 'Tổng quan chỉ số vận hành, tình trạng tòa nhà và các nhiệm vụ cần giải quyết ngay.'
        }
      />

      {errorMsg && <AlertBanner type="error" message={errorMsg} onClose={() => setErrorMsg('')} />}

      {/* 2. Nhiệm Vụ Cần Xử Lý Ngay (mở cửa sổ Modal ngay trên Bàn làm việc tổng quan) */}
      <BqlDashboardDetailsSection
        isBql={isBql}
        loading={loading}
        ticketsPending={stats.ticketsPending}
        ticketsInProgress={stats.ticketsAssigned + stats.ticketsInProgress}
        ticketsNeedCompletion={stats.ticketsNeedCompletion}
        urgentTickets={urgentTickets}
        urgentFeedback={urgentFeedback}
        onOpenTicketsModal={() => setActiveModal('tickets')}
        onOpenFeedbackModal={() => setActiveModal('feedback')}
      />

      {/* Cửa sổ Điều phối sự cố */}
      <Modal
        isOpen={activeModal === 'tickets'}
        onClose={handleCloseModal}
        title="Bảng điều phối sự cố"
        description="Theo dõi, lọc và phân công kỹ thuật viên ngay trên Bàn làm việc tổng quan."
        maxWidth="6xl"
        footer={
          <Button variant="secondary" size="sm" onClick={handleCloseModal}>
            Đóng
          </Button>
        }
      >
        <Suspense fallback={<LoadingSpinner text="Đang tải bảng điều phối sự cố..." />}>
          <TicketDispatchPage />
        </Suspense>
      </Modal>

      {/* Cửa sổ Phản ánh & Đóng góp */}
      <Modal
        isOpen={activeModal === 'feedback'}
        onClose={handleCloseModal}
        title="Phản ánh & Đóng góp cư dân"
        description="Xem, phản hồi và cập nhật trạng thái góp ý của cư dân."
        maxWidth="6xl"
        footer={
          <Button variant="secondary" size="sm" onClick={handleCloseModal}>
            Đóng
          </Button>
        }
      >
        <Suspense fallback={<LoadingSpinner text="Đang tải hòm thư góp ý..." />}>
          <FeedbackManagementPage />
        </Suspense>
      </Modal>
    </div>
  );
};
