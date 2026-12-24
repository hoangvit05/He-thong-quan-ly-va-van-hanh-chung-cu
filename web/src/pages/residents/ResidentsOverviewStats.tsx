import React from 'react';
import { Badge, StatCard } from '../../components/common';

export interface ResidentsStatsSnapshot {
  totalRooms: number | null;
  occupiedRooms: number | null;
  vacantRooms: number | null;
  totalResidents: number | null;
}

interface ResidentsOverviewStatsProps {
  stats: ResidentsStatsSnapshot;
  onSelectResidentsTab: () => void;
}

export const ResidentsOverviewStats: React.FC<ResidentsOverviewStatsProps> = ({
  stats,
  onSelectResidentsTab,
}) => {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <StatCard
        title="Tổng số căn hộ"
        value={stats.totalRooms ?? '-'}
        subtitle={`Phòng trống: ${stats.vacantRooms ?? 0} căn`}
        colorScheme="blue"
        badge={<Badge variant="info">Trống {stats.vacantRooms ?? 0} căn</Badge>}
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
        title="Tổng số cư dân"
        value={stats.totalResidents ?? '-'}
        subtitle="Cư dân trong tòa nhà"
        colorScheme="sky"
        badge={<Badge variant="sky">Cư dân</Badge>}
        onClick={onSelectResidentsTab}
      />
    </div>
  );
};
