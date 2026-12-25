import React from 'react';
import { formatTicketCategoryLabel } from '../../constants/ticketCategories';
import { TechnicianTicketItem, TicketStatusType } from './types';

interface TechnicianTaskCardProps {
  ticket: TechnicianTicketItem;
  onViewDetail: (ticket: TechnicianTicketItem) => void;
}

const STATUS_META: Record<TicketStatusType, { label: string; badgeClass: string }> = {
  PENDING: { label: 'Chờ tiếp nhận', badgeClass: 'bg-amber-100 text-amber-800 border-amber-200' },
  ASSIGNED: { label: 'Chờ nhận việc', badgeClass: 'bg-amber-100 text-amber-800 border-amber-200' },
  IN_PROGRESS: { label: 'Đang sửa chữa', badgeClass: 'bg-sky-100 text-sky-800 border-sky-200' },
  COMPLETED: { label: 'Chờ nghiệm thu', badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  CLOSED: { label: 'Đã đóng', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200' },
};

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

  const statusMeta = STATUS_META[ticket.status] || {
    label: ticket.status,
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  const categoryLabel = formatTicketCategoryLabel(ticket.category);

  return (
    <article
      className="task-card task-card-compact"
      role="button"
      tabIndex={0}
      onClick={() => onViewDetail(ticket)}
      onKeyDown={handleKeyDown}
      aria-label={`Xem chi tiết phiếu #${ticket.id} ${ticket.room ? `căn hộ P.${ticket.room.roomNumber}` : 'khu vực chung'}`}
    >
      <div className="task-compact-top">
        <strong className="task-compact-room">
          #{ticket.id} · {ticket.room ? `P.${ticket.room.roomNumber}` : 'Khu vực chung'}
        </strong>
        <span className="task-compact-floor">
          {ticket.room ? `Tầng ${ticket.room.floor ?? '—'}` : 'Tòa nhà'}
        </span>
      </div>
      <div className="flex items-center justify-between gap-2 mt-1.5">
        <span className="text-xs font-semibold text-emerald-800 truncate" title={categoryLabel}>
          {categoryLabel}
        </span>
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border shrink-0 whitespace-nowrap ${statusMeta.badgeClass}`}
        >
          {statusMeta.label}
        </span>
      </div>
      <p className="text-xs text-slate-600 line-clamp-2 mt-1.5 mb-0">
        {ticket.title || ticket.description}
      </p>
      <div className="task-compact-reporter mt-2 pt-1.5 border-t border-slate-100">
        Người báo: <strong>{ticket.resident?.fullName || 'Cư dân'}</strong>
      </div>
    </article>
  );
};
