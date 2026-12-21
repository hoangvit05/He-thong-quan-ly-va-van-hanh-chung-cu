import React from 'react';
import { Modal, Button } from '../../components/common';
import { InvoiceItem } from './types';
import { formatCurrency, MAX_PAYMENT_CENTS } from './money';

interface PaymentHistoryModalProps {
  invoice: InvoiceItem | null;
  onClose: () => void;
}

export const PaymentHistoryModal: React.FC<PaymentHistoryModalProps> = ({ invoice, onClose }) => {
  if (!invoice) return null;

  return (
    <Modal
      isOpen={!!invoice}
      onClose={onClose}
      title={`Lịch Sử Thanh Toán [Hóa Đơn #${invoice.id}]`}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '280px', overflowY: 'auto' }}>
          {invoice.payments?.map((payment) => (
            <div
              key={payment.id}
              style={{
                padding: '0.75rem',
                backgroundColor: 'var(--bg-muted, #f8fafc)',
                borderRadius: '0.5rem',
                border: '1px solid var(--border-color)',
                fontSize: '0.8125rem',
                lineHeight: '1.5',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 700, color: '#059669', fontSize: '0.9375rem' }}>
                  +{formatCurrency(payment.amount, true, MAX_PAYMENT_CENTS)}
                </span>
                <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>
                  {payment.paidAt ? new Date(payment.paidAt).toLocaleString('vi-VN') : '-'}
                </span>
              </div>
              <div>
                <strong>Phương thức:</strong>{' '}
                {payment.paymentMethod === 'VIETQR'
                  ? 'VietQR'
                  : payment.paymentMethod === 'BANK_TRANSFER'
                  ? 'Chuyển khoản ngân hàng'
                  : payment.paymentMethod === 'CASH'
                  ? 'Tiền mặt'
                  : payment.paymentMethod}
              </div>
              {payment.transactionCode && (
                <div>
                  <strong>Mã chuẩn chi:</strong>{' '}
                  <span style={{ fontFamily: 'monospace' }}>{payment.transactionCode}</span>
                </div>
              )}
              {payment.note && (
                <div>
                  <strong>Ghi chú:</strong> {payment.note}
                </div>
              )}
            </div>
          ))}
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            paddingTop: '0.5rem',
            borderTop: '1px solid var(--border-color)',
          }}
        >
          <Button variant="secondary" onClick={onClose}>
            Đóng
          </Button>
        </div>
      </div>
    </Modal>
  );
};
