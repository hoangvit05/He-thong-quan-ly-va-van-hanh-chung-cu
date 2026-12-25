import React from 'react';
import { TechnicianTicketItem } from './types';

interface TechnicianTaskCardProps {
  ticket: TechnicianTicketItem;
  onViewDetail: (ticket: TechnicianTicketItem) => void;
}

export const TechnicianTaskCard: React.FC<TechnicianTaskCardProps> = ({
  ticket,
  onViewDetail,
}) => {
  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onViewDetail(ticket);
    }
  };

  return (
    <article
      className="task-card task-card-compact"
      role="button"
      tabIndex={0}
      onClick={() => onViewDetail(ticket)}
      onKeyDown={handleKeyDown}
      aria-label={`Xem chi tiết phiếu ${ticket.room ? `căn hộ P.${ticket.room.roomNumber}` : 'khu vực chung'}`}
    >
      <div className="task-compact-top">
        <strong className="task-compact-room">
          {ticket.room ? `Căn hộ: P.${ticket.room.roomNumber}` : 'Khu vực chung'}
        </strong>
        <span className="task-compact-floor">
          {ticket.room ? `Tầng ${ticket.room.floor ?? '—'}` : 'Tòa nhà'}
        </span>
      </div>
      <div className="task-compact-reporter">
        Người báo: <strong>{ticket.resident?.fullName || 'Cư dân'}</strong>
      </div>
    </article>
  );
};
