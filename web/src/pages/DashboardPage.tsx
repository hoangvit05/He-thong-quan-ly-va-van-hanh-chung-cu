import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import axiosClient from '../api/axiosClient';
import { API_ENDPOINTS } from '../api/endpoints';
import { getStoredUser, ApiEnvelope } from '../utils/auth';
import { StatCard, Button, Badge, AlertBanner } from '../components/common';
import {
  AdminSystemSummary,
  DashboardStats,
  RecentAnnouncement,
  RecentFeedback,
  RecentTicket,
} from './dashboard/types';
import { AdminDashboardView } from './dashboard/AdminDashboardView';
import { BqlDashboardDetailsSection } from './dashboard/BqlDashboardDetailsSection';

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const user = getStoredUser();
  const isBql = user?.role === 'BQL';
  const isAdmin = user?.role === 'ADMIN';
  const isMountedRef = useRef<boolean>(true);
  const fetchSeqRef = useRef<number>(0);

  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [stats, setStats] = useState<DashboardStats>({
    roomsTotal: 0,
    roomsOccupied: 0,
    roomsVacant: 0,
    roomsMaintenance: 0,
    residentsApproved: 0,
    residentsPending: 0,
    ticketsTotal: 0,
    ticketsPending: 0,
    ticketsInProgress: 0,
    invoicesTotal: 0,
    invoicesUnpaid: 0,
    feedbackPending: 0,
  });

  const [urgentTickets, setUrgentTickets] = useState<RecentTicket[]>([]);
  const [urgentFeedback, setUrgentFeedback] = useState<RecentFeedback[]>([]);
  const [recentNotices, setRecentNotices] = useState<RecentAnnouncement[]>([]);
  const [adminSummary, setAdminSummary] = useState<AdminSystemSummary | null>(null);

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
        roomsTotalRes,
        roomsOccupiedRes,
        roomsVacantRes,
        roomsMaintenanceRes,
        residentsApprovedRes,
        residentsPendingRes,
        ticketsTotalRes,
        ticketsInProgressRes,
        invoicesTotalRes,
        invoicesUnpaidOnlyRes,
        invoicesPartialRes,
        urgentTicketsRes,
        urgentFeedbackRes,
        recentNoticesRes,
      ] = await Promise.allSettled([
        axiosClient.get(`${API_ENDPOINTS.ROOMS.LIST}?page=1&limit=1`),
        axiosClient.get(`${API_ENDPOINTS.ROOMS.LIST}?status=OCCUPIED&page=1&limit=1`),
        axiosClient.get(`${API_ENDPOINTS.ROOMS.LIST}?status=VACANT&page=1&limit=1`),
        axiosClient.get(`${API_ENDPOINTS.ROOMS.LIST}?status=MAINTENANCE&page=1&limit=1`),
        axiosClient.get(`${API_ENDPOINTS.AUTH.RESIDENTS}?isApproved=true&page=1&limit=1`),
        axiosClient.get(`${API_ENDPOINTS.AUTH.RESIDENTS}?isApproved=false&page=1&limit=1`),
        axiosClient.get(`${API_ENDPOINTS.TICKETS.LIST}?page=1&limit=1`),
        axiosClient.get(`${API_ENDPOINTS.TICKETS.LIST}?status=IN_PROGRESS&page=1&limit=1`),
        axiosClient.get(`${API_ENDPOINTS.INVOICES.LIST}?page=1&limit=1`),
        axiosClient.get(`${API_ENDPOINTS.INVOICES.LIST}?status=UNPAID&page=1&limit=1`),
        axiosClient.get(`${API_ENDPOINTS.INVOICES.LIST}?status=PARTIALLY_PAID&page=1&limit=1`),
        axiosClient.get(`${API_ENDPOINTS.TICKETS.LIST}?status=PENDING&page=1&limit=5`),
        axiosClient.get(`${API_ENDPOINTS.FEEDBACK.LIST}?isResolved=false&page=1&limit=5`),
        axiosClient.get(`${API_ENDPOINTS.NOTIFICATIONS.LIST}?page=1&limit=3`),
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
        roomsTotalRes,
        roomsOccupiedRes,
        roomsVacantRes,
        roomsMaintenanceRes,
        residentsApprovedRes,
        residentsPendingRes,
        ticketsTotalRes,
        ticketsInProgressRes,
        invoicesTotalRes,
        invoicesUnpaidOnlyRes,
        invoicesPartialRes,
        urgentTicketsRes,
        urgentFeedbackRes,
        recentNoticesRes,
      ];
      const rejectedResults = allSettledResults.filter((r) => r.status === 'rejected');
      if (rejectedResults.length === allSettledResults.length) {
        setErrorMsg('Không thể tải dữ liệu bảng điều khiển từ máy chủ. Vui lòng thử lại.');
      } else if (rejectedResults.length > 0) {
        setErrorMsg(
          `Một phần dữ liệu thống kê không thể tải về (${rejectedResults.length}/${allSettledResults.length} truy vấn thất bại).`
        );
      }

      const totalRooms = getTotal(roomsTotalRes);
      const occupiedRooms = getTotal(roomsOccupiedRes);

      setStats({
        roomsTotal: totalRooms,
        roomsOccupied: occupiedRooms,
        roomsVacant: getTotal(roomsVacantRes),
        roomsMaintenance: getTotal(roomsMaintenanceRes),
        residentsApproved: getTotal(residentsApprovedRes),
        residentsPending: getTotal(residentsPendingRes),
        ticketsTotal: getTotal(ticketsTotalRes),
        ticketsPending: getTotal(urgentTicketsRes),
        ticketsInProgress: getTotal(ticketsInProgressRes),
        invoicesTotal: getTotal(invoicesTotalRes),
        invoicesUnpaid: getTotal(invoicesUnpaidOnlyRes) + getTotal(invoicesPartialRes),
        feedbackPending: getTotal(urgentFeedbackRes),
      });

      setUrgentTickets(getData<RecentTicket>(urgentTicketsRes));
      setUrgentFeedback(getData<RecentFeedback>(urgentFeedbackRes));
      setRecentNotices(getData<RecentAnnouncement>(recentNoticesRes));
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

  const occupancyRate =
    stats.roomsTotal > 0 ? Math.round((stats.roomsOccupied / stats.roomsTotal) * 100) : 0;

  if (isAdmin) {
    return (
      <AdminDashboardView
        title="Bảng Điều Khiển Quản Trị Hệ Thống"
        loading={loading}
        errorMsg={errorMsg}
        onDismissError={() => setErrorMsg('')}
        onRefresh={loadDashboardData}
        adminSummary={adminSummary}
        onNavigate={navigate}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. Header Trang & Nút Làm Mới */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight">
            {isAdmin ? 'Bảng Điều Khiển Quản Trị Hệ Thống' : 'Bàn Làm Việc Ban Quản Lý'}
          </h2>
          <p className="text-xs md:text-sm text-slate-500 font-medium mt-0.5">
            {isAdmin
              ? 'Tổng quan chỉ số vận hành toàn tòa nhà (chế độ theo dõi cho Quản trị viên). Quản trị nhân sự tại phân hệ Tài khoản.'
              : 'Tổng quan chỉ số vận hành, tình trạng tòa nhà và các nhiệm vụ cần giải quyết ngay.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="md"
            onClick={loadDashboardData}
            isLoading={loading}
            icon={
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                />
              </svg>
            }
          >
            Làm mới số liệu
          </Button>
        </div>
      </div>

      {errorMsg && <AlertBanner type="error" message={errorMsg} onClose={() => setErrorMsg('')} />}

      {/* 2. Thẻ KPI Tổng Quan 4 Khối Trọng Tâm */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
          title="Tỷ lệ lấp đầy căn hộ"
          value={`${occupancyRate}%`}
          subtitle={`${stats.roomsOccupied} / ${stats.roomsTotal} căn đang ở`}
          colorScheme="indigo"
          onClick={isBql ? () => navigate('/residents') : undefined}
          badge={
            <Badge variant="primary" dot>
              {stats.roomsVacant} phòng trống
            </Badge>
          }
          icon={
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"
              />
            </svg>
          }
        />

        <StatCard
          title="Cư dân cần duyệt mới"
          value={stats.residentsPending}
          subtitle={`Đã duyệt: ${stats.residentsApproved} cư dân`}
          colorScheme={stats.residentsPending > 0 ? 'amber' : 'emerald'}
          onClick={isBql ? () => navigate('/residents') : undefined}
          badge={
            stats.residentsPending > 0 ? (
              <Badge variant="warning" dot>
                Cần duyệt
              </Badge>
            ) : (
              <Badge variant="success">Hoàn tất</Badge>
            )
          }
          icon={
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
              />
            </svg>
          }
        />

        <StatCard
          title="Sự cố chờ điều phối"
          value={stats.ticketsPending}
          subtitle={`Đang xử lý: ${stats.ticketsInProgress} phiếu`}
          colorScheme={stats.ticketsPending > 0 ? 'rose' : 'emerald'}
          onClick={isBql ? () => navigate('/tickets/dispatch') : undefined}
          badge={
            stats.ticketsPending > 0 ? (
              <Badge variant="danger" dot>
                Khẩn cấp
              </Badge>
            ) : (
              <Badge variant="success">Đã gán hết</Badge>
            )
          }
          icon={
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
              />
            </svg>
          }
        />

        <StatCard
          title="Hóa đơn chưa thanh toán"
          value={stats.invoicesUnpaid}
          subtitle={`Tổng số hóa đơn: ${stats.invoicesTotal}`}
          colorScheme={stats.invoicesUnpaid > 0 ? 'amber' : 'slate'}
          onClick={isBql ? () => navigate('/billing') : undefined}
          badge={
            stats.invoicesUnpaid > 0 ? (
              <Badge variant="warning">Chưa nộp</Badge>
            ) : (
              <Badge variant="success">Thu đủ</Badge>
            )
          }
          icon={
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2zM10 8.5a.5.5 0 11-1 0 .5.5 0 011 0zm5 5a.5.5 0 11-1 0 .5.5 0 011 0z"
              />
            </svg>
          }
        />
      </div>

      {/* 3-5. Lối Tắt, Nhiệm Vụ Cần Xử Lý & Bảng Tin Tòa Nhà */}
      <BqlDashboardDetailsSection
        isBql={isBql}
        loading={loading}
        stats={stats}
        urgentTickets={urgentTickets}
        urgentFeedback={urgentFeedback}
        recentNotices={recentNotices}
        onNavigate={navigate}
      />
    </div>
  );
};
