import React from 'react';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  FeatureHeader,
  LoadingSpinner,
  StatCard,
} from '../../components/common';
import { AdminSystemSummary } from './types';
import { getRoleDisplayName } from '../../constants/menu';

function getRoleBadgeVariant(role: string) {
  switch (role) {
    case 'ADMIN':
      return 'danger' as const;
    case 'BQL':
      return 'primary' as const;
    case 'TECHNICIAN':
      return 'success' as const;
    case 'RESIDENT':
      return 'sky' as const;
    default:
      return 'neutral' as const;
  }
}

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
      <FeatureHeader
        accent="rose"
        eyebrow="Quản trị hệ thống"
        icon="🛡️"
        title={title}
        description="Mô hình Quản trị hệ thống tách bạch: giám sát tài khoản toàn hệ thống và phân quyền nhân sự (không can thiệp hóa đơn/vận hành Ban quản lý)."
        actions={
          <Button
            variant="outline"
            size="md"
            onClick={onRefresh}
            isLoading={loading}
          >
            Làm mới số liệu
          </Button>
        }
      />

      {errorMsg && <AlertBanner type="error" message={errorMsg} onClose={onDismissError} />}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Tổng tài khoản hệ thống"
          value={adminSummary?.totalUsers ?? '-'}
          subtitle={`Đang hoạt động: ${adminSummary?.activeUsers ?? 0}`}
          colorScheme="rose"
          onClick={() => onNavigate('/admin/accounts')}
          badge={<Badge variant="danger" dot>Hệ thống</Badge>}
        />
        <StatCard
          title="Nhân sự vận hành"
          value={adminSummary ? staffTotal : '-'}
          subtitle={`BQL: ${adminSummary?.byRole.BQL ?? 0} · Thợ: ${adminSummary?.byRole.TECHNICIAN ?? 0}`}
          colorScheme="indigo"
          onClick={() => onNavigate('/admin/accounts')}
          badge={<Badge variant="primary">Quản trị: {adminSummary?.byRole.ADMIN ?? 0}</Badge>}
        />
        <StatCard
          title="Tài khoản bị khóa"
          value={adminSummary?.inactiveUsers ?? '-'}
          subtitle="Đã vô hiệu hóa trên hệ thống"
          colorScheme={(adminSummary?.inactiveUsers ?? 0) > 0 ? 'amber' : 'emerald'}
          onClick={() => onNavigate('/admin/accounts')}
          badge={
            (adminSummary?.inactiveUsers ?? 0) > 0 ? (
              <Badge variant="warning" dot>Đang khóa</Badge>
            ) : (
              <Badge variant="success">An toàn</Badge>
            )
          }
        />
        <StatCard
          title="Tài khoản cư dân"
          value={adminSummary?.byRole.RESIDENT ?? '-'}
          subtitle={`Chờ BQL duyệt: ${adminSummary?.pendingResidents ?? 0}`}
          colorScheme="sky"
          badge={<Badge variant="sky">Do BQL duyệt</Badge>}
        />
      </div>

      <Card className="border-t-4 border-t-rose-500">
        <CardHeader className="pb-3 bg-rose-50/40">
          <CardTitle className="text-sm uppercase tracking-wider text-rose-800 font-bold">
            Lối tắt điều hướng quản trị hệ thống
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/admin/accounts')}
              className="text-left p-4 rounded-xl border border-rose-200 border-l-4 border-l-rose-600 bg-rose-50/50 hover:bg-rose-50 transition flex items-center justify-between gap-3"
            >
              <div>
                <div className="text-sm font-bold text-rose-950">🛡️ Quản lý tài khoản nhân sự</div>
                <div className="text-xs text-rose-700 mt-0.5">Tạo BQL / Kỹ thuật, sửa thông tin, khóa & đặt lại mật khẩu</div>
              </div>
              <span className="text-rose-600 font-bold text-sm shrink-0">Mở →</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/account')}
              className="text-left p-4 rounded-xl border border-violet-200 border-l-4 border-l-violet-600 bg-violet-50/50 hover:bg-violet-50 transition flex items-center justify-between gap-3"
            >
              <div>
                <div className="text-sm font-bold text-violet-950">🔐 Tài khoản & Bảo mật cá nhân</div>
                <div className="text-xs text-violet-700 mt-0.5">Cập nhật liên hệ quản trị và đổi mật khẩu phiên hiện tại</div>
              </div>
              <span className="text-violet-600 font-bold text-sm shrink-0">Mở →</span>
            </button>
          </div>
        </CardContent>
      </Card>

      <Card className="border-t-4 border-t-indigo-500">
        <CardHeader className="flex flex-row items-center justify-between pb-3 bg-indigo-50/35">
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
                <div key={u.id} className="p-4 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      {u.fullName} <span className="font-mono text-xs text-slate-500">({u.username})</span>
                    </div>
                    <div className="text-xs text-slate-500">
                      Tạo lúc: {new Date(u.createdAt).toLocaleString('vi-VN')}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={getRoleBadgeVariant(u.role)}>{getRoleDisplayName(u.role)}</Badge>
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
