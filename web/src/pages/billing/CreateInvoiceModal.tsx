import React from 'react';
import { Modal, AlertBanner, Button } from '../../components/common';
import { CreateInvoiceFormData, RoomOption } from './types';
import { formatCents } from './money';

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '0.5rem 0.75rem',
  fontSize: '0.875rem',
  borderRadius: '0.375rem',
  border: '1px solid var(--border-color)',
  backgroundColor: 'var(--bg-surface)',
  color: 'var(--text-primary)',
  boxSizing: 'border-box',
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '0.875rem',
  fontWeight: 600,
  color: 'var(--text-primary)',
  marginBottom: '0.375rem',
};

interface CreateInvoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  formData: CreateInvoiceFormData;
  setFormData: React.Dispatch<React.SetStateAction<CreateInvoiceFormData>>;
  availableRooms: RoomOption[];
  submitting: boolean;
  error: string;
  success: string;
  calculatedTotalCents: number | null;
}

export const CreateInvoiceModal: React.FC<CreateInvoiceModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  formData,
  setFormData,
  availableRooms,
  submitting,
  error,
  success,
  calculatedTotalCents,
}) => {
  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title="Lập Biểu Phí Định Kỳ Cho Căn Hộ"
    >
      <form onSubmit={onSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {error && <AlertBanner type="error" message={error} />}
        {success && <AlertBanner type="success" message={success} />}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
          <div>
            <label style={labelStyle}>
              Căn hộ áp dụng <span style={{ color: '#ef4444' }}>*</span>
            </label>
            <select
              required
              value={formData.roomId}
              onChange={(e) => setFormData({ ...formData, roomId: e.target.value })}
              disabled={submitting}
              style={inputStyle}
            >
              <option value="">-- Chọn căn hộ --</option>
              {availableRooms.map((r) => (
                <option key={r.id} value={r.id}>
                  Phòng {r.roomNumber} (Tầng {r.floor})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={labelStyle}>
              Kỳ hóa đơn (tháng) <span style={{ color: '#ef4444' }}>*</span>
            </label>
            <input
              type="month"
              required
              value={formData.month}
              onChange={(e) => setFormData({ ...formData, month: e.target.value })}
              disabled={submitting}
              style={inputStyle}
            />
          </div>
        </div>

        <div>
          <label style={labelStyle}>Hạn nộp tiền</label>
          <input
            type="date"
            value={formData.dueDate}
            onChange={(e) => setFormData({ ...formData, dueDate: e.target.value })}
            disabled={submitting}
            style={inputStyle}
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
          <div>
            <label style={labelStyle}>Phí quản lý (VND)</label>
            <input
              type="number"
              min="0"
              step="any"
              value={formData.managementFee}
              onChange={(e) => setFormData({ ...formData, managementFee: e.target.value })}
              disabled={submitting}
              style={inputStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>Phí gửi xe (VND)</label>
            <input
              type="number"
              min="0"
              step="any"
              value={formData.parkingFee}
              onChange={(e) => setFormData({ ...formData, parkingFee: e.target.value })}
              disabled={submitting}
              style={inputStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>Tiền nước sinh hoạt (VND)</label>
            <input
              type="number"
              min="0"
              step="any"
              value={formData.waterFee}
              onChange={(e) => setFormData({ ...formData, waterFee: e.target.value })}
              disabled={submitting}
              style={inputStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>Chi phí khác (VND)</label>
            <input
              type="number"
              min="0"
              step="any"
              value={formData.otherFee}
              onChange={(e) => setFormData({ ...formData, otherFee: e.target.value })}
              disabled={submitting}
              style={inputStyle}
            />
          </div>
        </div>

        <div
          style={{
            padding: '0.75rem 1rem',
            backgroundColor: 'rgba(79, 70, 229, 0.08)',
            borderRadius: '0.5rem',
            border: '1px solid rgba(79, 70, 229, 0.25)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)' }}>
            Tổng tiền dự kiến:
          </span>
          <span style={{ fontSize: '1.125rem', fontWeight: 700, color: '#4f46e5' }}>
            {formatCents(calculatedTotalCents)}
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '0.75rem',
            paddingTop: '0.75rem',
            borderTop: '1px solid var(--border-color)',
          }}
        >
          <Button type="button" variant="secondary" disabled={submitting} onClick={onClose}>
            Hủy bỏ
          </Button>
          <Button variant="primary" isLoading={submitting} type="submit">
            Xác nhận tạo hóa đơn
          </Button>
        </div>
      </form>
    </Modal>
  );
};
