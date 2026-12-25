import React from 'react';
import { SecureMediaViewer } from '../../components/common';
import { formatTicketCategoryLabel } from '../../constants/ticketCategories';
import {
  ConfirmedMediaAsset,
  MediaResourceType,
  PendingMediaConfirm,
  UploadStage,
  getTicketIncidentMediaUrls,
  validateMediaCandidateFile,
} from '../../utils/mediaUpload';
import { isSafeMediaUrl } from '../../utils/technicianTaskValidation';
import {
  PreviewMediaState,
  TechnicianTicketItem,
  formatTechnicianDateTime,
} from './types';
import { renderRatingStars, renderTicketStatusBadge } from './TechnicianTaskBadges';

// =========================================================================
// 1. MODAL XÁC NHẬN NHẬN VIỆC (ASSIGNED -> IN_PROGRESS)
// =========================================================================

interface AcceptTaskModalProps {
  ticket: TechnicianTicketItem | null;
  submitting: boolean;
  error: string;
  onClose: () => void;
  onConfirm: () => void;
}

export const AcceptTaskModal: React.FC<AcceptTaskModalProps> = ({
  ticket,
  submitting,
  error,
  onClose,
  onConfirm,
}) => {
  if (!ticket) return null;

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="accept-modal-title">
      <div className="modal-card">
        <div className="modal-header">
          <h2 id="accept-modal-title" className="modal-title">
            Xác Nhận Nhận Việc & Bắt Đầu Sửa Chữa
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
        <div className="modal-body">
          <p style={{ margin: 0, fontSize: '0.9375rem', color: '#334155', lineHeight: 1.5 }}>
            Bạn sắp nhận xử lý sự cố <strong>#{ticket.id}</strong> tại{' '}
            <strong>
              {ticket.room ? `Căn hộ P.${ticket.room.roomNumber}` : 'Khu vực chung'}
            </strong>.
          </p>
          <div style={{ background: '#f8fafc', padding: '0.875rem', borderRadius: '0.5rem', border: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: '0.875rem', color: '#64748b' }}>Hạng mục: {formatTicketCategoryLabel(ticket.category)}</div>
            <div style={{ fontSize: '0.9375rem', fontWeight: 600, color: '#0f172a', marginTop: '0.25rem' }}>
              {ticket.title || formatTicketCategoryLabel(ticket.category)}
            </div>
            <div style={{ fontSize: '0.875rem', color: '#475569', marginTop: '0.25rem' }}>
              Mô tả: {ticket.description}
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
            type="button"
            className="btn btn-primary"
            disabled={submitting}
            onClick={onConfirm}
          >
            {submitting ? 'Đang xử lý...' : 'Xác nhận bắt đầu sửa'}
          </button>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 2. MODAL KÊ KHAI VẬT TƯ THAY THẾ (POST /materials)
// =========================================================================

interface MaterialsModalProps {
  ticket: TechnicianTicketItem | null;
  materialsInput: string;
  onChangeInput: (val: string) => void;
  submitting: boolean;
  error: string;
  onClose: () => void;
  onConfirm: () => void;
}

export const MaterialsModal: React.FC<MaterialsModalProps> = ({
  ticket,
  materialsInput,
  onChangeInput,
  submitting,
  error,
  onClose,
  onConfirm,
}) => {
  if (!ticket) return null;

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="materials-modal-title">
      <div className="modal-card">
        <div className="modal-header">
          <h2 id="materials-modal-title" className="modal-title">
            Kê Khai Vật Tư Thay Thế #{ticket.id}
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
        <div className="modal-body">
          <p style={{ margin: 0, fontSize: '0.875rem', color: '#64748b' }}>
            Kê khai chính xác danh mục linh kiện, vật tư đã sử dụng để làm căn cứ quyết toán và minh bạch với cư dân.
          </p>

          <div>
            <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, color: '#0f172a', marginBottom: '0.375rem' }}>
              Danh mục vật tư thay thế:
            </label>
            <textarea
              className="form-input"
              style={{ minHeight: '120px', resize: 'vertical', fontFamily: 'inherit' }}
              placeholder={'Ví dụ:\n- 01 bóng đèn LED Rạng Đông 18W\n- 02 cút nối ống nước phi 21\n- 01 cuộn băng tan'}
              value={materialsInput}
              onChange={(e) => onChangeInput(e.target.value)}
              maxLength={2000}
            />
            <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.25rem', textAlign: 'right' }}>
              {materialsInput.length} / 2000 ký tự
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
            Đóng
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={submitting}
            onClick={onConfirm}
          >
            {submitting ? 'Đang lưu...' : 'Lưu kê khai vật tư'}
          </button>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 3. MODAL BÁO HOÀN THÀNH CÔNG VIỆC + DIRECT SIGNED UPLOAD CLOUDINARY
