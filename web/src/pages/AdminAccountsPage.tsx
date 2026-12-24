import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import axiosClient from '../api/axiosClient';
import { API_ENDPOINTS } from '../api/endpoints';
import { getStoredUser, validateWebPassword } from '../utils/auth';
import { AppRole, getRoleDisplayName } from '../constants/menu';
import { type FeatureAccent } from '../constants/theme';
import {
  StaffAccount,
  PaginationMeta,
  executePaginatedRequestFlow,
  DEFAULT_MAX_RECOVERY_ATTEMPTS,
} from '../utils/adminPagination';
import { CreateStaffFormCard } from './admin-accounts/CreateStaffFormCard';
import { AdminAccountModals } from './admin-accounts/AdminAccountModals';
import { FeatureHeader } from '../components/common';

export type { StaffAccount };

export type AdminAccountCategory = 'ALL_STAFF' | 'BQL' | 'TECHNICIAN' | 'RESIDENT' | 'INACTIVE';

interface AdminAccountsPageProps {
  category?: AdminAccountCategory;
}

const CATEGORY_META: Record<
  AdminAccountCategory,
  {
    accent: FeatureAccent;
    eyebrow: string;
    icon: string;
    title: string;
    description: string;
    queryString: string;
    tableTopBorder: string;
    theadBg: string;
    emptyText: string;
  }
> = {
  ALL_STAFF: {
    accent: 'rose',
    eyebrow: 'Quản trị hệ thống',
    icon: '',
    title: 'Quản Lý Tài Khoản Ban Quản Lý & Thợ Kỹ Thuật',
    description: 'Cấp tài khoản nhân sự mới, chỉnh sửa thông tin, đặt lại mật khẩu và quản lý trạng thái kích hoạt.',
    queryString: '',
    tableTopBorder: 'border-t-rose-500',
    theadBg: 'bg-rose-50/70 text-rose-900 border-rose-100',
    emptyText: 'Chưa có tài khoản nhân sự nào.',
  },
  BQL: {
    accent: 'indigo',
    eyebrow: 'Ban Quản Lý',
    icon: '',
    title: 'Danh Sách Tài Khoản Ban Quản Lý',
    description: 'Quản lý toàn bộ tài khoản thuộc vai trò Ban Quản Lý tòa nhà.',
    queryString: 'role=BQL&',
    tableTopBorder: 'border-t-indigo-600',
    theadBg: 'bg-indigo-50/70 text-indigo-900 border-indigo-100',
    emptyText: 'Chưa có tài khoản Ban Quản Lý nào.',
  },
  TECHNICIAN: {
    accent: 'emerald',
    eyebrow: 'Ban Kĩ Thuật',
    icon: '',
    title: 'Danh Sách Tài Khoản Ban Kĩ Thuật',
    description: 'Quản lý toàn bộ tài khoản thuộc đội ngũ kỹ thuật viên.',
    queryString: 'role=TECHNICIAN&',
    tableTopBorder: 'border-t-emerald-600',
    theadBg: 'bg-emerald-50/70 text-emerald-900 border-emerald-100',
    emptyText: 'Chưa có tài khoản Ban Kĩ Thuật nào.',
  },
  RESIDENT: {
    accent: 'sky',
    eyebrow: 'Cư Dân',
    icon: '',
    title: 'Danh Sách Tài Khoản Cư Dân',
    description: 'Xem và quản lý trạng thái hoạt động, thông tin liên hệ của các tài khoản cư dân.',
    queryString: 'role=RESIDENT&',
    tableTopBorder: 'border-t-sky-600',
    theadBg: 'bg-sky-50/70 text-sky-900 border-sky-100',
    emptyText: 'Chưa có tài khoản cư dân nào.',
  },
  INACTIVE: {
    accent: 'rose',
    eyebrow: 'Tài Khoản Vô Hiệu Hóa',
    icon: '',
    title: 'Danh Sách Tài Khoản Vô Hiệu Hóa',
    description: 'Theo dõi và kích hoạt lại các tài khoản đang bị vô hiệu hóa trên toàn hệ thống.',
    queryString: 'isActive=false&',
    tableTopBorder: 'border-t-rose-600',
    theadBg: 'bg-rose-50/70 text-rose-900 border-rose-100',
    emptyText: 'Hiện không có tài khoản nào đang bị vô hiệu hóa.',
  },
};

