import React from 'react';
import { AlertBanner, Button, Modal } from '../../components/common';
import { RoomFormData, RoomItem, RoomStatusType } from './types';

interface RoomFormModalProps {
  isOpen: boolean;
  editingRoom: RoomItem | null;
  formData: RoomFormData;
  setFormData: React.Dispatch<React.SetStateAction<RoomFormData>>;
  submitting: boolean;
  error: string;
  success: string;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const RoomFormModal: React.FC<RoomFormModalProps> = ({
  isOpen,
  editingRoom,
  formData,
  setFormData,
  submitting,
  error,
  success,
  onClose,
  onSubmit,
}) => {
  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !submitting && onClose()}
      title={editingRoom ? `Cập Nhật Căn Hộ: ${editingRoom.roomNumber}` : 'Tạo Căn Hộ Mới'}
      description="Điền đầy đủ các thông số kỹ thuật của căn hộ vào hệ thống tòa nhà."
      maxWidth="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Hủy bỏ
          </Button>
          <Button variant="primary" type="submit" form="room-form-modal" isLoading={submitting}>
            {editingRoom ? 'Lưu cập nhật' : 'Tạo mới'}
          </Button>
        </>
      }
    >
      <form id="room-form-modal" onSubmit={onSubmit} className="space-y-4">
        {error && <AlertBanner type="error" message={error} />}
        {success && <AlertBanner type="success" message={success} />}

        <div>
          <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
            Số căn hộ <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            required
            value={formData.roomNumber}
            onChange={(e) => setFormData({ ...formData, roomNumber: e.target.value })}
            placeholder="Ví dụ: 101, A-202, B-1205"
            className="w-full px-3 py-2.5 h-11 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
              Tầng số <span className="text-rose-500">*</span>
            </label>
            <input
              type="number"
              min="1"
              required
              value={formData.floor}
              onChange={(e) => setFormData({ ...formData, floor: e.target.value })}
              className="w-full px-3 py-2.5 h-11 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
              Diện tích (m²) <span className="text-rose-500">*</span>
            </label>
            <input
              type="number"
              step="0.1"
              min="1"
              required
              value={formData.area}
              onChange={(e) => setFormData({ ...formData, area: e.target.value })}
              className="w-full px-3 py-2.5 h-11 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
            Trạng thái căn hộ
          </label>
          <select
            value={formData.status}
            onChange={(e) =>
              setFormData({ ...formData, status: e.target.value as RoomStatusType })
            }
            className="w-full px-3 py-2.5 h-11 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
          >
            <option value="VACANT">Phòng trống</option>
            {editingRoom && <option value="OCCUPIED">Đang có người ở</option>}
            <option value="MAINTENANCE">Đang bảo trì</option>
          </select>
        </div>
      </form>
    </Modal>
  );
};
