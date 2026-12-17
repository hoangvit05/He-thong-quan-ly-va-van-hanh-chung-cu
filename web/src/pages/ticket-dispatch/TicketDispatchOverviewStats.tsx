import React from 'react';
import { StatCard } from '../../components/common';

export interface TicketDispatchStatsSnapshot {
  total: number | null;
  pending: number | null;
  assigned: number | null;
  inProgress: number | null;
  completed: number | null;
  closed: number | null;
  duplicates: number | null;
}

interface TicketDispatchOverviewStatsProps {
  stats: TicketDispatchStatsSnapshot;
}

export const TicketDispatchOverviewStats: React.FC<TicketDispatchOverviewStatsProps> = ({ stats }) => {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
        gap: '0.75rem',
      }}
    >
      <StatCard title="Tổng số phiếu" value={stats.total !== null ? stats.total : '-'} colorScheme="slate" />
      <StatCard title="Chờ tiếp nhận" value={stats.pending !== null ? stats.pending : '-'} colorScheme="amber" />
      <StatCard title="Đã phân công" value={stats.assigned !== null ? stats.assigned : '-'} colorScheme="indigo" />
      <StatCard title="Đang xử lý" value={stats.inProgress !== null ? stats.inProgress : '-'} colorScheme="indigo" />
      <StatCard title="Chờ nghiệm thu" value={stats.completed !== null ? stats.completed : '-'} colorScheme="emerald" />
      <StatCard title="Đã hoàn tất" value={stats.closed !== null ? stats.closed : '-'} colorScheme="slate" />
      <StatCard title="Trùng lặp 24h" value={stats.duplicates !== null ? stats.duplicates : '-'} colorScheme="rose" />
    </div>
  );
};
