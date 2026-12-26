import React from 'react';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  EmptyState,
  LoadingSpinner,
  Pagination,
} from '../../components/common';
import { InvoiceItem, InvoiceStatusType, PaginationMeta } from './types';
import { formatCents, formatCurrency, subtractMoney, toCents } from './money';

interface BillingInvoiceTableProps {
  invoices: InvoiceItem[];
  loading: boolean;
  errorMessage: string;
  pagination: PaginationMeta;
  hasActiveFilter: boolean;
  onResetFilters: () => void;
  onOpenCreateModal: () => void;
  onOpenPayModal: (invoice: InvoiceItem) => void;
  onViewPayments: (invoice: InvoiceItem) => void;
  onPageChange: (page: number) => void;
}

const renderStatusBadge = (status: InvoiceStatusType) => {
  switch (status) {
    case 'UNPAID':
      return <Badge variant="warning">Chưa nộp</Badge>;
    case 'PARTIALLY_PAID':
      return <Badge variant="sky">Thanh toán một phần</Badge>;
    case 'PAID':
      return <Badge variant="success">Đã hoàn thành thanh toán</Badge>;
    default:
      return <Badge variant="neutral">{status}</Badge>;
  }
};

export const BillingInvoiceTable: React.FC<BillingInvoiceTableProps> = ({
  invoices,
  loading,
  errorMessage,
  pagination,
  hasActiveFilter,
  onResetFilters,
  onOpenCreateModal,
  onOpenPayModal,
  onViewPayments,
  onPageChange,
}) => {
  return (
    <Card>
      <CardHeader>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <CardTitle>
            Danh Mục Hóa Đơn ({pagination.total} bản ghi)
          </CardTitle>
          {loading && <LoadingSpinner size="sm" />}
        </div>
      </CardHeader>

      {errorMessage && (
        <div style={{ padding: '0 1.25rem 1rem 1.25rem' }}>
          <AlertBanner type="error" message={errorMessage} />
        </div>
      )}

      {loading ? (
        <div style={{ padding: '3rem', textAlign: 'center' }}>
          <LoadingSpinner size="lg" text="Đang nạp dữ liệu hóa đơn..." />
        </div>
      ) : invoices.length === 0 ? (
        <div style={{ padding: '2rem' }}>
          <EmptyState
            title="Không có hóa đơn nào"
            description={
              hasActiveFilter
                ? 'Không tìm thấy hóa đơn nào phù hợp với bộ lọc đã chọn.'
                : 'Hiện tại hệ thống chưa lập hóa đơn nào cho tòa nhà.'
            }
            actionLabel={hasActiveFilter ? 'Xóa bộ lọc' : 'Lập hóa đơn đầu tiên'}
            onAction={hasActiveFilter ? onResetFilters : onOpenCreateModal}
          />
        </div>
      ) : (
        <>
          <div style={{ overflowX: 'auto', width: '100%' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
              <thead>
                <tr style={{ backgroundColor: 'var(--bg-muted, #f8fafc)', borderBottom: '1px solid var(--border-color)' }}>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                    Mã HĐ / Kỳ
                  </th>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                    Căn hộ
                  </th>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                    Chi tiết biểu phí
                  </th>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                    Tổng tiền
                  </th>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                    Đã nộp / Còn thiếu
                  </th>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                    Trạng thái
                  </th>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase', textAlign: 'center', width: '204px', whiteSpace: 'nowrap' }}>
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => {
                  const totalCents = toCents(inv.totalAmount, true);
                  const paidCents = toCents(inv.paidAmount, true);
                  const remainingCents = totalCents !== null && paidCents !== null ? subtractMoney(totalCents, paidCents) : null;

                  return (
                    <tr key={inv.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <td style={{ padding: '0.875rem 1rem', verticalAlign: 'middle' }}>
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                          <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                            #{inv.id}
                          </span>
                          <span style={{ fontSize: '0.8125rem', color: 'var(--primary-color, #2563eb)', fontWeight: 600 }}>
                            Kỳ: {inv.month}
                          </span>
                          {inv.dueDate && (
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                              Hạn: {new Date(inv.dueDate).toLocaleDateString('vi-VN')}
                            </span>
                          )}
                        </div>
                      </td>

                      <td style={{ padding: '0.875rem 1rem', verticalAlign: 'middle' }}>
                        <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                          {inv.room?.roomNumber ? `Phòng ${inv.room.roomNumber}` : `Phòng #${inv.roomId}`}
                        </span>
                      </td>

                      <td style={{ padding: '0.875rem 1rem', verticalAlign: 'middle', fontSize: '0.8125rem' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.125rem', color: 'var(--text-secondary)' }}>
                          <span>Quản lý: {formatCurrency(inv.managementFee)}</span>
                          <span>Gửi xe: {formatCurrency(inv.parkingFee)}</span>
                          <span>Nước: {formatCurrency(inv.waterFee)}</span>
                          <span>Điện: {formatCurrency(inv.otherFee)}</span>
                        </div>
                      </td>

                      <td style={{ padding: '0.875rem 1rem', verticalAlign: 'middle' }}>
                        <span style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.9375rem' }}>
                          {formatCurrency(inv.totalAmount, true)}
                        </span>
                      </td>

                      <td style={{ padding: '0.875rem 1rem', verticalAlign: 'middle' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.125rem' }}>
                          <span style={{ color: '#059669', fontWeight: 600 }}>
                            Đã nộp: {formatCurrency(inv.paidAmount, true)}
                          </span>
                          <span style={{ color: remainingCents === 0 ? '#059669' : '#e11d48', fontWeight: 600 }}>
                            Thiếu: {formatCents(remainingCents)}
                          </span>
                        </div>
                      </td>

                      <td style={{ padding: '0.875rem 1rem', verticalAlign: 'middle' }}>
                        {renderStatusBadge(inv.status)}
                      </td>

                      <td style={{ padding: '0.875rem 1rem', verticalAlign: 'middle' }}>
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: '92px 80px',
                            gap: '0.5rem',
                            alignItems: 'center',
                            justifyContent: 'end',
                            marginLeft: 'auto',
                          }}
                        >
                          <div>
                            {inv.status !== 'PAID' ? (
                              <Button
                                variant="primary"
                                size="sm"
                                className="w-full whitespace-nowrap"
                                onClick={() => onOpenPayModal(inv)}
                                title="Đối soát và ghi nhận thu tiền"
                              >
                                Thu tiền
                              </Button>
                            ) : null}
                          </div>
                          <div>
                            {inv.payments && inv.payments.length > 0 ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="w-full whitespace-nowrap"
                                onClick={() => onViewPayments(inv)}
                                title="Xem lịch sử các đợt nộp tiền"
                              >
                                Lịch sử
                              </Button>
                            ) : null}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {pagination.totalPages > 1 && (
            <div style={{ padding: '1rem', borderTop: '1px solid var(--border-color)' }}>
              <Pagination
                currentPage={pagination.page}
                totalPages={pagination.totalPages}
                totalRecords={pagination.total}
                onPageChange={onPageChange}
              />
            </div>
          )}
        </>
      )}
    </Card>
  );
};
