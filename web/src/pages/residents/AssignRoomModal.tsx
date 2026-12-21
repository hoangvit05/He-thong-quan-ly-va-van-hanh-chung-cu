import React from 'react';
import { AlertBanner, Button, LoadingSpinner, Modal } from '../../components/common';
import { ResidentItem, RoomItem } from './types';

interface AssignRoomModalProps {
  isOpen: boolean;
  resident: ResidentItem | null;
  roomsList: RoomItem[];
  loadingRooms: boolean;
  selectedRoomId: string;
  onChangeRoomId: (roomId: string) => void;
  submitting: boolean;
  error: string;
  roomsWarning: string;
  success: string;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const AssignRoomModal: React.FC<AssignRoomModalProps> = ({
  isOpen,
  resident,
  roomsList,
  loadingRooms,
  selectedRoomId,
  onChangeRoomId,
  submitting,
  error,
  roomsWarning,
  success,
  onClose,
  onSubmit,
}) => {
  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !submitting && onClose()}
      title="Gán Căn Hộ Cho Cư Dân"
      description={resident ? `Cư dân: ${resident.fullName} (${resident.username})` : ''}
      maxWidth="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Đóng
          </Button>
          <Button variant="primary" type="submit" form="assign-room-modal-form" isLoading={submitting}>
            Xác nhận gán phòng
          </Button>
        </>
      }
    >
      <form id="assign-room-modal-form" onSubmit={onSubmit} className="space-y-4">
        {error && <AlertBanner type="error" message={error} />}
        {roomsWarning && <AlertBanner type="warning" message={roomsWarning} />}
        {success && <AlertBanner type="success" message={success} />}

        <div>
          <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
            Chọn Căn Hộ Đích <span className="text-rose-500">*</span>
          </label>
          {loadingRooms ? (
            <LoadingSpinner text="Đang nạp danh sách phòng..." />
          ) : (
            <select
              required
              value={selectedRoomId}
              onChange={(e) => onChangeRoomId(e.target.value)}
              className="w-full px-3 py-2.5 h-11 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
            >
              <option value="">-- Chọn căn hộ --</option>
              {roomsList.map((r) => {
                const isMaintenance = r.status === 'MAINTENANCE';
                const label = `Căn ${r.roomNumber} (Tầng ${r.floor}, ${r.area} m²) - ${
                  r.status === 'OCCUPIED'
                    ? 'Đang có người ở'
                    : isMaintenance
                      ? 'Đang bảo trì (Không gán)'
                      : 'Trống'
                }`;

                return (
                  <option key={r.id} value={String(r.id)} disabled={isMaintenance}>
                    {label}
                  </option>
                );
              })}
            </select>
          )}
          <p className="mt-1 text-xs text-slate-500">
            * Lưu ý: Không thể gán cư dân vào các phòng đang trong trạng thái bảo trì.
          </p>
        </div>
      </form>
    </Modal>
  );
};
