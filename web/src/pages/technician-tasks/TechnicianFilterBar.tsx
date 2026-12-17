import React from 'react';
import { CATEGORY_OPTIONS, StatusFilterType, TaskOverviewStats } from './types';

interface TechnicianFilterBarProps {
  stats: TaskOverviewStats;
  statusFilter: StatusFilterType;
  setStatusFilter: (status: StatusFilterType) => void;
  searchInput: string;
  setSearchInput: (v: string) => void;
  categoryFilter: string;
  setCategoryFilter: (v: string) => void;
  onRefresh: () => void;
}

export const TechnicianFilterBar: React.FC<TechnicianFilterBarProps> = ({
  stats,
  statusFilter,
  setStatusFilter,
  searchInput,
  setSearchInput,
  categoryFilter,
  setCategoryFilter,
  onRefresh,
}) => {
  return (
    <section className="tech-controls-card">
      <div className="status-pills-row" role="tablist" aria-label="Lọc theo trạng thái sự cố">
        <button
          type="button"
          className={`status-pill-btn ${statusFilter === 'ALL' ? 'status-pill-btn-active' : ''}`}
          onClick={() => setStatusFilter('ALL')}
        >
          Tất cả ({stats.total})
        </button>
        <button
          type="button"
          className={`status-pill-btn ${statusFilter === 'ASSIGNED' ? 'status-pill-btn-active' : ''}`}
          onClick={() => setStatusFilter('ASSIGNED')}
        >
          <span className="badge-dot dot-assigned" /> Chờ nhận việc ({stats.assigned})
        </button>
        <button
          type="button"
          className={`status-pill-btn ${statusFilter === 'IN_PROGRESS' ? 'status-pill-btn-active' : ''}`}
          onClick={() => setStatusFilter('IN_PROGRESS')}
        >
          <span className="badge-dot dot-in-progress" /> Đang sửa chữa ({stats.inProgress})
        </button>
        <button
          type="button"
          className={`status-pill-btn ${statusFilter === 'COMPLETED' ? 'status-pill-btn-active' : ''}`}
          onClick={() => setStatusFilter('COMPLETED')}
        >
          <span className="badge-dot dot-completed" /> Chờ nghiệm thu ({stats.completed})
        </button>
        <button
          type="button"
          className={`status-pill-btn ${statusFilter === 'CLOSED' ? 'status-pill-btn-active' : ''}`}
          onClick={() => setStatusFilter('CLOSED')}
        >
          <span className="badge-dot dot-closed" /> Đã đóng ({stats.closed})
        </button>
      </div>

      <div className="filter-inputs-row">
        <input
          type="text"
          className="form-input"
          placeholder="🔍 Tìm theo số phòng, tiêu đề hoặc nội dung sự cố..."
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
        />

        <select
          className="form-select"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Lọc theo phân loại sự cố"
        >
          {CATEGORY_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          className="refresh-btn"
          onClick={onRefresh}
          title="Làm mới danh sách công việc"
        >
          🔄 Tải lại dữ liệu
        </button>
      </div>
    </section>
  );
};
