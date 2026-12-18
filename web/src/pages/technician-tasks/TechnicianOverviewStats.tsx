import React from 'react';
import { StatusFilterType, TaskOverviewStats } from './types';

interface TechnicianOverviewStatsProps {
  stats: TaskOverviewStats;
  statsLoading: boolean;
  statusFilter: StatusFilterType;
  onSelectStatus: (status: StatusFilterType) => void;
}

export const TechnicianOverviewStats: React.FC<TechnicianOverviewStatsProps> = ({
  stats,
  statsLoading,
  statusFilter,
  onSelectStatus,
}) => {
  return (
    <section className="tech-kpi-grid" aria-label="Thống kê công việc">
      <button
        type="button"
        onClick={() => onSelectStatus('ALL')}
        className={`kpi-card ${statusFilter === 'ALL' ? 'kpi-card-active' : ''}`}
      >
        <div className="kpi-label">
          <span>Tổng số việc được giao</span>
          <span>📋</span>
        </div>
        <div className="kpi-value">{statsLoading ? '...' : stats.total}</div>
        <div className="kpi-subtext">Tất cả sự cố liên kết</div>
      </button>

      <button
        type="button"
        onClick={() => onSelectStatus('ASSIGNED')}
        className={`kpi-card kpi-card-assigned ${statusFilter === 'ASSIGNED' ? 'kpi-card-active' : ''}`}
      >
        <div className="kpi-label">
          <span>Chờ nhận việc</span>
          <span style={{ color: '#d97706' }}>⏳</span>
        </div>
        <div className="kpi-value" style={{ color: '#b45309' }}>
          {statsLoading ? '...' : stats.assigned}
        </div>
        <div className="kpi-subtext">Cần xác nhận bắt đầu sửa</div>
      </button>

      <button
        type="button"
        onClick={() => onSelectStatus('IN_PROGRESS')}
        className={`kpi-card kpi-card-progress ${statusFilter === 'IN_PROGRESS' ? 'kpi-card-active' : ''}`}
      >
        <div className="kpi-label">
          <span>Đang sửa chữa</span>
          <span style={{ color: '#2563eb' }}>🔧</span>
        </div>
        <div className="kpi-value" style={{ color: '#1d4ed8' }}>
          {statsLoading ? '...' : stats.inProgress}
        </div>
        <div className="kpi-subtext">Đang thi công tại căn hộ</div>
      </button>

      <button
        type="button"
        onClick={() => onSelectStatus('COMPLETED')}
        className={`kpi-card kpi-card-completed ${statusFilter === 'COMPLETED' ? 'kpi-card-active' : ''}`}
      >
        <div className="kpi-label">
          <span>Chờ nghiệm thu</span>
          <span style={{ color: '#059669' }}>✅</span>
        </div>
        <div className="kpi-value" style={{ color: '#047857' }}>
          {statsLoading ? '...' : stats.completed}
        </div>
        <div className="kpi-subtext">Chờ cư dân đánh giá</div>
      </button>

      <button
        type="button"
        onClick={() => onSelectStatus('CLOSED')}
        className={`kpi-card kpi-card-closed ${statusFilter === 'CLOSED' ? 'kpi-card-active' : ''}`}
      >
        <div className="kpi-label">
          <span>Đã hoàn tất đóng</span>
          <span style={{ color: '#64748b' }}>🔒</span>
        </div>
        <div className="kpi-value" style={{ color: '#475569' }}>
          {statsLoading ? '...' : stats.closed}
        </div>
        <div className="kpi-subtext">Đã nghiệm thu xong</div>
      </button>
    </section>
  );
};