// =========================================================================

interface CompleteTaskModalProps {
  ticket: TechnicianTicketItem | null;
  materials: string;
  onChangeMaterials: (val: string) => void;
  fileInputRef: React.RefObject<HTMLInputElement>;
  selectedMediaFile: File | null;
  localPreviewUrl: string | null;
  localPreviewType: MediaResourceType;
  uploadStage: UploadStage;
  uploadProgress: number;
  uploadError: string;
  confirmedUploadAsset: ConfirmedMediaAsset | null;
  pendingUploadConfirm: PendingMediaConfirm | null;
  isUploadInProgress: boolean;
  submitting: boolean;
  completeError: string;
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onCancelUpload: () => void;
  onRetryUpload: () => void;
  onClose: () => void;
  onConfirm: () => void;
}

export const CompleteTaskModal: React.FC<CompleteTaskModalProps> = ({
  ticket,
  materials,
  onChangeMaterials,
  fileInputRef,
  selectedMediaFile,
  localPreviewUrl,
  localPreviewType,
  uploadStage,
  uploadProgress,
  uploadError,
  confirmedUploadAsset,
  pendingUploadConfirm,
  isUploadInProgress,
  submitting,
  completeError,
  onFileChange,
  onCancelUpload,
  onRetryUpload,
  onClose,
  onConfirm,
}) => {
  if (!ticket) return null;

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="complete-modal-title">
      <div className="modal-card">
        <div className="modal-header">
          <h2 id="complete-modal-title" className="modal-title">
            Báo Hoàn Thành Công Việc #{ticket.id}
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
        <div className="modal-body">
          <p style={{ margin: 0, fontSize: '0.9375rem', color: '#334155', lineHeight: 1.5 }}>
            Bạn xác nhận đã xử lý xong sự cố tại{' '}
            <strong>
              {ticket.room ? `Căn hộ P.${ticket.room.roomNumber}` : 'Khu vực chung'}
            </strong>. Phiếu sẽ được chuyển sang trạng thái <strong>Chờ nghiệm thu</strong>.
          </p>

          <div>
            <label
              htmlFor="complete-materials-input"
              style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, color: '#0f172a', marginBottom: '0.375rem' }}
            >
              Rà soát danh mục vật tư thay thế (nếu có):
            </label>
            <textarea
              id="complete-materials-input"
              className="form-input"
              style={{ minHeight: '90px', resize: 'vertical', fontFamily: 'inherit' }}
              placeholder="Ghi rõ danh mục linh kiện đã dùng (nếu chưa kê khai trước đó)..."
              value={materials}
              onChange={(e) => onChangeMaterials(e.target.value)}
              disabled={submitting}
              maxLength={2000}
            />
          </div>

          <div>
            <label
              htmlFor="complete-media-file-input"
              style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, color: '#0f172a', marginBottom: '0.375rem' }}
            >
              Tải ảnh / video nghiệm thu trực tiếp (tùy chọn):
            </label>

            {isSafeMediaUrl(ticket.completedMediaUrl) && !selectedMediaFile && (
              <div style={{ marginBottom: '0.75rem', padding: '0.625rem', background: '#f8fafc', borderRadius: '0.5rem', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', marginBottom: '0.375rem' }}>
                  Tệp nghiệm thu hiện đang lưu trên phiếu (có thể chọn tệp mới để thay thế):
                </div>
                <SecureMediaViewer
                  mediaUrl={ticket.completedMediaUrl!}
                  alt={`Ảnh nghiệm thu hiện có #${ticket.id}`}
                  compact
                />
              </div>
            )}

            <input
              ref={fileInputRef}
              id="complete-media-file-input"
              type="file"
              accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime"
              disabled={submitting || isUploadInProgress}
              onChange={onFileChange}
              style={{
                width: '100%',
                padding: '0.5rem',
                border: '1px dashed #94a3b8',
                borderRadius: '0.5rem',
                backgroundColor: '#f8fafc',
                fontSize: '0.875rem',
                minHeight: '44px',
                boxSizing: 'border-box',
              }}
            />
            <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.375rem' }}>
              Hỗ trợ ảnh JPG, PNG, WebP (tối đa 5 MB) hoặc video MP4, MOV (tối đa 20 MB). Tệp sẽ được tải trực tiếp lên Cloudinary qua chữ ký bảo mật và xác nhận với máy chủ trước khi hoàn thành.
            </div>

            {selectedMediaFile && (
              <div
                style={{
                  marginTop: '0.75rem',
                  padding: '0.75rem',
                  borderRadius: '0.5rem',
                  border: `1px solid ${
                    uploadStage === 'error'
                      ? '#fecaca'
                      : uploadStage === 'confirmed'
                        ? '#a7f3d0'
                        : '#cbd5e1'
                  }`,
                  backgroundColor:
                    uploadStage === 'error'
                      ? '#fef2f2'
                      : uploadStage === 'confirmed'
                        ? '#ecfdf5'
                        : '#f8fafc',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: '#0f172a' }}>
                    {selectedMediaFile.name} ({(selectedMediaFile.size / (1024 * 1024)).toFixed(2)} MB)
                  </div>
                  <button
                    type="button"
                    onClick={onCancelUpload}
                    disabled={submitting}
                    style={{
                      minHeight: '36px',
                      padding: '0.25rem 0.625rem',
                      borderRadius: '0.375rem',
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      color: '#475569',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {isUploadInProgress ? 'Hủy tải' : 'Xóa tệp'}
                  </button>
                </div>

                {localPreviewUrl && (
                  <div style={{ maxHeight: '160px', overflow: 'hidden', borderRadius: '0.375rem', background: '#0f172a', display: 'flex', justifyContent: 'center' }}>
                    {localPreviewType === 'video' ? (
                      <video src={localPreviewUrl} controls style={{ maxWidth: '100%', maxHeight: '160px' }} />
                    ) : (
                      <img src={localPreviewUrl} alt="Xem trước tệp nghiệm thu" style={{ maxWidth: '100%', maxHeight: '160px', objectFit: 'contain' }} />
                    )}
                  </div>
                )}

                {isUploadInProgress && (
                  <div role="status" aria-live="polite">
                    <div style={{ fontSize: '0.8125rem', color: '#0369a1', fontWeight: 600, marginBottom: '0.25rem' }}>
                      {uploadStage === 'signing' && 'Đang xin chữ ký tải lên từ máy chủ...'}
                      {uploadStage === 'uploading' && `Đang tải trực tiếp lên Cloudinary... ${uploadProgress}%`}
                      {uploadStage === 'confirming' && 'Đang kiểm duyệt & xác nhận tài sản với máy chủ...'}
                    </div>
                    <div style={{ width: '100%', height: '8px', background: '#e2e8f0', borderRadius: '9999px', overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${uploadStage === 'confirming' ? 100 : uploadProgress}%`,
                          height: '100%',
                          background: '#0284c7',
                          transition: 'width 0.2s ease',
                        }}
                      />
                    </div>
                  </div>
                )}

                {uploadStage === 'confirmed' && confirmedUploadAsset && (
                  <div style={{ fontSize: '0.8125rem', color: '#047857', fontWeight: 600 }}>
                    Đã tải lên và xác nhận thành công ({confirmedUploadAsset.format.toUpperCase()},{' '}
                    {(confirmedUploadAsset.bytes / 1024).toFixed(0)} KB). Sẵn sàng gửi nghiệm thu.
                  </div>
                )}

                {uploadStage === 'error' && uploadError && (
                  <div role="alert" style={{ display: 'flex', flexDirection: 'column', gap: '0.375rem' }}>
                    <div style={{ fontSize: '0.8125rem', color: '#991b1b', fontWeight: 600 }}>
                      {uploadError}
                    </div>
                    {validateMediaCandidateFile(selectedMediaFile).isValid && (
                      <div>
                        <button
                          type="button"
                          onClick={onRetryUpload}
                          disabled={submitting}
                          style={{
                            minHeight: '36px',
                            padding: '0.25rem 0.75rem',
                            borderRadius: '0.375rem',
                            border: '1px solid #fca5a5',
                            background: '#ffffff',
                            color: '#991b1b',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          {pendingUploadConfirm ? 'Thử xác nhận lại' : 'Thử tải lên lại'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {completeError && (
            <div role="alert" style={{ padding: '0.75rem', background: '#fee2e2', color: '#991b1b', borderRadius: '0.375rem', fontSize: '0.875rem' }}>
              {completeError}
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
            type="button"
            className="btn btn-success"
            disabled={submitting || isUploadInProgress || uploadStage === 'error'}
            onClick={onConfirm}
          >
            {submitting ? 'Đang cập nhật...' : 'Xác nhận hoàn thành'}
          </button>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 4. MODAL XEM CHI TIẾT ĐẦY ĐỦ CỦA PHIẾU SỰ CỐ
// =========================================================================

interface TicketDetailModalProps {
  ticket: TechnicianTicketItem | null;
  onClose: () => void;
  onAccept: (ticket: TechnicianTicketItem) => void;
  onOpenMaterials: (ticket: TechnicianTicketItem) => void;
  onOpenComplete: (ticket: TechnicianTicketItem) => void;
  onPreviewMedia: (media: PreviewMediaState) => void;
}

export const TicketDetailModal: React.FC<TicketDetailModalProps> = ({
  ticket,
  onClose,
  onAccept,
  onOpenMaterials,
  onOpenComplete,
  onPreviewMedia,
}) => {
  if (!ticket) return null;
  const incidentMediaUrls = getTicketIncidentMediaUrls(ticket);

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="detail-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card" style={{ maxWidth: '640px' }}>
        <div className="modal-header">
          <h2 id="detail-modal-title" className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span>Hồ Sơ Sự Cố Kỹ Thuật #{ticket.id}</span>
            {ticket.isDuplicate && (
              <span
                style={{
                  fontSize: '0.75rem',
                  padding: '0.125rem 0.5rem',
                  background: '#fee2e2',
                  color: '#991b1b',
                  borderRadius: '0.25rem',
                  fontWeight: 600,
                }}
                title="Hệ thống phát hiện có phiếu tương tự trong 24h"
              >
                Trùng 24h
              </span>
            )}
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
            <span className="task-category-tag">Phân loại: {formatTicketCategoryLabel(ticket.category)}</span>
            {renderTicketStatusBadge(ticket.status)}
          </div>

          <div>
            <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.25rem', color: '#0f172a' }}>
              {ticket.title || formatTicketCategoryLabel(ticket.category)}
            </h3>
            <p style={{ margin: 0, fontSize: '0.9375rem', color: '#334155', lineHeight: 1.5 }}>
              {ticket.description}
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', background: '#f8fafc', padding: '1rem', borderRadius: '0.5rem', border: '1px solid #e2e8f0' }}>
            <div>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Vị trí / Căn hộ</div>
              <div style={{ fontSize: '0.9375rem', fontWeight: 600, color: '#0f172a' }}>
                {ticket.room ? `P.${ticket.room.roomNumber} (Tầng ${ticket.room.floor || '?'})` : 'Khu vực chung'}
              </div>
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Người gửi báo hỏng</div>
              <div style={{ fontSize: '0.9375rem', fontWeight: 600, color: '#0f172a' }}>
                {ticket.resident?.fullName || 'Cư dân'}
              </div>
              {ticket.resident?.phone && (
                <a href={`tel:${ticket.resident.phone}`} style={{ fontSize: '0.8125rem', color: '#0284c7' }}>
                  {ticket.resident.phone}
                </a>
              )}
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Thời gian tạo</div>
              <div style={{ fontSize: '0.875rem', color: '#334155' }}>
                {formatTechnicianDateTime(ticket.createdAt)}
              </div>
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Cập nhật lần cuối</div>
              <div style={{ fontSize: '0.875rem', color: '#334155' }}>
                {formatTechnicianDateTime(ticket.updatedAt)}
              </div>
            </div>
          </div>

          {ticket.materials && (
            <div className="task-materials-box">
              <div className="task-materials-title">
                <span></span>
                <span>Danh mục vật tư thay thế:</span>
              </div>
              <p className="task-materials-content">{ticket.materials}</p>
            </div>
          )}

          {incidentMediaUrls.length > 0 && (
            <div>
              <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: '#475569', marginBottom: '0.375rem' }}>
                {incidentMediaUrls.length > 1
                  ? `Ảnh hiện trạng sự cố do cư dân gửi (${incidentMediaUrls.length} ảnh):`
                  : 'Ảnh hiện trạng sự cố do cư dân gửi:'}
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns:
                    incidentMediaUrls.length > 1 ? 'repeat(auto-fill, minmax(180px, 1fr))' : '1fr',
                  gap: '0.5rem',
                }}
              >
                {incidentMediaUrls.map((url, idx) => (
                  <SecureMediaViewer
                    key={`${ticket.id}-detail-media-${idx}-${url}`}
                    mediaUrl={url}
                    alt={`Hiện trạng sự cố #${ticket.id} (${idx + 1}/${incidentMediaUrls.length})`}
                    onOpenPreview={(resolvedUrl, resourceType) =>
                      onPreviewMedia({
                        url: resolvedUrl,
                        resourceType,
                        title: `Ảnh hiện trạng sự cố #${ticket.id} (${idx + 1}/${incidentMediaUrls.length})`,
                      })
                    }
                  />
                ))}
              </div>
            </div>
          )}

          {isSafeMediaUrl(ticket.completedMediaUrl) && (
            <div>
              <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: '#047857', marginBottom: '0.375rem' }}>
                Tệp nghiệm thu sau sửa chữa:
              </div>
              <SecureMediaViewer
                mediaUrl={ticket.completedMediaUrl!}
                alt={`Nghiệm thu sửa chữa #${ticket.id}`}
                onOpenPreview={(resolvedUrl, resourceType) =>
                  onPreviewMedia({
                    url: resolvedUrl,
                    resourceType,
                    title: `Tệp nghiệm thu sửa chữa #${ticket.id}`,
                  })
                }
              />
            </div>
          )}

          {ticket.rating && (
            <div className="task-rating-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                <span style={{ fontSize: '0.875rem', fontWeight: 600, color: '#0f172a' }}>
                  Đánh giá nghiệm thu:
                </span>
                {renderRatingStars(ticket.rating)}
              </div>
              {ticket.ratingComment && (
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#334155' }}>
                  "{ticket.ratingComment}"
                </p>
              )}
            </div>
          )}

          {ticket.status === 'COMPLETED' && (
            <div
              style={{
                width: '100%',
                fontSize: '0.8125rem',
                color: '#047857',
                fontWeight: 600,
                textAlign: 'center',
                padding: '0.5rem 0.75rem',
                backgroundColor: '#ecfdf5',
                borderRadius: '0.375rem',
              }}
            >
              Đã báo xong việc. Đang chờ cư dân nghiệm thu chất lượng.
            </div>
          )}

          {ticket.status === 'CLOSED' && (
            <div
              style={{
                width: '100%',
                fontSize: '0.875rem',
                color: '#475569',
                fontWeight: 600,
                textAlign: 'center',
                padding: '0.5rem 0.75rem',
                backgroundColor: '#f1f5f9',
                borderRadius: '0.375rem',
              }}
            >
              Phiếu đã đóng hoàn tất và lưu trữ hồ sơ.
            </div>
          )}
        </div>
        <div className="modal-footer" style={{ flexWrap: 'wrap' }}>
          {ticket.status === 'ASSIGNED' && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onAccept(ticket)}
            >
              Bắt đầu sửa chữa (Nhận việc)
            </button>
          )}

          {ticket.status === 'IN_PROGRESS' && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onOpenMaterials(ticket)}
              >
                Kê khai vật tư
              </button>
              <button
                type="button"
                className="btn btn-success"
                onClick={() => onOpenComplete(ticket)}
              >
                Báo hoàn thành việc
              </button>
            </>
          )}

          {ticket.status === 'COMPLETED' && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onOpenMaterials(ticket)}
            >
              Cập nhật bổ sung vật tư
            </button>
          )}

          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 5. MODAL XEM PHÓNG TO ẢNH / VIDEO (SAFE MEDIA VIEWER)
