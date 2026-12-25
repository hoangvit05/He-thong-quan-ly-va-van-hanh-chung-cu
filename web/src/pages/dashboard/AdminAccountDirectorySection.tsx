import React, { useState, useEffect, useRef, useCallback } from 'react';
import axiosClient from '../../api/axiosClient';
import { API_ENDPOINTS } from '../../api/endpoints';
import { getStoredUser, validateWebPassword } from '../../utils/auth';
import { AppRole } from '../../constants/menu';
import {
  StaffAccount,
  PaginationMeta,
  executePaginatedRequestFlow,
  DEFAULT_MAX_RECOVERY_ATTEMPTS,
} from '../../utils/adminPagination';
import { AdminAccountModals } from '../admin-accounts/AdminAccountModals';

export type AdminDashboardCategory = 'BQL' | 'TECHNICIAN' | 'RESIDENT' | 'INACTIVE';

interface AdminAccountDirectorySectionProps {
  category: AdminDashboardCategory;
  refreshTrigger: number;
  onSummaryRefresh: () => void;
}

const CATEGORY_META: Record<
  AdminDashboardCategory,
  {
    title: string;
    description: string;
    queryBase: string;
    topBorder: string;
    headerBg: string;
    theadBg: string;
    accentText: string;
    emptyText: string;
    showRoomColumn: boolean;
  }
> = {
  BQL: {
    title: 'Danh Sách Tài Khoản Ban Quản Lý',
    description: 'Quản lý toàn bộ tài khoản thuộc vai trò Ban Quản Lý tòa nhà.',
    queryBase: 'role=BQL',
    topBorder: 'border-t-indigo-600',
    headerBg: 'bg-indigo-50/40',
    theadBg: 'bg-indigo-50/70 text-indigo-900 border-indigo-100',
    accentText: 'text-indigo-950',
    emptyText: 'Chưa có tài khoản Ban Quản Lý nào.',
    showRoomColumn: false,
  },
  TECHNICIAN: {
    title: 'Danh Sách Tài Khoản Ban Kỹ Thuật',
    description: 'Quản lý toàn bộ tài khoản thuộc đội ngũ kỹ thuật viên.',
    queryBase: 'role=TECHNICIAN',
    topBorder: 'border-t-emerald-600',
    headerBg: 'bg-emerald-50/40',
    theadBg: 'bg-emerald-50/70 text-emerald-900 border-emerald-100',
    accentText: 'text-emerald-950',
    emptyText: 'Chưa có tài khoản Ban Kỹ Thuật nào.',
    showRoomColumn: false,
  },
  RESIDENT: {
    title: 'Danh Sách Tài Khoản Cư Dân',
    description: 'Xem, tìm kiếm theo phòng/tầng và quản lý trạng thái hoạt động của cư dân.',
    queryBase: 'role=RESIDENT',
    topBorder: 'border-t-sky-600',
    headerBg: 'bg-sky-50/40',
    theadBg: 'bg-sky-50/70 text-sky-900 border-sky-100',
    accentText: 'text-sky-950',
    emptyText: 'Chưa có tài khoản cư dân nào.',
    showRoomColumn: true,
  },
  INACTIVE: {
    title: 'Danh Sách Tài Khoản Vô Hiệu Hóa',
    description: 'Theo dõi và kích hoạt lại các tài khoản đang bị vô hiệu hóa trên toàn hệ thống.',
    queryBase: 'isActive=false',
    topBorder: 'border-t-rose-600',
    headerBg: 'bg-rose-50/40',
    theadBg: 'bg-rose-50/70 text-rose-900 border-rose-100',
    accentText: 'text-rose-950',
    emptyText: 'Hiện không có tài khoản nào đang bị vô hiệu hóa.',
    showRoomColumn: true,
  },
};

