import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { AppLayout } from '../components/Layout/AppLayout';
import { LoginPage } from '../pages/LoginPage';
import { AdminAccountsPage } from '../pages/AdminAccountsPage';
import { UnauthorizedPage } from '../pages/UnauthorizedPage';
import { RequireAuth, RequireRole, RootRedirect } from './RouteGuard';

// Khai báo cố định React.lazy ngoài phạm vi component để tránh tái khởi tạo mỗi lần render.
const DashboardPage = React.lazy(() =>
  import('../pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const ResidentsPage = React.lazy(() =>
  import('../pages/ResidentsPage').then((m) => ({ default: m.ResidentsPage }))
);
const TicketDispatchPage = React.lazy(() =>
  import('../pages/TicketDispatchPage').then((m) => ({ default: m.TicketDispatchPage }))
);
const TechnicianTasksPage = React.lazy(() =>
  import('../pages/TechnicianTasksPage').then((m) => ({ default: m.TechnicianTasksPage }))
);
const BillingManagerPage = React.lazy(() =>
  import('../pages/BillingManagerPage').then((m) => ({ default: m.BillingManagerPage }))
);
const FeedbackManagementPage = React.lazy(() =>
  import('../pages/FeedbackManagementPage').then((m) => ({ default: m.FeedbackManagementPage }))
);
const AnnouncementsPage = React.lazy(() =>
  import('../pages/AnnouncementsPage').then((m) => ({ default: m.AnnouncementsPage }))
);
const TechnicianNotificationsPage = React.lazy(() =>
  import('../pages/TechnicianNotificationsPage').then((m) => ({ default: m.TechnicianNotificationsPage }))
);
const AccountSecurityPage = React.lazy(() =>
  import('../pages/AccountSecurityPage').then((m) => ({ default: m.AccountSecurityPage }))
);
const ResidentProfilePage = React.lazy(() =>
  import('../pages/resident-portal/ResidentProfilePage').then((m) => ({ default: m.ResidentProfilePage }))
);
const ResidentTicketsPage = React.lazy(() =>
  import('../pages/resident-portal/ResidentTicketsPage').then((m) => ({ default: m.ResidentTicketsPage }))
);
const ResidentInvoicesPage = React.lazy(() =>
  import('../pages/resident-portal/ResidentInvoicesPage').then((m) => ({ default: m.ResidentInvoicesPage }))
);
const ResidentFeedbackPage = React.lazy(() =>
  import('../pages/resident-portal/ResidentFeedbackPage').then((m) => ({ default: m.ResidentFeedbackPage }))
);
const ResidentNotificationsPage = React.lazy(() =>
  import('../pages/resident-portal/ResidentNotificationsPage').then((m) => ({ default: m.ResidentNotificationsPage }))
);

export const AppRoutes: React.FC = () => {
  return (
    <Routes>
      {/* 1. Tuyến đường công khai của Unified Web Portal */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/unauthorized" element={<UnauthorizedPage standalone />} />

      {/* 2. Tuyến đường yêu cầu đăng nhập (dùng chung AppLayout + thanh điều hướng 4 Actor) */}
      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          {/* Tự động điều hướng trang chủ theo vai trò đang chọn */}
          <Route path="/" element={<RootRedirect />} />

          {/* Chuyển hướng tương thích cho các đường dẫn cũ từ Ngày 1 */}
          <Route path="/ticket-dispatch" element={<Navigate to="/tickets/dispatch" replace />} />
          <Route path="/technician-tasks" element={<Navigate to="/technician/tasks" replace />} />

          {/* Tuyến đường Bàn làm việc tổng quan dành cho BQL và ADMIN */}
          <Route element={<RequireRole allowedRoles={['BQL', 'ADMIN']} />}>
            <Route path="/dashboard" element={<DashboardPage />} />
          </Route>

          {/* Tuyến đường chỉ dành cho Quản trị viên (ADMIN) */}
          <Route element={<RequireRole allowedRoles={['ADMIN']} />}>
            <Route path="/admin/accounts" element={<AdminAccountsPage category="ALL_STAFF" />} />
            <Route path="/admin/accounts/bql" element={<AdminAccountsPage category="BQL" />} />
            <Route path="/admin/accounts/technician" element={<AdminAccountsPage category="TECHNICIAN" />} />
            <Route path="/admin/accounts/resident" element={<AdminAccountsPage category="RESIDENT" />} />
            <Route path="/admin/accounts/inactive" element={<AdminAccountsPage category="INACTIVE" />} />
          </Route>

          {/* Tuyến đường dành cho Ban Quản Lý (BQL) */}
          <Route element={<RequireRole allowedRoles={['BQL']} />}>
            <Route path="/residents" element={<ResidentsPage />} />
            <Route path="/tickets/dispatch" element={<TicketDispatchPage />} />
            <Route path="/billing" element={<BillingManagerPage />} />
            <Route path="/feedback" element={<FeedbackManagementPage />} />
            <Route path="/announcements" element={<AnnouncementsPage />} />
          </Route>

          {/* Tuyến đường dành riêng cho Thợ kỹ thuật (TECHNICIAN) */}
          <Route element={<RequireRole allowedRoles={['TECHNICIAN']} />}>
            <Route path="/technician/tasks" element={<TechnicianTasksPage />} />
            <Route path="/technician/notifications" element={<TechnicianNotificationsPage />} />
          </Route>

          {/* Tuyến đường Tài khoản & Đổi mật khẩu dành cho nhân sự (ADMIN, BQL, TECHNICIAN) */}
          <Route element={<RequireRole allowedRoles={['ADMIN', 'BQL', 'TECHNICIAN']} />}>
            <Route path="/account" element={<AccountSecurityPage />} />
          </Route>

          {/* Tuyến đường dành riêng cho Cư dân (RESIDENT) */}
          <Route element={<RequireRole allowedRoles={['RESIDENT']} />}>
            <Route path="/resident/profile" element={<ResidentProfilePage />} />
            <Route path="/resident/tickets" element={<ResidentTicketsPage />} />
            <Route path="/resident/invoices" element={<ResidentInvoicesPage />} />
            <Route path="/resident/feedback" element={<ResidentFeedbackPage />} />
            <Route path="/resident/notifications" element={<ResidentNotificationsPage />} />
          </Route>
        </Route>
      </Route>

      {/* 3. Bắt mọi URL không tồn tại và điều hướng về trang chủ */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};
