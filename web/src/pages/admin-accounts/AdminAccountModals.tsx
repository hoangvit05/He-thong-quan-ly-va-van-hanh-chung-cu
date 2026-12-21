import React from 'react';
import { StaffAccount } from '../../utils/adminPagination';
import { AlertBanner, Button, Modal } from '../../components/common';

interface AdminAccountModalsProps {
  editingAccount: StaffAccount | null;
  editFullName: string;
  setEditFullName: (v: string) => void;
  editPhone: string;
  setEditPhone: (v: string) => void;
  editEmail: string;
  setEditEmail: (v: string) => void;
  editSubmitting: boolean;
  editError: string;
  onCloseEdit: () => void;
  onSaveEdit: (e: React.FormEvent) => void;
  resetTargetAccount: StaffAccount | null;
  resetPasswordVal: string;
  setResetPasswordVal: (v: string) => void;
  resetSubmitting: boolean;
  resetError: string;
  onCloseReset: () => void;
  onSubmitReset: (e: React.FormEvent) => void;
}

export const AdminAccountModals: React.FC<AdminAccountModalsProps> = ({
  editingAccount,
  editFullName,
  setEditFullName,
  editPhone,
  setEditPhone,
  editEmail,
  setEditEmail,
  editSubmitting,
  editError,
  onCloseEdit,
  onSaveEdit,
  resetTargetAccount,
  resetPasswordVal,
  setResetPasswordVal,
  resetSubmitting,
  resetError,
  onCloseReset,
  onSubmitReset,
}) => {
  return (
    <>
      <Modal
        isOpen={editingAccount !== null}
        onClose={() => !editSubmitting && onCloseEdit()}
        title={editingAccount ? `Cập nhật tài khoản: ${editingAccount.username}` : ''}
        maxWidth="md"
        footer={
          <>
            <Button variant="secondary" disabled={editSubmitting} onClick={onCloseEdit}>
              Đóng
            </Button>
            <Button variant="primary" type="submit" form="edit-staff-account-form" isLoading={editSubmitting}>
              Lưu thay đổi
            </Button>
          </>
        }
      >
        <form id="edit-staff-account-form" onSubmit={onSaveEdit} className="space-y-4">
          {editError && <AlertBanner type="error" message={editError} />}
          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
              Họ và tên <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={editFullName}
              onChange={(e) => setEditFullName(e.target.value)}
              className="w-full min-h-[44px] border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Số điện thoại</label>
            <input
              type="text"
              value={editPhone}
              onChange={(e) => setEditPhone(e.target.value)}
              placeholder="0901234567"
              className="w-full min-h-[44px] border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Email</label>
            <input
              type="email"
              value={editEmail}
              onChange={(e) => setEditEmail(e.target.value)}
              placeholder="staff@chungcu.internal"
              className="w-full min-h-[44px] border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={resetTargetAccount !== null}
        onClose={() => !resetSubmitting && onCloseReset()}
        title={resetTargetAccount ? `Đặt lại mật khẩu: ${resetTargetAccount.username}` : ''}
        description="Phiên đăng nhập hiện tại của tài khoản này sẽ bị thu hồi ngay sau khi đặt lại."
        maxWidth="md"
        footer={
          <>
            <Button variant="secondary" disabled={resetSubmitting} onClick={onCloseReset}>
              Hủy
            </Button>
            <Button variant="primary" type="submit" form="reset-staff-password-form" isLoading={resetSubmitting}>
              Xác nhận đặt lại
            </Button>
          </>
        }
      >
        <form id="reset-staff-password-form" onSubmit={onSubmitReset} className="space-y-4">
          {resetError && <AlertBanner type="error" message={resetError} />}
          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
              Mật khẩu tạm mới (6–100 ký tự) <span className="text-rose-500">*</span>
            </label>
            <input
              type="password"
              required
              value={resetPasswordVal}
              onChange={(e) => setResetPasswordVal(e.target.value)}
              placeholder="Nhập mật khẩu mới"
              className="w-full min-h-[44px] border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </form>
      </Modal>
    </>
  );
};