// =========================================================================

interface MediaPreviewModalProps {
  previewMedia: PreviewMediaState | null;
  onClose: () => void;
}

export const MediaPreviewModal: React.FC<MediaPreviewModalProps> = ({ previewMedia, onClose }) => {
  if (!previewMedia) return null;

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="preview-modal-title"
      style={{ zIndex: 1100 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card" style={{ maxWidth: 'min(92vw, 1100px)' }}>
        <div className="modal-header">
          <h2 id="preview-modal-title" className="modal-title">
            {previewMedia.title}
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
        <div className="modal-body" style={{ alignItems: 'center' }}>
          {previewMedia.resourceType === 'video' ? (
            <video
              src={previewMedia.url}
              controls
              autoPlay={false}
              style={{
                maxWidth: '100%',
                maxHeight: '80vh',
                borderRadius: '0.5rem',
                border: '1px solid #e2e8f0',
                backgroundColor: '#0f172a',
              }}
            />
          ) : (
            <img
              src={previewMedia.url}
              alt={previewMedia.title}
              style={{
                maxWidth: '100%',
                maxHeight: '80vh',
                objectFit: 'contain',
                borderRadius: '0.5rem',
                border: '1px solid #e2e8f0',
              }}
            />
          )}
        </div>
        <div className="modal-footer">
          <a
            href={previewMedia.url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-secondary"
          >
            Mở trong thẻ mới
          </a>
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
