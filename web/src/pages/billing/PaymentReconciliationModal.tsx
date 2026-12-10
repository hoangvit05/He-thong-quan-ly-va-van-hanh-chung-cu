import React from 'react';
import { Modal, AlertBanner, Button } from '../../components/common';
import { InvoiceItem, PayFormData, PaymentMethodType } from './types';
import { formatCents, formatCurrency, subtractMoney, toCents } from './money';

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

interface PaymentReconciliationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  invoice: InvoiceItem | null;
  formData: PayFormData;
  setFormData: React.Dispatch<React.SetStateAction<PayFormData>>;
  submitting: boolean;
  error: string;
  success: string;
}

export const PaymentReconciliationModal: React.FC<PaymentReconciliationModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  invoice,
  formData,
  setFormData,
  submitting,
  error,
  success,
}) => {
  if (!isOpen || !invoice) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title={`Đối Soát & Xác Nhận Thu Tiền [HĐ #${invoice.id}]`}
    >
      <form onSubmit={onSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {error && <AlertBanner type="error" message={error} />}
        {success && <AlertBanner type="success" message={success} />}

        <div
          style={{
            backgroundColor: 'var(--bg-muted, #f8fafc)',
            padding: '0.75rem 1rem',
            borderRadius: '0.5rem',
            border: '1px solid var(--border-color)',
            fontSize: '0.8125rem',
            lineHeight: '1.6',
          }}
        >
          <div>
            <strong>Căn hộ:</strong> P.{invoice.room?.roomNumber || invoice.roomId} - Kỳ:{' '}
            <span style={{ fontWeight: 700, color: '#4f46e5' }}>{invoice.month}</span>
          </div>
          <div>
            <strong>Tổng tiền:</strong> {formatCurrency(invoice.totalAmount, true)}
          </div>
          <div>
            <strong>Đã nộp trước:</strong> {formatCurrency(invoice.paidAmount, true)}
          </div>
          <div>
            <strong>Số tiền còn thiếu:</strong>{' '}
            <span style={{ fontWeight: 700, color: '#e11d48' }}>
              {formatCents(
                subtractMoney(
                  toCents(invoice.totalAmount, true),
                  toCents(invoice.paidAmount, true)
                )
              )}
            </span>
          </div>
        </div>

        <div>
          <label style={labelStyle}>
            Số tiền thực thu lần này (VND) <span style={{ color: '#ef4444' }}>*</span>
          </label>
          <input
            type="number"
            required
            min="0.01"
            step="any"
            value={formData.paidAmount}
            onChange={(e) => setFormData({ ...formData, paidAmount: e.target.value })}
            disabled={submitting}
            style={inputStyle}
          />
        </div>

        <div>
          <label style={labelStyle}>
            Phương thức thanh toán <span style={{ color: '#ef4444' }}>*</span>
          </label>
          <select
            value={formData.paymentMethod}
            onChange={(e) =>
              setFormData({
                ...formData,
                paymentMethod: e.target.value as PaymentMethodType,
              })
            }
            disabled={submitting}
            style={inputStyle}
          >
            <option value="VIETQR">Quét mã VietQR ngân hàng</option>
            <option value="BANK_TRANSFER">Chuyển khoản trực tiếp</option>
            <option value="CASH">Tiền mặt tại quầy Ban quản lý</option>
          </select>
        </div>

        <div>
          <label style={labelStyle}>Mã chuẩn chi / Mã giao dịch ngân hàng (transactionCode)</label>
          <input
            type="text"
            maxLength={100}
            placeholder="Ví dụ: FT2610..., VCB987..."
            value={formData.transactionCode}
            onChange={(e) => setFormData({ ...formData, transactionCode: e.target.value })}
            disabled={submitting}
            style={inputStyle}
          />
        </div>

        <div>
          <label style={labelStyle}>Ghi chú đối soát sao kê (note)</label>
          <textarea
            rows={2}
            maxLength={500}
            placeholder="Ghi chú xác nhận khớp tiền..."
            value={formData.note}
            onChange={(e) => setFormData({ ...formData, note: e.target.value })}
            disabled={submitting}
            style={inputStyle}
          />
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
          <Button variant="secondary" disabled={submitting} onClick={onClose}>
            Hủy bỏ
          </Button>
          <Button variant="primary" isLoading={submitting} type="submit">
            Xác nhận đã thu tiền
          </Button>
        </div>
      </form>
    </Modal>
  );
};
