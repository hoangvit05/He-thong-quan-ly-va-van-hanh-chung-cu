import React from 'react';
import { Modal, LoadingSpinner, AlertBanner, Button } from '../../components/common';
import { InvoiceItem, VietQrData } from './types';
import { formatCurrency } from './money';

interface VietQrModalProps {
  isOpen: boolean;
  onClose: () => void;
  invoice: InvoiceItem | null;
  loading: boolean;
  error: string;
  imageError: boolean;
  onImageError: () => void;
  qrData: VietQrData | null;
}

export const VietQrModal: React.FC<VietQrModalProps> = ({
  isOpen,
  onClose,
  invoice,
  loading,
  error,
  imageError,
  onImageError,
  qrData,
}) => {
  if (!isOpen || !invoice) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Mã VietQR Thanh Toán [Phòng ${invoice.room?.roomNumber || invoice.roomId} - Kỳ ${invoice.month}]`}
    >
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
        {loading ? (
          <div style={{ padding: '2rem 0' }}>
            <LoadingSpinner size="lg" text="Đang sinh mã VietQR từ ngân hàng..." />
          </div>
        ) : error ? (
          <AlertBanner type="error" message={error} />
        ) : qrData ? (
          <>
            {qrData.isFullyPaid ? (
              <div style={{ padding: '1.5rem', textAlign: 'center' }}>
                <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}></div>
                <div style={{ fontWeight: 700, color: '#059669', fontSize: '1.125rem' }}>
                  Hóa đơn đã được thanh toán đầy đủ!
                </div>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', margin: '0.25rem 0 0 0' }}>
                  Không cần quét mã chuyển khoản thêm.
                </p>
              </div>
            ) : (
              <>
                <div
                  style={{
                    padding: '0.5rem',
                    backgroundColor: '#ffffff',
                    border: '2px solid #e2e8f0',
                    borderRadius: '0.75rem',
                    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
                  }}
                >
                  {qrData.vietQrUrl && !imageError ? (
                    <img
                      src={qrData.vietQrUrl}
                      alt="Mã VietQR thanh toán"
                      onError={onImageError}
                      style={{ width: '280px', height: '280px', display: 'block', objectFit: 'contain' }}
                    />
                  ) : (
                    <div
                      style={{
                        width: '280px',
                        height: '220px',
                        padding: '1rem',
                        textAlign: 'center',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#64748b',
                        fontSize: '0.875rem',
                      }}
                    >
                      {imageError
                        ? 'Không tải được ảnh QR từ nhà cung cấp. Vui lòng dùng thông tin chuyển khoản thủ công bên dưới.'
                        : 'Không có đường dẫn ảnh mã QR'}
                    </div>
                  )}
                </div>

                <div
                  style={{
                    width: '100%',
                    padding: '0.75rem',
                    backgroundColor: 'var(--bg-muted, #f8fafc)',
                    borderRadius: '0.5rem',
                    border: '1px solid var(--border-color)',
                    fontSize: '0.875rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.35rem',
                  }}
                >
                  {qrData.bankId && (
                    <div>
                      <strong>Ngân hàng:</strong> {qrData.bankId}
                    </div>
                  )}
                  {qrData.accountNo && (
                    <div>
                      <strong>Số tài khoản:</strong> <span className="font-mono">{qrData.accountNo}</span>
                    </div>
                  )}
                  {qrData.accountName && (
                    <div>
                      <strong>Chủ tài khoản:</strong> {qrData.accountName}
                    </div>
                  )}
                  {qrData.transferContent && (
                    <div>
                      <strong>Nội dung CK:</strong> <span className="font-mono">{qrData.transferContent}</span>
                    </div>
                  )}
                  <div>
                    <strong>Số tiền còn phải nộp:</strong>{' '}
                    <span style={{ fontWeight: 700, color: '#e11d48' }}>
                      {formatCurrency(qrData.remainingAmount, true)}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    Nội dung chuyển khoản tự động tích hợp thông tin phòng và kỳ hóa đơn. Hóa đơn chỉ đổi trạng thái sau khi BQL đối soát giao dịch thực tế.
                  </div>
                </div>
              </>
            )}
          </>
        ) : null}

        <div
          style={{
            width: '100%',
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
