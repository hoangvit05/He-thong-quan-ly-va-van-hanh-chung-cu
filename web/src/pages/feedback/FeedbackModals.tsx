import React from 'react';
import { FeedbackItem } from './types';

// =========================================================================
// 1. MODAL SOẠN & GỬI CÂU TRẢ LỜI PHẢN HỒI (POST /reply)
// =========================================================================

interface FeedbackReplyModalProps {
  feedback: FeedbackItem | null;
  replyContent: string;
  onChangeReplyContent: (value: string) => void;
  replyIsResolved: boolean;
  onChangeReplyIsResolved: (value: boolean) => void;
  submitting: boolean;
  error: string;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const FeedbackReplyModal: React.FC<FeedbackReplyModalProps> = ({
  feedback,
  replyContent,
  onChangeReplyContent,
  replyIsResolved,
  onChangeReplyIsResolved,
  submitting,
  error,
  onClose,
  onSubmit,
}) => {
  if (!feedback) return null;

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="reply-modal-title">
      <div className="modal-card">
        <div className="modal-header">
          <h2 id="reply-modal-title" className="modal-title">
            Phản Hồi Phản Ánh #{feedback.id}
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
            <div style={{ background: '#f8fafc', padding: '0.875rem', borderRadius: '0.5rem', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                Người gửi: <strong>{feedback.resident?.fullName || 'Cư dân'}</strong> •{' '}
                {feedback.room ? `Phòng ${feedback.room.roomNumber}` : 'Khu vực chung'}
              </div>
              <div style={{ fontSize: '0.9375rem', fontWeight: 600, color: '#0f172a', marginTop: '0.25rem' }}>
                {feedback.title}
              </div>
              <div style={{ fontSize: '0.875rem', color: '#334155', marginTop: '0.25rem', whiteSpace: 'pre-wrap' }}>
                {feedback.content}
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, color: '#0f172a', marginBottom: '0.375rem' }}>
                Nội dung câu trả lời từ Ban Quản Lý: *
              </label>
              <textarea
                className="form-textarea"
                style={{ minHeight: '120px', resize: 'vertical', fontFamily: 'inherit' }}
                placeholder="Nhập nội dung giải đáp, giải quyết hoặc tiếp thu ý kiến của cư dân..."
                value={replyContent}
                onChange={(e) => onChangeReplyContent(e.target.value)}
                maxLength={2000}
                required
              />
              <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.25rem', textAlign: 'right' }}>
                {replyContent.length} / 2000 ký tự (Tối thiểu 2 ký tự)
              </div>
            </div>

            <div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.9375rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={replyIsResolved}
                  onChange={(e) => onChangeReplyIsResolved(e.target.checked)}
                />
                <span>Đánh dấu phản ánh này đã được giải quyết xong</span>
              </label>
            </div>

            {error && (
              <div style={{ padding: '0.75rem', background: '#fee2e2', color: '#991b1b', borderRadius: '0.375rem', fontSize: '0.875rem' }}>
                ⚠️ {error}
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
              {submitting ? 'Đang gửi...' : 'Gửi phản hồi cho cư dân'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// =========================================================================
// 2. MODAL XEM CHI TIẾT ĐẦY ĐỦ CỦA PHẢN ÁNH
// =========================================================================

interface FeedbackDetailModalProps {
  feedback: FeedbackItem | null;
  formatDateTime: (iso?: string | null) => string;
  onClose: () => void;
}

export const FeedbackDetailModal: React.FC<FeedbackDetailModalProps> = ({
  feedback,
  formatDateTime,
  onClose,
}) => {
  if (!feedback) return null;

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="view-modal-title">
      <div className="modal-card">
        <div className="modal-header">
          <h2 id="view-modal-title" className="modal-title">
            Chi Tiết Phản Ánh #{feedback.id}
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
            <span style={{ fontSize: '0.875rem', color: '#64748b' }}>
              Thời gian: {formatDateTime(feedback.createdAt)}
            </span>
            <div>
              {feedback.isResolved ? (
                <span className="status-badge badge-resolved">✓ Đã giải quyết</span>
              ) : (
                <span className="status-badge badge-pending">⏳ Chưa giải quyết</span>
              )}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', background: '#f8fafc', padding: '0.875rem', borderRadius: '0.5rem', border: '1px solid #e2e8f0' }}>
            <div>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Vị trí / Căn hộ</div>
              <div style={{ fontSize: '0.9375rem', fontWeight: 600, color: '#0f172a' }}>
                {feedback.room ? `Phòng ${feedback.room.roomNumber}` : 'Khu vực chung'}
              </div>
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Cư dân phản ánh</div>
              <div style={{ fontSize: '0.9375rem', fontWeight: 600, color: '#0f172a' }}>
                {feedback.resident?.fullName || 'Cư dân'}
              </div>
            </div>
          </div>

          <div>
            <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.25rem', color: '#0f172a' }}>
              {feedback.title}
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
              {feedback.content}
            </div>
          </div>

          {feedback.reply && (
            <div className="fb-reply-box">
              <div className="fb-reply-title">
                <span>💬 Phản hồi của Ban Quản Lý:</span>
                {feedback.repliedAt && (
                  <span style={{ fontSize: '0.75rem', color: '#15803d' }}>
                    {formatDateTime(feedback.repliedAt)}
                  </span>
                )}
              </div>
              <p className="fb-reply-content">{feedback.reply}</p>
            </div>
          )}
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
