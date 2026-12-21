import React from 'react';
import { AlertBanner, Button, LoadingSpinner, Modal } from '../../components/common';
import { RoomItem } from './types';

export interface CreateResidentFormData {
  username: string;
  fullName: string;
  password: string;
  phone: string;
  email: string;
  roomId: string;
  isApproved: boolean;
}

interface CreateResidentModalProps {
  isOpen: boolean;
  formData: CreateResidentFormData;
  setFormData: React.Dispatch<React.SetStateAction<CreateResidentFormData>>;
  roomsList: RoomItem[];
  loadingRooms: boolean;
  submitting: boolean;
  error: string;
  success: string;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const CreateResidentModal: React.FC<CreateResidentModalProps> = ({
  isOpen,
  formData,
  setFormData,
  roomsList,
  loadingRooms,
  submitting,
  error,
  success,
  onClose,
  onSubmit,
}) => {
  const hasSelectedRoom = Boolean(formData.roomId);

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !submitting && onClose()}
      title="Thêm Tài Khoản Cư Dân Mới"
      description="Ban Quản Lý tạo tài khoản cư dân mới, gắn căn hộ và tùy chọn phê duyệt ngay."
      maxWidth="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Đóng
          </Button>
          <Button variant="primary" type="submit" form="create-resident-modal-form" isLoading={submitting}>
            Tạo tài khoản cư dân
          </Button>
        </>
      }
    >
      <form id="create-resident-modal-form" onSubmit={onSubmit} className="space-y-4">
        {error && <AlertBanner type="error" message={error} />}
        {success && <AlertBanner type="success" message={success} />}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
              Tên đăng nhập <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={formData.username}
              onChange={(e) => setFormData((prev) => ({ ...prev, username: e.target.value }))}
              placeholder="vd: cudan_105_1"
              className="w-full px-3 py-2.5 h-11 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
              Mật khẩu <span className="text-rose-500">*</span>
            </label>
            <input
              type="password"
              required
              value={formData.password}
              onChange={(e) => setFormData((prev) => ({ ...prev, password: e.target.value }))}
              placeholder="Tối thiểu 6 ký tự"
              className="w-full px-3 py-2.5 h-11 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
            Họ và tên <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            required
            value={formData.fullName}
            onChange={(e) => setFormData((prev) => ({ ...prev, fullName: e.target.value }))}
            placeholder="Nguyễn Văn A"
            className="w-full px-3 py-2.5 h-11 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
              Số điện thoại
            </label>
            <input
              type="text"
              value={formData.phone}
              onChange={(e) => setFormData((prev) => ({ ...prev, phone: e.target.value }))}
              placeholder="0901234567"
              className="w-full px-3 py-2.5 h-11 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
              Email
            </label>
            <input
              type="email"
              value={formData.email}
              onChange={(e) => setFormData((prev) => ({ ...prev, email: e.target.value }))}
              placeholder="cudan@example.com"
              className="w-full px-3 py-2.5 h-11 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
            Gán Căn Hộ (Tùy chọn)
          </label>
          {loadingRooms ? (
            <LoadingSpinner text="Đang nạp danh sách căn hộ..." />
          ) : (
            <select
              value={formData.roomId}
              onChange={(e) => {
                const nextRoomId = e.target.value;
                setFormData((prev) => ({
                  ...prev,
                  roomId: nextRoomId,
                  isApproved: nextRoomId ? prev.isApproved : false,
                }));
              }}
              className="w-full px-3 py-2.5 h-11 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
            >
              <option value="">-- Chưa gán căn hộ --</option>
              {roomsList.map((r) => {
                const isMaintenance = r.status === 'MAINTENANCE';
                return (
                  <option key={r.id} value={String(r.id)} disabled={isMaintenance}>
                    Căn {r.roomNumber} (Tầng {r.floor}) -{' '}
                    {isMaintenance
                      ? 'Đang bảo trì (Không gán)'
                      : r.status === 'OCCUPIED'
                        ? 'Đang có người ở'
                        : 'Trống'}
                  </option>
                );
              })}
            </select>
          )}
        </div>

        <label className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={formData.isApproved}
            disabled={!hasSelectedRoom}
            onChange={(e) => setFormData((prev) => ({ ...prev, isApproved: e.target.checked }))}
            className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-50"
          />
          <span>
            Phê duyệt tài khoản ngay để cư dân đăng nhập được luôn
            {!hasSelectedRoom && (
              <span className="block text-xs text-slate-400">
                (Cần chọn căn hộ trước khi phê duyệt ngay)
              </span>
            )}
          </span>
        </label>
      </form>
    </Modal>
  );
};
