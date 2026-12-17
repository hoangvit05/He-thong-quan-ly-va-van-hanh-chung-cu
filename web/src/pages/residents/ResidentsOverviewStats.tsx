import React from 'react';
import { Badge, StatCard } from '../../components/common';

export interface ResidentsStatsSnapshot {
  totalRooms: number | null;
  occupiedRooms: number | null;
  vacantRooms: number | null;
  pendingResidents: number | null;
  approvedResidents: number | null;
}

interface ResidentsOverviewStatsProps {
  stats: ResidentsStatsSnapshot;
  onSelectResidentsTab: () => void;
}

export const ResidentsOverviewStats: React.FC<ResidentsOverviewStatsProps> = ({
  stats,
  onSelectResidentsTab,
}) => {
  const occupancyPercent =
    stats.totalRooms && stats.totalRooms > 0
      ? Math.round(((stats.occupiedRooms || 0) / stats.totalRooms) * 100)
      : 0;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <StatCard
        title="Tổng số căn hộ"
        value={stats.totalRooms ?? '-'}
        subtitle={`Phòng trống: ${stats.vacantRooms ?? 0} căn`}
        colorScheme="indigo"
        badge={<Badge variant="primary">{occupancyPercent}% đã ở</Badge>}
      />
      <StatCard
        title="Căn hộ đang ở"
        value={stats.occupiedRooms ?? '-'}
        subtitle="Đang sinh sống thực tế"
        colorScheme="emerald"
        badge={<Badge variant="success">Hoạt động</Badge>}
      />
      <StatCard
        title="Căn hộ bảo trì"
        value={
          stats.totalRooms !== null && stats.occupiedRooms !== null && stats.vacantRooms !== null
            ? Math.max(0, stats.totalRooms - stats.occupiedRooms - stats.vacantRooms)
            : '-'
        }
        subtitle="Tạm ngưng đón cư dân"
        colorScheme="amber"
        badge={<Badge variant="warning">Bảo trì</Badge>}
      />
      <StatCard
        title="Cư dân chờ duyệt"
        value={stats.pendingResidents ?? '-'}
        subtitle={`Đã duyệt: ${stats.approvedResidents ?? 0} người`}
        colorScheme={stats.pendingResidents && stats.pendingResidents > 0 ? 'rose' : 'emerald'}
        badge={
          stats.pendingResidents && stats.pendingResidents > 0 ? (
            <Badge variant="danger" dot>Cần xử lý</Badge>
          ) : (
            <Badge variant="success">Đã duyệt hết</Badge>
          )
        }
        onClick={onSelectResidentsTab}
      />
    </div>
  );
};
