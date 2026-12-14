import React from 'react';
import { SecureMediaViewer } from '../../components/common';
import { formatTicketCategoryLabel } from '../../constants/ticketCategories';
import { isSafeMediaUrl } from '../../utils/technicianTaskValidation';
import {
  PreviewMediaState,
  TechnicianTicketItem,
  formatTechnicianDateTime,
} from './types';
import { renderRatingStars, renderTicketStatusBadge } from './TechnicianTaskBadges';

interface TechnicianTaskCardProps {
  ticket: TechnicianTicketItem;
  onAccept: (ticket: TechnicianTicketItem) => void;
  onOpenMaterials: (ticket: TechnicianTicketItem) => void;
  onOpenComplete: (ticket: TechnicianTicketItem) => void;
  onViewDetail: (ticket: TechnicianTicketItem) => void;
  onPreviewMedia: (media: PreviewMediaState) => void;
}

export const TechnicianTaskCard: React.FC<TechnicianTaskCardProps> = ({
  ticket,
  onAccept,
  onOpenMaterials,
  onOpenComplete,
  onViewDetail,
  onPreviewMedia,
}) => {
  const hasMedia = isSafeMediaUrl(ticket.mediaUrl);
  const hasCompletedMedia = isSafeMediaUrl(ticket.completedMediaUrl);

  return (
    <article className="task-card">
      <div className="task-card-header">
        <div className="task-ticket-id">
          <span>Phiếu #{ticket.id}</span>
          {ticket.isDuplicate && (
            <span
              style={{
                fontSize: '0.75rem',
                padding: '0.125rem 0.375rem',
                background: '#fee2e2',
                color: '#991b1b',
                borderRadius: '0.25rem',
              }}
              title="Hệ thống phát hiện có phiếu tương tự trong 24h"
            >
              Trùng 24h
            </span>
          )}
        </div>
        <div>{renderTicketStatusBadge(ticket.status)}</div>
      </div>

      <div className="task-card-body">
        <div className="task-location-row">
          <span>📍</span>
          <span>
            {ticket.room ? (
              <>
                <strong>Căn hộ: P.{ticket.room.roomNumber}</strong>
                {ticket.room.floor ? ` (Tầng ${ticket.room.floor})` : ''}
              </>
            ) : (
              <strong>Khu vực chung / Tòa nhà</strong>
            )}
          </span>
        </div>

        <div className="task-resident-row">
          <div>
            <span>Người báo: </span>
            <strong>{ticket.resident?.fullName || 'Cư dân'}</strong>
          </div>
          {ticket.resident?.phone ? (
            <a
              href={`tel:${ticket.resident.phone}`}
              className="phone-link"
              title="Bấm để gọi điện cho cư dân"
            >
              📞 {ticket.resident.phone}
            </a>
          ) : (
            <span style={{ color: '#94a3b8' }}>Chưa có SĐT</span>
          )}
        </div>

        <div>
          <span className="task-category-tag">
            🏷️ Phân loại: {formatTicketCategoryLabel(ticket.category)}
          </span>
          <h3 className="task-title">
            {ticket.title || `Báo hỏng: ${formatTicketCategoryLabel(ticket.category)}`}
          </h3>
          <p className="task-desc" style={{ marginTop: '0.375rem' }}>
            {ticket.description}
          </p>
        </div>

        {hasMedia && (
          <div>
            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: '#475569', marginBottom: '0.375rem' }}>
              📸 Tệp hiện trạng sự cố cư dân gửi:
            </div>
            <SecureMediaViewer
              mediaUrl={ticket.mediaUrl!}
              alt={`Tệp hiện trạng sự cố #${ticket.id}`}
              compact
              onOpenPreview={(resolvedUrl, resourceType) =>
                onPreviewMedia({
                  url: resolvedUrl,
                  resourceType,
                  title: `Tệp hiện trạng sự cố #${ticket.id}`,
                })
              }
            />
          </div>
        )}

        {ticket.materials && (
          <div className="task-materials-box">
            <div className="task-materials-title">
              <span>📦</span>
              <span>Vật tư thay thế đã kê khai:</span>
            </div>
            <p className="task-materials-content">{ticket.materials}</p>
          </div>
        )}

        {hasCompletedMedia && (
          <div>
            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: '#047857', marginBottom: '0.375rem' }}>
              ✅ Tệp nghiệm thu sau khi sửa xong:
            </div>
            <SecureMediaViewer
              mediaUrl={ticket.completedMediaUrl!}
              alt={`Tệp nghiệm thu sửa chữa #${ticket.id}`}
              compact
              onOpenPreview={(resolvedUrl, resourceType) =>
                onPreviewMedia({
                  url: resolvedUrl,
                  resourceType,
                  title: `Tệp nghiệm thu sửa chữa #${ticket.id}`,
                })
              }
            />
          </div>
        )}

        {ticket.rating && (
          <div className="task-rating-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
              <span style={{ fontSize: '0.8125rem', fontWeight: 600, color: '#475569' }}>
                Đánh giá từ cư dân:
              </span>
              {renderRatingStars(ticket.rating)}
            </div>
            {ticket.ratingComment && (
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#1e293b', fontStyle: 'italic' }}>
                "{ticket.ratingComment}"
              </p>
            )}
          </div>
        )}

        <div style={{ fontSize: '0.8125rem', color: '#94a3b8', marginTop: 'auto' }}>
          Thời gian báo: {formatTechnicianDateTime(ticket.createdAt)}
        </div>
      </div>

      <div className="task-card-footer">
        <div className="task-actions-row">
          {ticket.status === 'ASSIGNED' && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onAccept(ticket)}
            >
              ▶ Bắt đầu sửa chữa (Nhận việc)
            </button>
          )}

          {ticket.status === 'IN_PROGRESS' && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onOpenMaterials(ticket)}
              >
                📝 Kê khai vật tư
              </button>

              <button
                type="button"
                className="btn btn-success"
                onClick={() => onOpenComplete(ticket)}
              >
                ✓ Báo hoàn thành việc
              </button>
            </>
          )}

          {ticket.status === 'COMPLETED' && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onOpenMaterials(ticket)}
              >
                ✏️ Cập nhật bổ sung vật tư
              </button>
              <div
                style={{
                  width: '100%',
                  fontSize: '0.8125rem',
                  color: '#047857',
                  fontWeight: 600,
                  textAlign: 'center',
                  padding: '0.375rem',
                  backgroundColor: '#ecfdf5',
                  borderRadius: '0.375rem',
                }}
              >
                Đã báo xong việc. Đang chờ cư dân nghiệm thu chất lượng.
              </div>
            </>
          )}

          {ticket.status === 'CLOSED' && (
            <div
              style={{
                width: '100%',
                fontSize: '0.875rem',
                color: '#475569',
                fontWeight: 600,
                textAlign: 'center',
                padding: '0.5rem',
                backgroundColor: '#f1f5f9',
                borderRadius: '0.375rem',
              }}
            >
              🔒 Phiếu đã đóng hoàn tất và lưu trữ hồ sơ.
            </div>
          )}
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          style={{ flex: 'none', width: '100%' }}
          onClick={() => onViewDetail(ticket)}
        >
          📄 Xem chi tiết phiếu sự cố
        </button>
      </div>
    </article>
  );
};