const CATEGORY_TABS: Array<{
  key: Exclude<AdminAccountCategory, 'ALL_STAFF'>;
  label: string;
  path: string;
  activeClass: string;
}> = [
  { key: 'BQL', label: 'Ban Quản Lý', path: '/admin/accounts/bql', activeClass: 'bg-indigo-600 text-white border-indigo-600 shadow-sm' },
  { key: 'TECHNICIAN', label: 'Ban Kĩ Thuật', path: '/admin/accounts/technician', activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-sm' },
  { key: 'RESIDENT', label: 'Cư Dân', path: '/admin/accounts/resident', activeClass: 'bg-sky-600 text-white border-sky-600 shadow-sm' },
  { key: 'INACTIVE', label: 'Tài Khoản Vô Hiệu Hóa', path: '/admin/accounts/inactive', activeClass: 'bg-rose-600 text-white border-rose-600 shadow-sm' },
];

export const AdminAccountsPage: React.FC<AdminAccountsPageProps> = ({ category = 'ALL_STAFF' }) => {
  const navigate = useNavigate();
  const meta = CATEGORY_META[category];
  const isDedicatedCategory = category !== 'ALL_STAFF';
  const showRoomColumn = category === 'RESIDENT' || category === 'INACTIVE';

  const [accounts, setAccounts] = useState<StaffAccount[]>([]);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<'BQL' | 'TECHNICIAN'>('BQL');
  const [loading, setLoading] = useState(false);
  const [tableLoading, setTableLoading] = useState(false);
  const [paginationMeta, setPaginationMeta] = useState<PaginationMeta>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const fetchAccountsSeqRef = useRef<number>(0);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const [fetchError, setFetchError] = useState('');
  const [statusToggleId, setStatusToggleId] = useState<number | null>(null);
  const statusToggleLockRef = useRef<boolean>(false);
  const [createMsg, setCreateMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [editingAccount, setEditingAccount] = useState<StaffAccount | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState('');

  const [resetTargetAccount, setResetTargetAccount] = useState<StaffAccount | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [resetError, setResetError] = useState('');

  const currentUser = getStoredUser();
  const isAdmin = currentUser?.role === 'ADMIN';

  const fetchAccounts = useCallback(async (targetPage = 1) => {
    const seq = ++fetchAccountsSeqRef.current;
    setFetchError('');
    setTableLoading(true);
    try {
      const result = await executePaginatedRequestFlow(
        targetPage,
        (page) => axiosClient.get(`${API_ENDPOINTS.AUTH.ADMIN_USERS}?${meta.queryString}page=${page}&limit=10`),
        DEFAULT_MAX_RECOVERY_ATTEMPTS
      );

      if (seq !== fetchAccountsSeqRef.current || !isMountedRef.current) {
        return;
      }

      if (!result.success) {
        setAccounts([]);
        setFetchError(result.error || 'Lỗi khi tải danh sách tài khoản.');
        setPaginationMeta(result.pagination);
        return;
      }

      setAccounts(result.users);
      setPaginationMeta(result.pagination);
    } catch (e: unknown) {
      if (seq !== fetchAccountsSeqRef.current || !isMountedRef.current) {
        return;
      }
      const errObj = e as { message?: string };
      console.error('Không tải được danh sách tài khoản:', e);
      setFetchError(errObj?.message || 'Không thể tải danh sách tài khoản từ máy chủ.');
      setAccounts([]);
    } finally {
      if (seq === fetchAccountsSeqRef.current && isMountedRef.current) {
        setTableLoading(false);
      }
    }
  }, [meta.queryString]);

  useEffect(() => {
    setCreateMsg(null);
    fetchAccounts(1);
  }, [fetchAccounts]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setCreateMsg(null);

    if (!isAdmin) {
      setCreateMsg({
        type: 'error',
        text: 'Chỉ Quản trị viên mới có quyền tạo tài khoản nhân viên Ban quản lý và Kỹ thuật viên.',
      });
      return;
    }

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

    setLoading(true);
    try {
      await axiosClient.post(API_ENDPOINTS.AUTH.ADMIN_USERS, {
        username: trimmedUsername,
        password,
        fullName: trimmedFullName,
        role,
      });

      if (!isMountedRef.current) return;
      setCreateMsg({ type: 'success', text: `Tạo tài khoản ${getRoleDisplayName(role)} thành công!` });
      setUsername('');
      setPassword('');
      setFullName('');
      setRole('BQL');
      fetchAccounts(1);
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      const errObj = err as { message?: string };
      setCreateMsg({
        type: 'error',
        text: errObj?.message || 'Lỗi khi tạo tài khoản nhân viên.',
      });
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  };

  const handleToggleAccountStatus = async (account: StaffAccount) => {
    if (!isAdmin || statusToggleLockRef.current || account.id === currentUser?.id) return;
    const nextIsActive = account.isActive === false;
    statusToggleLockRef.current = true;
    setStatusToggleId(account.id);
    setCreateMsg(null);
    try {
      const res = (await axiosClient.patch(API_ENDPOINTS.AUTH.ADMIN_USER_STATUS(account.id), {
        isActive: nextIsActive,
      })) as unknown as { message?: string };
      if (!isMountedRef.current) return;
      if (category === 'INACTIVE' && nextIsActive) {
        fetchAccounts(paginationMeta.page);
      } else {
        setAccounts((prev) =>
          prev.map((item) => (item.id === account.id ? { ...item, isActive: nextIsActive } : item))
        );
      }
      setCreateMsg({
        type: 'success',
        text:
          res?.message ||
          (nextIsActive
            ? `Đã kích hoạt lại tài khoản ${account.username}.`
            : `Đã vô hiệu hóa tài khoản ${account.username}.`),
      });
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      const errObj = err as { message?: string };
      setCreateMsg({
        type: 'error',
        text: errObj?.message || 'Không thể cập nhật trạng thái hoạt động của tài khoản.',
      });
    } finally {
      statusToggleLockRef.current = false;
      if (isMountedRef.current) {
        setStatusToggleId(null);
      }
    }
  };

  const handleOpenEditModal = (account: StaffAccount) => {
    setEditingAccount(account);
    setEditFullName(account.fullName || '');
    setEditPhone(account.phone || '');
    setEditEmail(account.email || '');
    setEditError('');
  };

  const handleSaveEditAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount || editSubmitting) return;
    const cleanName = editFullName.trim();
    if (cleanName.length < 2 || cleanName.length > 100) {
      setEditError('Họ và tên phải có độ dài từ 2 đến 100 ký tự.');
      return;
    }

    setEditSubmitting(true);
    setEditError('');
    try {
      const res = (await axiosClient.put(API_ENDPOINTS.AUTH.ADMIN_USER_DETAIL(editingAccount.id), {
        fullName: cleanName,
        phone: editPhone.trim() || null,
        email: editEmail.trim() || null,
      })) as unknown as { data?: StaffAccount; message?: string };
      if (!isMountedRef.current) return;
      setAccounts((prev) =>
        prev.map((item) =>
          item.id === editingAccount.id
            ? {
                ...item,
                fullName: res?.data?.fullName ?? cleanName,
                phone: res?.data?.phone ?? (editPhone.trim() || null),
                email: res?.data?.email ?? (editEmail.trim() || null),
              }
            : item
        )
      );
      setCreateMsg({
        type: 'success',
        text: res?.message || `Đã cập nhật thông tin tài khoản ${editingAccount.username}.`,
      });
      setEditingAccount(null);
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setEditError((err as { message?: string })?.message || 'Không thể cập nhật thông tin tài khoản.');
    } finally {
      if (isMountedRef.current) {
        setEditSubmitting(false);
      }
    }
  };

  const handleOpenResetModal = (account: StaffAccount) => {
    setResetTargetAccount(account);
    setResetPasswordVal('');
    setResetError('');
  };

  const handleSubmitResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTargetAccount || resetSubmitting) return;
    const pwdErr = validateWebPassword(resetPasswordVal, 'Mật khẩu mới');
    if (pwdErr) {
      setResetError(pwdErr);
      return;
    }

    setResetSubmitting(true);
    setResetError('');
    try {
      const res = (await axiosClient.post(API_ENDPOINTS.AUTH.ADMIN_USER_RESET_PASSWORD(resetTargetAccount.id), {
        newPassword: resetPasswordVal,
      })) as unknown as { message?: string };
      if (!isMountedRef.current) return;
      setCreateMsg({
        type: 'success',
        text: res?.message || `Đã đặt lại mật khẩu cho tài khoản ${resetTargetAccount.username}.`,
      });
      setResetTargetAccount(null);
      setResetPasswordVal('');
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setResetError((err as { message?: string })?.message || 'Không thể đặt lại mật khẩu.');
    } finally {
      if (isMountedRef.current) {
        setResetSubmitting(false);
      }
    }
  };

  const renderRoleBadge = (accountRole: AppRole | string) => {
    switch (accountRole) {
      case 'ADMIN':
        return (
          <span className="px-2.5 py-1 text-xs rounded-full font-semibold bg-rose-100 text-rose-800 border border-rose-200">
            Quản trị viên
          </span>
        );
      case 'BQL':
        return (
          <span className="px-2.5 py-1 text-xs rounded-full font-semibold bg-indigo-100 text-indigo-800 border border-indigo-200">
            Ban quản lý
          </span>
        );
      case 'TECHNICIAN':
        return (
          <span className="px-2.5 py-1 text-xs rounded-full font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
            Kỹ thuật viên
          </span>
        );
      case 'RESIDENT':
        return (
          <span className="px-2.5 py-1 text-xs rounded-full font-semibold bg-sky-100 text-sky-800 border border-sky-200">
            Cư dân
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-1 text-xs rounded-full font-semibold bg-gray-100 text-gray-800">
            {accountRole}
          </span>
        );
    }
  };

  const colSpan = (isAdmin ? 5 : 4) + (showRoomColumn ? 1 : 0);

  return (
    <div className="space-y-6">
      <FeatureHeader
        accent={meta.accent}
        eyebrow={meta.eyebrow}
        icon={meta.icon}
        title={meta.title}
        description={meta.description}
        actions={
          <>
            {isDedicatedCategory && (
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                className="min-h-[44px] text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 px-4 py-2 rounded-lg transition shadow-sm"
              >
                Về tổng quan
              </button>
            )}
            <button
              type="button"
              disabled={tableLoading}
              onClick={() => fetchAccounts(1)}
              className="min-h-[44px] text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 px-4 py-2 rounded-lg transition disabled:opacity-50 shadow-sm"
            >
              Làm mới danh sách
            </button>
          </>
        }
      />

      {/* Thanh chuyển nhanh giữa 4 giao diện danh mục tài khoản */}
      <div className="flex flex-wrap gap-2">
        {CATEGORY_TABS.map((tab) => {
          const isActive = category === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => navigate(tab.path)}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold border transition ${
                isActive
                  ? tab.activeClass
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {createMsg && (
        <div
          role={createMsg.type === 'error' ? 'alert' : 'status'}
          className={`text-sm p-3 rounded-lg border ${
            createMsg.type === 'success'
              ? 'text-green-700 bg-green-50 border-green-200'
              : 'text-red-700 bg-red-50 border-red-200'
          }`}
        >
          {createMsg.text}
        </div>
      )}

      {fetchError && (
        <div role="alert" className="text-sm text-red-600 bg-red-50 p-3 rounded border border-red-200">
          {fetchError}
        </div>
      )}

      {/* Form tạo tài khoản chỉ hiển thị trên /admin/accounts (đã có trên Bàn làm việc tổng quan /dashboard) */}
      {!isDedicatedCategory && (
        isAdmin ? (
          <CreateStaffFormCard
            username={username}
            setUsername={setUsername}
            password={password}
            setPassword={setPassword}
            fullName={fullName}
            setFullName={setFullName}
            role={role}
            setRole={setRole}
            loading={loading}
            createMsg={null}
            onSubmit={handleCreate}
          />
        ) : (
          <div className="bg-amber-50 border border-amber-200 text-amber-800 text-sm p-4 rounded-lg">
            Tài khoản hiện tại không có quyền Quản trị viên. Chỉ Quản trị viên mới có thể tạo thêm tài khoản Ban quản lý hoặc Kỹ thuật viên.
          </div>
        )
      )}

      {/* Danh sách tài khoản */}
      <div className={`bg-white rounded-xl border border-slate-200 border-t-4 ${meta.tableTopBorder} shadow-sm overflow-x-auto`}>
        <table className="w-full text-left text-sm text-gray-600">
          <thead className={`text-xs uppercase font-bold border-b ${meta.theadBg}`}>
            <tr>
              <th className="p-3">Họ và tên</th>
              <th className="p-3">Tên đăng nhập</th>
              <th className="p-3">Vai trò</th>
              {showRoomColumn && <th className="p-3">Căn hộ</th>}
              <th className="p-3">Trạng thái</th>
              {isAdmin && <th className="p-3 text-right">Thao tác</th>}
            </tr>
          </thead>
          <tbody>
            {tableLoading ? (
              <tr>
                <td colSpan={colSpan} className="p-6 text-center text-slate-500">
                  Đang tải danh sách tài khoản...
                </td>
              </tr>
            ) : accounts.length > 0 ? (
              accounts.map((acc) => {
                const isAccountActive = acc.isActive !== false;
                const isSelf = acc.id === currentUser?.id;
                const isUpdating = statusToggleId === acc.id;
                const statusBadge = !isAccountActive ? (
                  <span className="text-xs font-semibold text-rose-700 bg-rose-100 px-2 py-0.5 rounded">
                    Đã vô hiệu hóa
                  </span>
                ) : acc.isApproved !== false ? (
                  <span className="text-xs font-semibold text-green-700 bg-green-100 px-2 py-0.5 rounded">
                    Hoạt động
                  </span>
                ) : (
                  <span className="text-xs font-semibold text-amber-700 bg-amber-100 px-2 py-0.5 rounded">
                    Chờ duyệt
                  </span>
                );
                return (
                  <tr key={acc.id} className="border-t hover:bg-gray-50">
                    <td className="p-3 font-medium text-gray-900">{acc.fullName}</td>
                    <td className="p-3 font-mono text-xs text-slate-700">{acc.username}</td>
                    <td className="p-3">{renderRoleBadge(acc.role)}</td>
                    {showRoomColumn && (
                      <td className="p-3 text-xs text-slate-700">
                        {acc.room?.roomNumber ? `Phòng ${acc.room.roomNumber}` : '—'}
                      </td>
                    )}
                    <td className="p-3">{statusBadge}</td>
                    {isAdmin && (
                      <td className="p-3 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(acc)}
                            className="px-2.5 py-1 text-xs font-semibold rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 transition"
                          >
                            Sửa
                          </button>
                          {!isSelf && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenResetModal(acc)}
                                className="px-2.5 py-1 text-xs font-semibold rounded border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition"
                              >
                                Đặt lại MK
                              </button>
                              <button
                                type="button"
                                disabled={statusToggleId !== null}
                                onClick={() => handleToggleAccountStatus(acc)}
                                className={`px-2.5 py-1 text-xs font-semibold rounded border transition disabled:opacity-50 ${
                                  isAccountActive
                                    ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                }`}
                              >
                                {isUpdating
                                  ? 'Đang lưu...'
                                  : isAccountActive
                                  ? 'Vô hiệu hóa'
                                  : 'Kích hoạt lại'}
                              </button>
                            </>
                          )}
                          {isSelf && <span className="text-xs text-gray-400 pl-1">Đang đăng nhập</span>}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={colSpan} className="p-6 text-center text-gray-400">
                  {meta.emptyText}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Phân trang danh sách tài khoản */}
      {paginationMeta.totalPages > 1 && (
        <div className="flex justify-between items-center mt-3 text-sm text-gray-600">
          <span>
            Trang {paginationMeta.page} / {paginationMeta.totalPages} (Tổng: {paginationMeta.total} tài khoản)
          </span>
          <div className="flex space-x-2">
            <button
              type="button"
              disabled={paginationMeta.page <= 1 || tableLoading}
              onClick={() => fetchAccounts(paginationMeta.page - 1)}
              className="px-3 py-1 border rounded bg-white hover:bg-gray-50 disabled:opacity-50"
            >
              Trang trước
            </button>
            <button
              type="button"
              disabled={paginationMeta.page >= paginationMeta.totalPages || tableLoading}
              onClick={() => fetchAccounts(paginationMeta.page + 1)}
              className="px-3 py-1 border rounded bg-white hover:bg-gray-50 disabled:opacity-50"
            >
              Trang sau
            </button>
          </div>
        </div>
      )}

      <AdminAccountModals
        editingAccount={editingAccount}
        editFullName={editFullName}
        setEditFullName={setEditFullName}
        editPhone={editPhone}
        setEditPhone={setEditPhone}
        editEmail={editEmail}
        setEditEmail={setEditEmail}
        editSubmitting={editSubmitting}
        editError={editError}
        onCloseEdit={() => setEditingAccount(null)}
        onSaveEdit={handleSaveEditAccount}
        resetTargetAccount={resetTargetAccount}
        resetPasswordVal={resetPasswordVal}
        setResetPasswordVal={setResetPasswordVal}
        resetSubmitting={resetSubmitting}
        resetError={resetError}
        onCloseReset={() => setResetTargetAccount(null)}
        onSubmitReset={handleSubmitResetPassword}
      />
    </div>
  );
};
