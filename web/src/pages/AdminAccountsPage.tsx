import React, { useState, useEffect, useRef } from 'react';
import axiosClient from '../api/axiosClient';
import { API_ENDPOINTS } from '../api/endpoints';
import { getStoredUser, validateWebPassword } from '../utils/auth';
import { AppRole } from '../constants/menu';
import {
  StaffAccount,
  PaginationMeta,
  executePaginatedRequestFlow,
  DEFAULT_MAX_RECOVERY_ATTEMPTS,
} from '../utils/adminPagination';

export type { StaffAccount };

export const AdminAccountsPage: React.FC = () => {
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

  const currentUser = getStoredUser();
  const isAdmin = currentUser?.role === 'ADMIN';

  const fetchAccounts = async (targetPage = 1) => {
    const seq = ++fetchAccountsSeqRef.current;
    setFetchError('');
    setTableLoading(true);
    try {
      const result = await executePaginatedRequestFlow(
        targetPage,
        (page) => axiosClient.get(`${API_ENDPOINTS.AUTH.ADMIN_USERS}?page=${page}&limit=10`),
        DEFAULT_MAX_RECOVERY_ATTEMPTS
      );

      if (seq !== fetchAccountsSeqRef.current || !isMountedRef.current) {
        return; // Stale request or unmounted component
      }

      if (!result.success) {
        setAccounts([]);
        setFetchError(result.error || 'Lỗi khi tải danh sách tài khoản.');
        setPaginationMeta(result.pagination);
        return;
      }

      // Đảm bảo dữ liệu và pagination metadata luôn đồng nhất từ cùng 1 phản hồi hợp lệ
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
  };

  useEffect(() => {
    fetchAccounts(1);
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setCreateMsg(null);

    if (!isAdmin) {
      setCreateMsg({
        type: 'error',
        text: 'Chỉ Quản trị viên (ADMIN) mới có quyền tạo tài khoản nhân viên BQL và Thợ kỹ thuật.',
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
      // Backend POST /api/admin/users payload: { username, password, fullName, role }
      await axiosClient.post(API_ENDPOINTS.AUTH.ADMIN_USERS, {
        username: trimmedUsername,
        password,
        fullName: trimmedFullName,
        role,
      });

      if (!isMountedRef.current) return;
      setCreateMsg({ type: 'success', text: `Tạo tài khoản ${role} thành công!` });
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
      setAccounts((prev) =>
        prev.map((item) => (item.id === account.id ? { ...item, isActive: nextIsActive } : item))
      );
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

  const renderRoleBadge = (accountRole: AppRole | string) => {
    switch (accountRole) {
      case 'ADMIN':
        return (
          <span className="px-2.5 py-1 text-xs rounded-full font-semibold bg-purple-100 text-purple-800">
            Quản trị viên (ADMIN)
          </span>
        );
      case 'BQL':
        return (
          <span className="px-2.5 py-1 text-xs rounded-full font-semibold bg-indigo-100 text-indigo-800">
            Ban Quản Lý (BQL)
          </span>
        );
      case 'TECHNICIAN':
        return (
          <span className="px-2.5 py-1 text-xs rounded-full font-semibold bg-emerald-100 text-emerald-800">
            Thợ Kỹ Thuật (TECHNICIAN)
          </span>
        );
      case 'RESIDENT':
        return (
          <span className="px-2.5 py-1 text-xs rounded-full font-semibold bg-slate-100 text-slate-800">
            Cư Dân (RESIDENT)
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

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-xl font-bold text-gray-800">
          Quản Lý Tài Khoản Ban Quản Lý & Thợ Kỹ Thuật
        </h1>
        <button
          type="button"
          disabled={tableLoading}
          onClick={() => fetchAccounts(1)}
          className="min-h-[44px] text-xs bg-slate-200 hover:bg-slate-300 text-slate-700 px-3 py-1.5 rounded transition disabled:opacity-50"
        >
          Làm mới
        </button>
      </div>

      {fetchError && (
        <div role="alert" className="text-sm text-red-600 bg-red-50 p-3 rounded border border-red-200">
          {fetchError}
        </div>
      )}

      {/* Form tạo tài khoản: Chỉ hiển thị và cho phép ADMIN sử dụng */}
      {isAdmin ? (
        <form
          onSubmit={handleCreate}
          className="bg-white p-6 rounded-lg border shadow-sm grid grid-cols-1 md:grid-cols-2 gap-4"
        >
          <div className="md:col-span-2">
            <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wide">
              Tạo tài khoản nhân viên mới
            </h2>
            {createMsg && (
              <div
                role={createMsg.type === 'error' ? 'alert' : 'status'}
                className={`mt-2 text-sm p-3 rounded border ${
                  createMsg.type === 'success'
                    ? 'text-green-700 bg-green-50 border-green-200'
                    : 'text-red-700 bg-red-50 border-red-200'
                }`}
              >
                {createMsg.text}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="staff-fullname" className="block text-xs font-semibold uppercase text-gray-500 mb-1">
              Họ và tên
            </label>
            <input
              id="staff-fullname"
              type="text"
              required
              maxLength={100}
              className="w-full min-h-[44px] border rounded px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-indigo-500"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="VD: Nguyễn Văn A"
            />
          </div>

          <div>
            <label htmlFor="staff-username" className="block text-xs font-semibold uppercase text-gray-500 mb-1">
              Tên đăng nhập
            </label>
            <input
              id="staff-username"
              type="text"
              required
              maxLength={50}
              className="w-full min-h-[44px] border rounded px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-indigo-500"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Chữ cái, số và dấu gạch dưới"
            />
          </div>

          <div>
            <label htmlFor="staff-password" className="block text-xs font-semibold uppercase text-gray-500 mb-1">
              Mật khẩu (6-100 ký tự)
            </label>
            <input
              id="staff-password"
              type="password"
              required
              maxLength={100}
              className="w-full min-h-[44px] border rounded px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-indigo-500"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Nhập mật khẩu"
            />
          </div>

          <div>
            <label htmlFor="staff-role" className="block text-xs font-semibold uppercase text-gray-500 mb-1">
              Vai trò (Role)
            </label>
            <select
              id="staff-role"
              className="w-full min-h-[44px] border rounded px-3 py-2 text-sm bg-white outline-none focus:ring-1 focus:ring-indigo-500"
              value={role}
              onChange={(e) => setRole(e.target.value as 'BQL' | 'TECHNICIAN')}
            >
              <option value="BQL">Ban Quản Lý (BQL)</option>
              <option value="TECHNICIAN">Thợ Kỹ Thuật (TECHNICIAN)</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={loading}
              className="min-h-[44px] bg-indigo-600 text-white px-5 py-2 rounded text-sm font-semibold hover:bg-indigo-700 transition disabled:bg-indigo-400"
            >
              {loading ? 'Đang tạo...' : '+ Tạo tài khoản nhân viên'}
            </button>
          </div>
        </form>
      ) : (
        <div className="bg-amber-50 border border-amber-200 text-amber-800 text-sm p-4 rounded-lg">
          Tài khoản hiện tại không có quyền quản trị viên cao nhất (ADMIN). Chỉ ADMIN mới có thể tạo thêm tài khoản BQL hoặc Thợ kỹ thuật.
        </div>
      )}

      {/* Danh sách tài khoản nhân sự */}
      <div className="bg-white rounded-lg border shadow-sm overflow-x-auto">
        <table className="w-full text-left text-sm text-gray-600">
          <thead className="bg-gray-100 text-xs uppercase font-bold text-gray-700">
            <tr>
              <th className="p-3">Họ và tên</th>
              <th className="p-3">Username</th>
              <th className="p-3">Vai trò</th>
              <th className="p-3">Trạng thái</th>
              {isAdmin && <th className="p-3 text-right">Thao tác</th>}
            </tr>
          </thead>
          <tbody>
            {accounts.length > 0 ? (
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
                    <td className="p-3">{acc.username}</td>
                    <td className="p-3">{renderRoleBadge(acc.role)}</td>
                    <td className="p-3">{statusBadge}</td>
                    {isAdmin && (
                      <td className="p-3 text-right">
                        {isSelf ? (
                          <span className="text-xs text-gray-400">Tài khoản hiện tại</span>
                        ) : (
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
                        )}
                      </td>
                    )}
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={isAdmin ? 5 : 4} className="p-4 text-center text-gray-400">
                  Chưa có tài khoản nào được tạo hoặc không có quyền truy vấn.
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
    </div>
  );
};
