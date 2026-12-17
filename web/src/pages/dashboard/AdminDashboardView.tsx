import React from 'react';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  LoadingSpinner,
  StatCard,
} from '../../components/common';
import { AdminSystemSummary } from './types';

interface AdminDashboardViewProps {
  title: string;
  loading: boolean;
  errorMsg: string;
  onDismissError: () => void;
  onRefresh: () => void;
  adminSummary: AdminSystemSummary | null;
  onNavigate: (path: string) => void;
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  title,
  loading,
  errorMsg,
  onDismissError,
  onRefresh,
  adminSummary,
  onNavigate,
}) => {
  const staffTotal =
    (adminSummary?.byRole.ADMIN ?? 0) +
    (adminSummary?.byRole.BQL ?? 0) +
    (adminSummary?.byRole.TECHNICIAN ?? 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight">
            {title}
          </h2>
          <p className="text-xs md:text-sm text-slate-500 font-medium mt-0.5">
            Mô hình IT Admin tách bạch: giám sát tài khoản toàn hệ thống và phân quyền nhân sự (không can thiệp hóa đơn/vận hành BQL).
          </p>
        </div>
        <Button
          variant="outline"
          size="md"
          onClick={onRefresh}
          isLoading={loading}
        >
          Làm mới số liệu
        </Button>
      </div>

      {errorMsg && <AlertBanner type="error" message={errorMsg} onClose={onDismissError} />}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Tổng tài khoản hệ thống"
          value={adminSummary?.totalUsers ?? '-'}
          subtitle={`Đang hoạt động: ${adminSummary?.activeUsers ?? 0}`}
          colorScheme="indigo"
          onClick={() => onNavigate('/admin/accounts')}
          badge={<Badge variant="primary" dot>Hệ thống</Badge>}
        />
        <StatCard
          title="Nhân sự vận hành"
          value={adminSummary ? staffTotal : '-'}
          subtitle={`BQL: ${adminSummary?.byRole.BQL ?? 0} · Thợ: ${adminSummary?.byRole.TECHNICIAN ?? 0}`}
          colorScheme="emerald"
          onClick={() => onNavigate('/admin/accounts')}
          badge={<Badge variant="success">ADMIN: {adminSummary?.byRole.ADMIN ?? 0}</Badge>}
        />
        <StatCard
          title="Tài khoản bị khóa"
          value={adminSummary?.inactiveUsers ?? '-'}
          subtitle="Đã vô hiệu hóa (isActive=false)"
          colorScheme={(adminSummary?.inactiveUsers ?? 0) > 0 ? 'rose' : 'slate'}
          onClick={() => onNavigate('/admin/accounts')}
          badge={
            (adminSummary?.inactiveUsers ?? 0) > 0 ? (
              <Badge variant="danger" dot>Đang khóa</Badge>
            ) : (
              <Badge variant="success">An toàn</Badge>
            )
          }
        />
        <StatCard
          title="Tài khoản cư dân"
          value={adminSummary?.byRole.RESIDENT ?? '-'}
          subtitle={`Chờ BQL duyệt: ${adminSummary?.pendingResidents ?? 0}`}
          colorScheme={(adminSummary?.pendingResidents ?? 0) > 0 ? 'amber' : 'slate'}
          badge={<Badge variant="info">Do BQL duyệt</Badge>}
        />
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm uppercase tracking-wider text-slate-500 font-bold">
            Lối tắt điều hướng quản trị hệ thống
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600 m-0">
              Quản trị viên (IT Admin) quản lý tài khoản nhân sự, khóa/mở khóa, đặt lại mật khẩu và cập nhật bảo mật cá nhân.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" size="md" onClick={() => onNavigate('/admin/accounts')}>
                👤 Quản lý tài khoản nhân sự
              </Button>
              <Button variant="secondary" size="md" onClick={() => onNavigate('/account')}>
                🔐 Tài khoản & Bảo mật cá nhân
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle>Tài khoản tạo gần đây</CardTitle>
            <p className="text-xs text-slate-500">5 tài khoản mới nhất trên toàn hệ thống</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => onNavigate('/admin/accounts')}>
            Xem quản lý nhân sự
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <LoadingSpinner text="Đang tải thống kê tài khoản..." />
          ) : !adminSummary || adminSummary.recentUsers.length === 0 ? (
            <div className="p-6 text-center text-slate-500 text-sm">Chưa có tài khoản nào.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {adminSummary.recentUsers.map((u) => (
                <div key={u.id} className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      {u.fullName} <span className="font-mono text-xs text-slate-500">({u.username})</span>
                    </div>
                    <div className="text-xs text-slate-500">
                      Tạo lúc: {new Date(u.createdAt).toLocaleString('vi-VN')}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="primary">{u.role}</Badge>
                    <Badge variant={u.isActive ? 'success' : 'danger'}>
                      {u.isActive ? 'Hoạt động' : 'Đã khóa'}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
