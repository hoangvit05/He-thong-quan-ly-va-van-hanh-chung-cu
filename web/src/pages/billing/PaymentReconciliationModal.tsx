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
          {Number(invoice.paidAmount) > 0 && (
            <div>
              <strong>Đã nộp trước:</strong> {formatCurrency(invoice.paidAmount, true)}
            </div>
          )}
          <div>
            <strong>Số tiền cần thu đủ (1 lần):</strong>{' '}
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
            Số tiền thực thu toàn bộ (VND) <span style={{ color: '#ef4444' }}>*</span>
          </label>
          <input
            type="number"
            required
            readOnly
            value={formData.paidAmount}
            disabled={submitting}
            style={{
              ...inputStyle,
              backgroundColor: 'var(--bg-muted, #f1f5f9)',
              fontWeight: 700,
              cursor: 'not-allowed',
            }}
          />
          <p style={{ margin: '0.35rem 0 0', fontSize: '0.75rem', color: 'var(--text-secondary, #64748b)' }}>
            Hóa đơn bắt buộc phải thanh toán đủ 100% số tiền còn lại trong 1 lần (không hỗ trợ đóng một phần).
          </p>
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
            <option value="BANK_TRANSFER">Chuyển khoản trực tiếp</option>
            <option value="CASH">Tiền mặt tại quầy Ban quản lý</option>
          </select>
        </div>

        <div>
          <label style={labelStyle}>Mã chuẩn chi / Mã giao dịch ngân hàng</label>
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
          <label style={labelStyle}>Ghi chú đối soát sao kê</label>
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
          <Button type="button" variant="secondary" disabled={submitting} onClick={onClose}>
            Hủy bỏ
          </Button>
          <Button variant="primary" isLoading={submitting} type="submit">
            Xác nhận đã thu đủ tiền
          </Button>
        </div>
      </form>
    </Modal>
  );
};
