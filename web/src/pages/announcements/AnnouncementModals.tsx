import React from 'react';
import { NotificationItem, RoomOption, TECHNICIAN_NOTIFICATION_TARGET } from './types';

// =========================================================================
// 1. MODAL SOẠN & PHÁT HÀNH THÔNG BÁO MỚI
// =========================================================================

interface CreateAnnouncementModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  title: string;
  onChangeTitle: (value: string) => void;
  scope: 'ALL' | 'ROOM' | 'TECHNICIAN';
  onChangeScope: (value: 'ALL' | 'ROOM' | 'TECHNICIAN') => void;
  targetRoom: string;
  onChangeTargetRoom: (value: string) => void;
  content: string;
  onChangeContent: (value: string) => void;
  availableRooms: RoomOption[];
  roomsTruncationWarning: string;
  submitting: boolean;
  error: string;
}

export const CreateAnnouncementModal: React.FC<CreateAnnouncementModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  title,
  onChangeTitle,
  scope,
  onChangeScope,
  targetRoom,
  onChangeTargetRoom,
  content,
  onChangeContent,
  availableRooms,
  roomsTruncationWarning,
  submitting,
  error,
}) => {
  if (!isOpen) return null;

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="create-modal-title">
      <div className="modal-card">
        <div className="modal-header">
          <h2 id="create-modal-title" className="modal-title">
            Soạn & Phát Hành Thông Báo Mới
          </h2>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            disabled={submitting}
            aria-label="Đóng cửa sổ"
          >
            ×
          </button>
        </div>
        <form onSubmit={onSubmit}>
          <div className="modal-body">
            <div>
              <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, color: '#0f172a', marginBottom: '0.375rem' }}>
                Tiêu đề thông báo: *
              </label>
              <input
                type="text"
                className="form-input"
                placeholder="Ví dụ: Lịch bảo dưỡng định kỳ hệ thống thang máy Tháp A..."
                value={title}
                onChange={(e) => onChangeTitle(e.target.value)}
                maxLength={200}
                required
              />
              <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.25rem', textAlign: 'right' }}>
                {title.length} / 200 ký tự (Tối thiểu 3 ký tự)
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, color: '#0f172a', marginBottom: '0.375rem' }}>
                Phạm vi người nhận: *
              </label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', marginTop: '0.25rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', fontSize: '0.9375rem', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="scope"
                    checked={scope === 'ALL'}
                    onChange={() => onChangeScope('ALL')}
                  />
                  Toàn bộ cư dân tòa nhà
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', fontSize: '0.9375rem', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="scope"
                    checked={scope === 'ROOM'}
                    onChange={() => onChangeScope('ROOM')}
                  />
                  Gửi riêng 1 căn hộ cụ thể
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', fontSize: '0.9375rem', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="scope"
                    checked={scope === 'TECHNICIAN'}
                    onChange={() => onChangeScope('TECHNICIAN')}
                  />
                  Gửi riêng Ban Kỹ Thuật (BKT)
                </label>
              </div>
            </div>

            {scope === 'ROOM' && (
              <div>
                <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, color: '#0f172a', marginBottom: '0.375rem' }}>
                  Chọn hoặc nhập số căn hộ: *
                </label>
                {roomsTruncationWarning && (
                  <p role="status" style={{ fontSize: '0.75rem', color: '#92400e', marginBottom: '0.375rem' }}>
                    {roomsTruncationWarning}
                  </p>
                )}
                {availableRooms.length > 0 ? (
                  <select
                    className="form-select"
                    value={targetRoom}
                    onChange={(e) => onChangeTargetRoom(e.target.value)}
                    required
                  >
                    <option value="">-- Chọn căn hộ đích --</option>
                    {availableRooms.map((r) => (
                      <option key={r.id} value={r.roomNumber}>
                        Phòng {r.roomNumber} {r.floor ? `(Tầng ${r.floor})` : ''}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Nhập chính xác số phòng, ví dụ: 101, A-302..."
                    value={targetRoom}
                    onChange={(e) => onChangeTargetRoom(e.target.value)}
                    required
                  />
                )}
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, color: '#0f172a', marginBottom: '0.375rem' }}>
                Nội dung thông báo chi tiết: *
              </label>
              <textarea
                className="form-textarea"
                style={{ minHeight: '140px', resize: 'vertical', fontFamily: 'inherit' }}
                placeholder={
                  scope === 'TECHNICIAN'
                    ? 'Nhập nội dung thông báo chỉ đạo, lịch trực hoặc lưu ý dành riêng cho Ban Kỹ Thuật...'
                    : 'Nhập nội dung thông báo đầy đủ, rõ ràng cho cư dân...'
                }
                value={content}
                onChange={(e) => onChangeContent(e.target.value)}
                maxLength={5000}
                required
              />
              <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.25rem', textAlign: 'right' }}>
                {content.length} / 5000 ký tự (Tối thiểu 5 ký tự)
              </div>
            </div>

            {error && (
              <div style={{ padding: '0.75rem', background: '#fee2e2', color: '#991b1b', borderRadius: '0.375rem', fontSize: '0.875rem' }}>
                {error}
              </div>
            )}
          </div>
          <div className="modal-footer">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={submitting}
              onClick={onClose}
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? 'Đang phát hành...' : 'Xác nhận phát thông báo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// =========================================================================
// 2. MODAL XEM NỘI DUNG CHI TIẾT THÔNG BÁO
// =========================================================================

interface AnnouncementDetailModalProps {
  item: NotificationItem | null;
  formatDateTime: (iso?: string | null) => string;
  onClose: () => void;
}

export const AnnouncementDetailModal: React.FC<AnnouncementDetailModalProps> = ({
  item,
  formatDateTime,
  onClose,
}) => {
  if (!item) return null;

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="detail-modal-title">
      <div className="modal-card">
        <div className="modal-header">
          <h2 id="detail-modal-title" className="modal-title">
            Chi Tiết Thông Báo Tòa Nhà
          </h2>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Đóng cửa sổ"
          >
            ×
          </button>
        </div>
        <div className="modal-body">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              {item.targetRoom === TECHNICIAN_NOTIFICATION_TARGET ? (
                <span className="scope-badge badge-tech">
                  Gửi riêng: Ban Kỹ Thuật (BKT)
                </span>
              ) : item.targetRoom ? (
                <span className="scope-badge badge-room">
                  Gửi riêng: Căn hộ P.{item.targetRoom}
                </span>
              ) : (
                <span className="scope-badge badge-general">
                  Thông báo chung toàn tòa nhà
                </span>
              )}
            </div>
            <div style={{ fontSize: '0.875rem', color: '#64748b' }}>
              {formatDateTime(item.createdAt)}
            </div>
          </div>

          <div>
            <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.25rem', color: '#0f172a' }}>
              {item.title}
            </h3>
            <div
              style={{
                padding: '1rem',
                backgroundColor: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '0.5rem',
                whiteSpace: 'pre-wrap',
                lineHeight: 1.6,
                fontSize: '0.9375rem',
                color: '#334155',
              }}
            >
              {item.content}
            </div>
          </div>

          <div style={{ fontSize: '0.875rem', color: '#64748b', marginTop: '0.5rem' }}>
            Người phát hành: <strong>{item.author?.fullName || item.author?.username || 'Ban Quản Lý'}</strong>
          </div>
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-primary"
            onClick={onClose}
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
