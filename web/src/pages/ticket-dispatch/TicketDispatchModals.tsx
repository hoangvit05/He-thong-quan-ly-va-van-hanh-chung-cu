import React, { useState } from 'react';
import {
  AlertBanner,
  Badge,
  Button,
  LoadingSpinner,
  Modal,
  SecureMediaViewer,
} from '../../components/common';
import { formatTicketCategoryLabel } from '../../constants/ticketCategories';
import { getTicketIncidentMediaUrls } from '../../utils/mediaUpload';
import {
  TechnicianUser,
  TicketItem,
  TicketStatusType,
  isSafeMediaUrl,
} from './types';

// =========================================================================
// 1. MODAL PHÂN CÔNG THỢ KỸ THUẬT (TECHNICIAN ASSIGNMENT)
// =========================================================================

interface AssignTechnicianModalProps {
  isOpen: boolean;
  ticket: TicketItem | null;
  technicians: TechnicianUser[];
  loadingTechnicians: boolean;
  selectedTechnicianId: string;
  onChangeTechnicianId: (id: string) => void;
  submitting: boolean;
  success: string;
  error: string;
  onClose: () => void;
  onConfirm: () => void;
}

export const AssignTechnicianModal: React.FC<AssignTechnicianModalProps> = ({
  isOpen,
  ticket,
  technicians,
  loadingTechnicians,
  selectedTechnicianId,
  onChangeTechnicianId,
  submitting,
  success,
  error,
  onClose,
  onConfirm,
}) => {
  if (!isOpen || !ticket) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title={`Phân Công Thợ - Phiếu #${ticket.id}`}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {success && <AlertBanner type="success" message={success} />}
        {error && <AlertBanner type="error" message={error} />}

        <div
          style={{
            padding: '0.75rem',
            borderRadius: '0.5rem',
            backgroundColor: 'var(--bg-muted, #f8fafc)',
            border: '1px solid var(--border-color)',
            fontSize: '0.875rem',
          }}
        >
          <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
            Hạng mục: {formatTicketCategoryLabel(ticket.category)}
          </div>
          <div style={{ color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
            Căn hộ:{' '}
            {ticket.room?.roomNumber ? `Phòng ${ticket.room.roomNumber}` : 'Khu vực chung'}
          </div>
          <div style={{ color: 'var(--text-secondary)' }}>
            Nội dung: {ticket.description}
          </div>
          {ticket.isDuplicate && (
            <div style={{ marginTop: '0.5rem' }}>
              <Badge variant="warning">
                Phiếu được hệ thống ghi nhận trùng lặp trong 24h
              </Badge>
            </div>
          )}
        </div>

        <div>
          <label
            style={{
              display: 'block',
              fontSize: '0.875rem',
              fontWeight: 600,
              color: 'var(--text-primary)',
              marginBottom: '0.375rem',
            }}
          >
            Chọn Thợ kỹ thuật tiếp nhận xử lý <span style={{ color: '#ef4444' }}>*</span>
          </label>

          {loadingTechnicians ? (
            <div style={{ padding: '0.75rem 0', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <LoadingSpinner size="sm" />
              <span style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                Đang nạp danh sách thợ...
              </span>
            </div>
          ) : (
            <select
              value={selectedTechnicianId}
              onChange={(e) => onChangeTechnicianId(e.target.value)}
              disabled={submitting}
              style={{
                width: '100%',
                padding: '0.625rem 0.75rem',
                fontSize: '0.875rem',
                borderRadius: '0.375rem',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                boxSizing: 'border-box',
              }}
            >
              <option value="">-- Vui lòng chọn thợ kỹ thuật --</option>
              {technicians
                .filter((tech) => tech.isActive !== false)
                .map((tech) => (
                  <option key={tech.id} value={String(tech.id)}>
                    {tech.fullName} ({tech.username}) {tech.phone ? `- ${tech.phone}` : ''}
                  </option>
                ))}
            </select>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '0.75rem',
            paddingTop: '0.75rem',
            borderTop: '1px solid var(--border-color)',
          }}
        >
          <Button variant="secondary" disabled={submitting} onClick={onClose}>
            Hủy bỏ
          </Button>
          <Button variant="primary" isLoading={submitting} onClick={onConfirm}>
            Xác nhận phân công
          </Button>
        </div>
      </div>
    </Modal>
  );
};

// =========================================================================
// 2. MODAL CHI TIẾT PHIẾU SỰ CỐ KỸ THUẬT (TICKET DETAILS VIEW)
// =========================================================================

interface DispatchDetailModalProps {
  isOpen: boolean;
  ticket: TicketItem | null;
  renderStatusBadge: (status: TicketStatusType) => React.ReactNode;
  onClose: () => void;
  onAssign: (ticket: TicketItem) => void;
}

export const DispatchDetailModal: React.FC<DispatchDetailModalProps> = ({
  isOpen,
  ticket,
  renderStatusBadge,
  onClose,
  onAssign,
}) => {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  if (!isOpen || !ticket) return null;
  const incidentMediaUrls = getTicketIncidentMediaUrls(ticket);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Chi Tiết Sự Cố #${ticket.id} - ${formatTicketCategoryLabel(ticket.category)}`}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', maxHeight: '75vh', overflowY: 'auto' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', fontSize: '0.875rem' }}>
          <div>
            <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.75rem' }}>
              Trạng thái hiện tại:
            </span>
            <div style={{ marginTop: '0.25rem' }}>{renderStatusBadge(ticket.status)}</div>
          </div>
          <div>
            <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.75rem' }}>
              Thời gian gửi:
            </span>
            <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
              {new Date(ticket.createdAt).toLocaleString('vi-VN')}
            </span>
          </div>
          <div>
            <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.75rem' }}>
              Căn hộ:
            </span>
            <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
              {ticket.room?.roomNumber
                ? `Phòng ${ticket.room.roomNumber} (Tầng ${ticket.room.floor || 'Chưa rõ'})`
                : 'Khu vực chung'}
            </span>
          </div>
          <div>
            <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.75rem' }}>
              Người báo hỏng:
            </span>
            <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
              {ticket.resident?.fullName || `Cư dân #${ticket.residentId}`}
            </span>
            {ticket.resident?.phone && (
              <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                SĐT: {ticket.resident.phone}
              </span>
            )}
          </div>
        </div>

        {ticket.isDuplicate && (
          <AlertBanner
            type="warning"
            message="Hệ thống đã nhận diện được sự cố tương tự cùng căn hộ và hạng mục đã được báo trong vòng 24h qua."
          />
        )}

        <div>
          <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.75rem', marginBottom: '0.25rem' }}>
            Tiêu đề & Nội dung mô tả sự cố:
          </span>
          {ticket.title && (
            <div style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
              {ticket.title}
            </div>
          )}
          <div
            style={{
              padding: '0.75rem',
              borderRadius: '0.375rem',
              backgroundColor: 'var(--bg-muted, #f8fafc)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
              fontSize: '0.875rem',
              whiteSpace: 'pre-wrap',
            }}
          >
            {ticket.description}
          </div>
        </div>

        <div>
          <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.75rem', marginBottom: '0.25rem' }}>
            Thợ kỹ thuật tiếp nhận:
          </span>
          {ticket.technician ? (
            <div
              style={{
                padding: '0.625rem 0.75rem',
                borderRadius: '0.375rem',
                backgroundColor: 'rgba(59, 130, 246, 0.08)',
                border: '1px solid rgba(59, 130, 246, 0.25)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                  {ticket.technician.fullName}
                </div>
                {ticket.technician.phone && (
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    SĐT: {ticket.technician.phone}
                  </div>
                )}
              </div>
              {ticket.status !== 'COMPLETED' && ticket.status !== 'CLOSED' && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    onClose();
                    onAssign(ticket);
                  }}
                >
                  Đổi thợ
                </Button>
              )}
            </div>
          ) : (
            <div
              style={{
                padding: '0.625rem 0.75rem',
                borderRadius: '0.375rem',
                backgroundColor: 'var(--bg-muted, #f8fafc)',
                border: '1px dashed var(--border-color)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <span style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                Chưa phân công thợ kỹ thuật.
              </span>
              {ticket.status !== 'COMPLETED' && ticket.status !== 'CLOSED' && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    onClose();
                    onAssign(ticket);
                  }}
                >
                  Phân công ngay
                </Button>
              )}
            </div>
          )}
        </div>

        {incidentMediaUrls.length > 0 && (
          <div>
            <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.75rem', marginBottom: '0.375rem' }}>
              {incidentMediaUrls.length > 1
                ? `Ảnh hiện trường sự cố do cư dân gửi (${incidentMediaUrls.length} ảnh):`
                : 'Ảnh hiện trường sự cố do cư dân gửi:'}
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              {incidentMediaUrls.map((url, idx) => (
                <SecureMediaViewer
                  key={`${ticket.id}-incident-${idx}-${url}`}
                  mediaUrl={url}
                  alt={`Hiện trường sự cố #${ticket.id} (${idx + 1}/${incidentMediaUrls.length})`}
                  compact={incidentMediaUrls.length > 1}
                  onOpenPreview={(resolvedUrl) => setPreviewUrl(resolvedUrl)}
                />
              ))}
            </div>
          </div>
        )}

        {isSafeMediaUrl(ticket.completedMediaUrl) && (
          <div>
            <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.75rem', marginBottom: '0.375rem' }}>
              Tệp nghiệm thu sau sửa chữa:
            </span>
            <SecureMediaViewer
              mediaUrl={ticket.completedMediaUrl!}
              alt={`Nghiệm thu sự cố #${ticket.id}`}
            />
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '0.5rem' }}>
          <Button variant="secondary" onClick={onClose}>
            Đóng
          </Button>
        </div>
      </div>

      {previewUrl && (
        <Modal
          isOpen={true}
          onClose={() => setPreviewUrl(null)}
          title={`Ảnh hiện trường sự cố #${ticket.id}`}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', alignItems: 'center' }}>
            <img
              src={previewUrl}
              alt={`Ảnh phóng to sự cố #${ticket.id}`}
              style={{
                maxWidth: '100%',
                maxHeight: '70vh',
                objectFit: 'contain',
                borderRadius: '0.5rem',
                border: '1px solid #e2e8f0',
              }}
            />
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <a
                href={previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
              >
                Mở trong thẻ mới
              </a>
              <Button variant="primary" size="sm" onClick={() => setPreviewUrl(null)}>
                Đóng
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </Modal>
  );
};
