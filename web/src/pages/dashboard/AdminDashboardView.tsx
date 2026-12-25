import React, { useEffect, useRef, useState } from 'react';
import axiosClient from '../../api/axiosClient';
import { API_ENDPOINTS } from '../../api/endpoints';
import { validateWebPassword } from '../../utils/auth';
import {
  AlertBanner,
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  FeatureHeader,
  LoadingSpinner,
  StatCard,
} from '../../components/common';
import { CreateStaffFormCard } from '../admin-accounts/CreateStaffFormCard';
import {
  AdminAccountDirectorySection,
  type AdminDashboardCategory,
} from './AdminAccountDirectorySection';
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
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  title,
  loading,
  errorMsg,
  onDismissError,
  onRefresh,
  adminSummary,
}) => {
  const isMountedRef = useRef(true);
  const [selectedCategory, setSelectedCategory] = useState<AdminDashboardCategory>('BQL');
  const [listRefreshTrigger, setListRefreshTrigger] = useState(0);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<'BQL' | 'TECHNICIAN'>('BQL');
  const [creating, setCreating] = useState(false);
  const [createMsg, setCreateMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreateMsg(null);

    const trimmedUsername = username.trim();
    const trimmedFullName = fullName.trim();

    if (trimmedUsername.length < 3 || trimmedUsername.length > 50) {
      setCreateMsg({ type: 'error', text: 'Tên đăng nhập phải có độ dài từ 3 đến 50 ký tự.' });
      return;
    }
    if (!/^[a-zA-Z0-9_]+$/.test(trimmedUsername)) {
      setCreateMsg({
        type: 'error',
        text: 'Tên đăng nhập chỉ được chứa chữ cái không dấu, số và dấu gạch dưới (_).',
      });
      return;
    }
    const pwdError = validateWebPassword(password, 'Mật khẩu');
    if (pwdError) {
      setCreateMsg({ type: 'error', text: pwdError });
      return;
    }
    if (trimmedFullName.length < 2 || trimmedFullName.length > 100) {
      setCreateMsg({ type: 'error', text: 'Họ và tên phải có độ dài từ 2 đến 100 ký tự.' });
      return;
    }

    setCreating(true);
    try {
      await axiosClient.post(API_ENDPOINTS.AUTH.ADMIN_USERS, {
        username: trimmedUsername,
        password,
        fullName: trimmedFullName,
        role,
      });

      if (!isMountedRef.current) return;
      const createdRole = role;
      setCreateMsg({ type: 'success', text: `Tạo tài khoản ${getRoleDisplayName(createdRole)} thành công!` });
      setUsername('');
      setPassword('');
      setFullName('');
      setRole('BQL');
      setSelectedCategory(createdRole);
      setListRefreshTrigger((prev) => prev + 1);
      onRefresh();
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      const errObj = err as { message?: string };
      setCreateMsg({
        type: 'error',
        text: errObj?.message || 'Lỗi khi tạo tài khoản nhân viên.',
      });
    } finally {
      if (isMountedRef.current) {
        setCreating(false);
      }
    }
  };

  return (
    <div className="space-y-6">
      <FeatureHeader
        accent="rose"
        eyebrow="Quản trị hệ thống"
        icon=""
        title={title}
        description="Mô hình Quản trị hệ thống tách bạch: giám sát tài khoản toàn hệ thống và phân quyền nhân sự (không can thiệp hóa đơn/vận hành Ban quản lý)."
      />

      {errorMsg && <AlertBanner type="error" message={errorMsg} onClose={onDismissError} />}

      {/* 4 khung thống kê: nhấn vào để hiển thị danh sách tài khoản ngay bên dưới */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Ban Quản Lý"
          value={adminSummary?.byRole.BQL ?? '-'}
          colorScheme="indigo"
          selected={selectedCategory === 'BQL'}
          onClick={() => setSelectedCategory('BQL')}
        />
        <StatCard
          title="Ban Kỹ Thuật"
          value={adminSummary?.byRole.TECHNICIAN ?? '-'}
          colorScheme="emerald"
          selected={selectedCategory === 'TECHNICIAN'}
          onClick={() => setSelectedCategory('TECHNICIAN')}
        />
        <StatCard
          title="Cư Dân"
          value={adminSummary?.byRole.RESIDENT ?? '-'}
          colorScheme="sky"
          selected={selectedCategory === 'RESIDENT'}
          onClick={() => setSelectedCategory('RESIDENT')}
        />
        <StatCard
          title="Tài Khoản Vô Hiệu Hóa"
          value={adminSummary?.inactiveUsers ?? '-'}
          colorScheme="rose"
          selected={selectedCategory === 'INACTIVE'}
          onClick={() => setSelectedCategory('INACTIVE')}
        />
      </div>

      {/* Danh sách tài khoản + thanh tìm kiếm hiển thị trực tiếp ngay dưới 4 ô thống kê */}
      <AdminAccountDirectorySection
        category={selectedCategory}
        refreshTrigger={listRefreshTrigger}
        onSummaryRefresh={onRefresh}
      />

      {/* Form tạo tài khoản nhân viên mới trực tiếp trên Bàn làm việc tổng quan */}
      <CreateStaffFormCard
        username={username}
        setUsername={setUsername}
        password={password}
        setPassword={setPassword}
        fullName={fullName}
        setFullName={setFullName}
        role={role}
        setRole={setRole}
        loading={creating}
        createMsg={createMsg}
        onSubmit={handleCreateStaff}
      />

      <Card className="border-t-4 border-t-indigo-500">
        <CardHeader className="flex flex-row items-center justify-between pb-3 bg-indigo-50/35">
          <div>
            <CardTitle>Tài khoản tạo gần đây</CardTitle>
            <p className="text-xs text-slate-500">5 tài khoản mới nhất trên toàn hệ thống</p>
          </div>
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