export const AdminAccountDirectorySection: React.FC<AdminAccountDirectorySectionProps> = ({
  category,
  refreshTrigger,
  onSummaryRefresh,
}) => {
  const meta = CATEGORY_META[category];
  const currentUser = getStoredUser();
  const isAdmin = currentUser?.role === 'ADMIN';

  const [accounts, setAccounts] = useState<StaffAccount[]>([]);
  const [tableLoading, setTableLoading] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [actionMsg, setActionMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [paginationMeta, setPaginationMeta] = useState<PaginationMeta>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [statusToggleId, setStatusToggleId] = useState<number | null>(null);
  const statusToggleLockRef = useRef<boolean>(false);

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

  const fetchSeqRef = useRef<number>(0);
  const isMountedRef = useRef<boolean>(true);
  const prevCategoryRef = useRef<AdminDashboardCategory>(category);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Debounce từ khóa tìm kiếm ~300ms
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedSearch) return;
    const timer = setTimeout(() => {
      setDebouncedSearch(trimmed);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, debouncedSearch]);

  const fetchAccounts = useCallback(
    async (targetPage = 1, activeSearch = debouncedSearch) => {
      const seq = ++fetchSeqRef.current;
      setFetchError('');
      setTableLoading(true);
      try {
        const params = new URLSearchParams(meta.queryBase);
        params.set('page', String(targetPage));
        params.set('limit', '10');
        if (activeSearch) {
          params.set('search', activeSearch);
        }

        const result = await executePaginatedRequestFlow(
          targetPage,
          (page) => {
            params.set('page', String(page));
            return axiosClient.get(`${API_ENDPOINTS.AUTH.ADMIN_USERS}?${params.toString()}`);
          },
          DEFAULT_MAX_RECOVERY_ATTEMPTS
        );

        if (seq !== fetchSeqRef.current || !isMountedRef.current) return;

        if (!result.success) {
          setAccounts([]);
          setFetchError(result.error || 'Lỗi khi tải danh sách tài khoản.');
          setPaginationMeta(result.pagination);
          return;
        }

        setAccounts(result.users);
        setPaginationMeta(result.pagination);
      } catch (err: unknown) {
        if (seq !== fetchSeqRef.current || !isMountedRef.current) return;
        const errObj = err as { message?: string };
        setFetchError(errObj?.message || 'Không thể tải danh sách tài khoản từ máy chủ.');
        setAccounts([]);
      } finally {
        if (seq === fetchSeqRef.current && isMountedRef.current) {
          setTableLoading(false);
        }
      }
    },
    [meta.queryBase, debouncedSearch]
  );

  // Khi chuyển danh mục qua 4 ô thống kê: xóa bộ lọc cũ và tải ngay trang 1 của danh mục mới
  useEffect(() => {
    if (prevCategoryRef.current !== category) {
      prevCategoryRef.current = category;
      setActionMsg(null);
      setSearchInput('');
      setDebouncedSearch('');
      fetchAccounts(1, '');
      return;
    }
    fetchAccounts(1, debouncedSearch);
  }, [category, debouncedSearch, refreshTrigger, fetchAccounts]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchInput.trim();
    if (trimmed !== debouncedSearch) {
      setDebouncedSearch(trimmed);
    } else {
      fetchAccounts(1, trimmed);
    }
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setDebouncedSearch('');
  };

  const handleToggleAccountStatus = async (account: StaffAccount) => {
    if (!isAdmin || statusToggleLockRef.current || account.id === currentUser?.id) return;
    const nextIsActive = account.isActive === false;
    statusToggleLockRef.current = true;
    setStatusToggleId(account.id);
    setActionMsg(null);
    try {
      const res = (await axiosClient.patch(API_ENDPOINTS.AUTH.ADMIN_USER_STATUS(account.id), {
        isActive: nextIsActive,
      })) as unknown as { message?: string };
      if (!isMountedRef.current) return;

      onSummaryRefresh();
      if (category === 'INACTIVE' && nextIsActive) {
        fetchAccounts(paginationMeta.page, debouncedSearch);
      } else {
        setAccounts((prev) =>
          prev.map((item) => (item.id === account.id ? { ...item, isActive: nextIsActive } : item))
        );
      }
      setActionMsg({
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
      setActionMsg({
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
      onSummaryRefresh();
      setActionMsg({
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
      setActionMsg({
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

  const colSpan = (isAdmin ? 5 : 4) + (meta.showRoomColumn ? 1 : 0);

  return (
    <section
      aria-label={meta.title}
      className={`bg-white rounded-xl border border-slate-200 border-t-4 ${meta.topBorder} shadow-sm overflow-hidden`}
    >
      {/* Tiêu đề & Thanh tìm kiếm ngay trên phần hiển thị tài khoản */}
      <div className={`p-4 md:p-5 border-b border-slate-100 space-y-3 ${meta.headerBg}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className={`text-base font-bold ${meta.accentText}`}>{meta.title}</h2>
            <p className="text-xs text-slate-600">{meta.description}</p>
          </div>
          <span className="text-xs font-semibold text-slate-600 bg-white border border-slate-200 rounded-full px-3 py-1">
            Tổng: {paginationMeta.total} tài khoản
          </span>
        </div>

        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <input
              type="text"
              aria-label="Tìm kiếm tài khoản"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={
                meta.showRoomColumn
                  ? 'Tìm theo tên tài khoản, họ tên, số phòng (VD: 101) hoặc tầng (VD: tầng 3)...'
                  : 'Tìm theo tên tài khoản hoặc họ và tên...'
              }
              className="w-full min-h-[42px] bg-white border border-slate-300 rounded-lg px-3.5 py-2 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={tableLoading}
              className="min-h-[42px] px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white transition disabled:opacity-50"
            >
              Tìm kiếm
            </button>
            {(searchInput || debouncedSearch) && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="min-h-[42px] px-3.5 py-2 text-xs font-semibold rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 transition"
              >
                Xóa
              </button>
            )}
          </div>
        </form>
      </div>

      {actionMsg && (
        <div
          role={actionMsg.type === 'error' ? 'alert' : 'status'}
          className={`mx-4 mt-4 text-sm p-3 rounded-lg border ${
            actionMsg.type === 'success'
              ? 'text-green-700 bg-green-50 border-green-200'
              : 'text-red-700 bg-red-50 border-red-200'
          }`}
        >
          {actionMsg.text}
        </div>
      )}

      {fetchError && (
        <div role="alert" className="mx-4 mt-4 text-sm text-red-600 bg-red-50 p-3 rounded-lg border border-red-200">
          {fetchError}
        </div>
      )}

      {/* Bảng hiển thị danh sách tài khoản */}
      <div className="overflow-x-auto mt-0">
        <table className="w-full text-left text-sm text-gray-600">
          <thead className={`text-xs uppercase font-bold border-b ${meta.theadBg}`}>
            <tr>
              <th className="p-3">Họ và tên</th>
              <th className="p-3">Tên đăng nhập</th>
              <th className="p-3">Vai trò</th>
              {meta.showRoomColumn && <th className="p-3">Phòng / Tầng</th>}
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
                ) : (
                  <span className="text-xs font-semibold text-green-700 bg-green-100 px-2 py-0.5 rounded">
                    Hoạt động
                  </span>
                );
                return (
                  <tr key={acc.id} className="border-t hover:bg-gray-50">
                    <td className="p-3 font-medium text-gray-900">{acc.fullName}</td>
                    <td className="p-3 font-mono text-xs text-slate-700">{acc.username}</td>
                    <td className="p-3">{renderRoleBadge(acc.role)}</td>
                    {meta.showRoomColumn && (
                      <td className="p-3 text-xs text-slate-700">
                        {acc.room?.roomNumber
                          ? `Phòng ${acc.room.roomNumber}${
                              typeof acc.room.floor === 'number' ? ` · Tầng ${acc.room.floor}` : ''
                            }`
                          : '—'}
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
                  {debouncedSearch
                    ? `Không tìm thấy tài khoản nào khớp với từ khóa "${debouncedSearch}".`
                    : meta.emptyText}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Phân trang */}
      {paginationMeta.totalPages > 1 && (
        <div className="flex flex-wrap justify-between items-center gap-2 px-4 py-3 border-t border-slate-100 bg-slate-50/50 text-sm text-gray-600">
          <span>
            Trang {paginationMeta.page} / {paginationMeta.totalPages} (Tổng: {paginationMeta.total} tài khoản)
          </span>
          <div className="flex space-x-2">
            <button
              type="button"
              disabled={paginationMeta.page <= 1 || tableLoading}
              onClick={() => fetchAccounts(paginationMeta.page - 1, debouncedSearch)}
              className="px-3 py-1 border rounded bg-white hover:bg-gray-50 disabled:opacity-50"
            >
              Trang trước
            </button>
            <button
              type="button"
              disabled={paginationMeta.page >= paginationMeta.totalPages || tableLoading}
              onClick={() => fetchAccounts(paginationMeta.page + 1, debouncedSearch)}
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
    </section>
  );
};
