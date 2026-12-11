import React from 'react';
import { TicketStatusType } from './types';

export function renderTicketStatusBadge(status: TicketStatusType): React.ReactNode {
  switch (status) {
    case 'ASSIGNED':
      return (
        <span className="badge badge-assigned" title="Đã có thợ phụ trách, chờ nhận việc">
          <span className="badge-dot dot-assigned" />
          Chờ nhận việc
        </span>
      );
    case 'IN_PROGRESS':
      return (
        <span className="badge badge-in-progress" title="Kỹ thuật viên đang trực tiếp sửa chữa">
          <span className="badge-dot dot-in-progress" />
          Đang sửa chữa
        </span>
      );
    case 'COMPLETED':
      return (
        <span className="badge badge-completed" title="Đã sửa xong, chờ cư dân nghiệm thu">
          <span className="badge-dot dot-completed" />
          Chờ nghiệm thu
        </span>
      );
    case 'CLOSED':
      return (
        <span className="badge badge-closed" title="Đã hoàn thành và đóng phiếu">
          <span className="badge-dot dot-closed" />
          Đã đóng
        </span>
      );
    default:
      return (
        <span className="badge badge-pending">
          <span className="badge-dot dot-pending" />
          {status}
        </span>
      );
  }
}

export function renderRatingStars(rating?: number | null): React.ReactNode {
  if (!rating || rating <= 0) return null;
  const stars = Math.min(5, Math.max(1, Math.round(rating)));
  return (
    <div className="rating-container" title={`Đánh giá: ${stars}/5 sao`}>
      <div className="stars-row">
        {[1, 2, 3, 4, 5].map((star) => (
          <span key={star} className={`star-item ${star <= stars ? 'star-filled' : 'star-empty'}`}>
            ★
          </span>
        ))}
      </div>
      <span className="rating-text">({stars}/5 sao)</span>
    </div>
  );
}
