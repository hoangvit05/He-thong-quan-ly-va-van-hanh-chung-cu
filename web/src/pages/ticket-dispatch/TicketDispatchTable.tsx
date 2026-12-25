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
import { formatTicketCategoryLabel } from '../../constants/ticketCategories';
import { isSafeMediaUrl, PaginationMeta, TicketItem, TicketStatusType } from './types';

interface TicketDispatchTableProps {
  tickets: TicketItem[];
  loading: boolean;
  errorMessage: string;
  pagination: PaginationMeta;
  hasActiveFilter: boolean;
  onResetFilters: () => void;
  onOpenDetailModal: (ticket: TicketItem) => void;
  onOpenAssignModal: (ticket: TicketItem) => void;
  onPageChange: (page: number) => void;
  renderStatusBadge: (status: TicketStatusType) => React.ReactNode;
}

export const TicketDispatchTable: React.FC<TicketDispatchTableProps> = ({
  tickets,
  loading,
  errorMessage,
  pagination,
  hasActiveFilter,
  onResetFilters,
  onOpenDetailModal,
  onOpenAssignModal,
  onPageChange,
  renderStatusBadge,
}) => {
  return (
    <Card>
      <CardHeader>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <CardTitle>
            Danh Sách Sự Cố Kỹ Thuật ({pagination.total} phiếu)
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
          <LoadingSpinner size="lg" text="Đang nạp dữ liệu phiếu báo hỏng..." />
        </div>
      ) : tickets.length === 0 ? (
        <div style={{ padding: '2rem' }}>
          <EmptyState
            title="Không có phiếu sự cố nào"
            description={
              hasActiveFilter
                ? 'Không tìm thấy phiếu sự cố nào phù hợp với bộ lọc hiện tại.'
                : 'Hiện tại tòa nhà không ghi nhận sự cố kỹ thuật nào cần xử lý.'
            }
            actionLabel={hasActiveFilter ? 'Xóa bộ lọc' : undefined}
            onAction={hasActiveFilter ? onResetFilters : undefined}
          />
        </div>
      ) : (
        <>
          <div style={{ overflowX: 'auto', width: '100%' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
              <thead>
                <tr style={{ backgroundColor: 'var(--bg-muted, #f8fafc)', borderBottom: '1px solid var(--border-color)' }}>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                    Mã / Hạng mục
                  </th>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                    Căn hộ / Người báo
                  </th>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                    Mô tả sự cố
                  </th>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                    Trạng thái
                  </th>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                    Thợ phụ trách
                  </th>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase', textAlign: 'right' }}>
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody>
                {tickets.map((t) => (
                  <tr
                    key={t.id}
                    style={{
                      borderBottom: '1px solid var(--border-color)',
                      backgroundColor: t.isDuplicate ? 'rgba(254, 243, 199, 0.35)' : 'transparent',
                      transition: 'background-color 0.15s ease',
                    }}
                  >
                    <td style={{ padding: '0.875rem 1rem', verticalAlign: 'middle' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                        <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                          #{t.id} - {formatTicketCategoryLabel(t.category)}
                        </span>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                          {new Date(t.createdAt).toLocaleString('vi-VN')}
                        </span>
                        {t.isDuplicate && (
                          <div>
                            <Badge variant="warning">Trùng lặp 24h</Badge>
                          </div>
                        )}
                      </div>
                    </td>

                    <td style={{ padding: '0.875rem 1rem', verticalAlign: 'middle' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.125rem' }}>
                        <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                          {t.room?.roomNumber ? `Phòng ${t.room.roomNumber}` : 'Khu vực chung'}
                        </span>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                          {t.resident?.fullName || `Cư dân #${t.residentId}`}
                        </span>
                        {t.resident?.phone && (
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                            {t.resident.phone}
                          </span>
                        )}
                      </div>
                    </td>

                    <td style={{ padding: '0.875rem 1rem', verticalAlign: 'middle', maxWidth: '320px' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                        {t.title && (
                          <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                            {t.title}
                          </span>
                        )}
                        <p
                          style={{
                            margin: 0,
                            fontSize: '0.8125rem',
                            color: 'var(--text-secondary)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                          }}
                        >
                          {t.description}
                        </p>
                        {isSafeMediaUrl(t.mediaUrl) && (
                          <span style={{ fontSize: '0.75rem', color: 'var(--primary-color, #2563eb)' }}>
                            Có đính kèm sự cố
                          </span>
                        )}
                        {isSafeMediaUrl(t.completedMediaUrl) && (
                          <span style={{ fontSize: '0.75rem', color: '#047857' }}>
                            Có tệp nghiệm thu
                          </span>
                        )}
                      </div>
                    </td>

                    <td style={{ padding: '0.875rem 1rem', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                      {renderStatusBadge(t.status)}
                    </td>

                    <td style={{ padding: '0.875rem 1rem', verticalAlign: 'middle' }}>
                      {t.technician ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.125rem' }}>
                          <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                            {t.technician.fullName}
                          </span>
                          {t.technician.phone && (
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                              {t.technician.phone}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span style={{ fontSize: '0.8125rem', color: 'var(--text-muted, #94a3b8)', fontStyle: 'italic' }}>
                          Chưa phân công
                        </span>
                      )}
                    </td>

                    <td style={{ padding: '0.875rem 1rem', verticalAlign: 'middle', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', justifyContent: 'flex-end', gap: '0.5rem', flexWrap: 'nowrap' }}>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => onOpenDetailModal(t)}
                          title="Xem chi tiết phiếu sự cố"
                          className="whitespace-nowrap"
                        >
                          Chi tiết
                        </Button>
                        {t.status !== 'COMPLETED' && t.status !== 'CLOSED' && (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => onOpenAssignModal(t)}
                            title={t.technicianId ? 'Điều chuyển thợ kỹ thuật khác' : 'Phân công thợ kỹ thuật'}
                            className="whitespace-nowrap"
                          >
                            {t.technicianId ? 'Đổi thợ' : 'Gán việc'}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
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
