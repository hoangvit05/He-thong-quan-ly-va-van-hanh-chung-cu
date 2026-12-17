import React from 'react';
import { Button, Card } from '../../components/common';
import { RoomOption } from './types';

interface BillingFilterBarProps {
  monthFilter: string;
  setMonthFilter: (v: string) => void;
  roomFilter: string;
  setRoomFilter: (v: string) => void;
  statusFilter: string;
  setStatusFilter: (v: string) => void;
  availableRooms: RoomOption[];
  onResetFilters: () => void;
}

export const BillingFilterBar: React.FC<BillingFilterBarProps> = ({
  monthFilter,
  setMonthFilter,
  roomFilter,
  setRoomFilter,
  statusFilter,
  setStatusFilter,
  availableRooms,
  onResetFilters,
}) => {
  return (
    <Card>
      <div style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: '0.75rem',
            alignItems: 'flex-end',
          }}
        >
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
              Kỳ hóa đơn (tháng)
            </label>
            <input
              type="month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              style={{
                width: '100%',
                padding: '0.5rem 0.75rem',
                fontSize: '0.875rem',
                borderRadius: '0.375rem',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                boxSizing: 'border-box',
              }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
              Căn hộ
            </label>
            <select
              value={roomFilter}
              onChange={(e) => setRoomFilter(e.target.value)}
              style={{
                width: '100%',
                padding: '0.5rem 0.75rem',
                fontSize: '0.875rem',
                borderRadius: '0.375rem',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                boxSizing: 'border-box',
              }}
            >
              <option value="">Tất cả căn hộ</option>
              {availableRooms.map((r) => (
                <option key={r.id} value={String(r.id)}>
                  Phòng {r.roomNumber} (Tầng {r.floor})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
              Trạng thái thanh toán
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{
                width: '100%',
                padding: '0.5rem 0.75rem',
                fontSize: '0.875rem',
                borderRadius: '0.375rem',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                boxSizing: 'border-box',
              }}
            >
              <option value="">Tất cả trạng thái</option>
              <option value="UNPAID">Chưa thanh toán (UNPAID)</option>
              <option value="PARTIALLY_PAID">Thanh toán một phần (PARTIALLY_PAID)</option>
              <option value="PAID">Đã thanh toán đầy đủ (PAID)</option>
            </select>
          </div>
        </div>

        {(monthFilter || roomFilter || statusFilter) && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '0.5rem' }}>
            <Button variant="ghost" size="sm" onClick={onResetFilters}>
              ✕ Xóa bộ lọc
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
};
