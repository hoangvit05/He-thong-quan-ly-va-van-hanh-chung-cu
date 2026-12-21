import React, { useEffect, useState, useCallback, useRef } from 'react';
import axiosClient from '../../api/axiosClient';
import { API_ENDPOINTS } from '../../api/endpoints';
import {
  MediaResourceType,
  formatMediaWorkflowError,
  resolveDisplayMediaUrl,
} from '../../utils/mediaUpload';

export interface SecureMediaViewerProps {
  mediaUrl: string;
  alt: string;
  compact?: boolean;
  maxHeight?: string;
  onOpenPreview?: (resolvedUrl: string, resourceType: MediaResourceType) => void;
}

/**
 * Hiển thị an toàn ảnh/video từ Ticket/Material bằng Signed Access URL do Backend cấp
 * (`GET /api/media/access/:publicId`). Không hiển thị tài sản chưa xác nhận hay dùng raw URL authenticated.
 */
export const SecureMediaViewer: React.FC<SecureMediaViewerProps> = ({
  mediaUrl,
  alt,
  compact = false,
  maxHeight = '280px',
  onOpenPreview,
}) => {
  const [resolvedUrl, setResolvedUrl] = useState<string>('');
  const [resourceType, setResourceType] = useState<MediaResourceType>('image');
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [reloadTick, setReloadTick] = useState<number>(0);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadAccessUrl = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg('');
      setResolvedUrl('');

      try {
        const result = await resolveDisplayMediaUrl(mediaUrl, {
          signal,
          apiClient: axiosClient,
          accessEndpointBuilder: API_ENDPOINTS.MEDIA.ACCESS,
        });
        if (!isMountedRef.current || signal?.aborted) return;
        setResolvedUrl(result.displayUrl);
        setResourceType(result.resourceType);
      } catch (err: unknown) {
        if (!isMountedRef.current || signal?.aborted) return;
        setErrorMsg(formatMediaWorkflowError(err, 'Không thể tải tệp đính kèm từ máy chủ.'));
      } finally {
        if (isMountedRef.current && !signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [mediaUrl]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadAccessUrl(controller.signal);
    return () => {
      controller.abort();
    };
  }, [loadAccessUrl, reloadTick]);

  const handleRetry = () => {
    setReloadTick((prev) => prev + 1);
  };

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.5rem',
          padding: compact ? '0.5rem 0.75rem' : '1rem',
          borderRadius: '0.5rem',
          border: '1px solid #e2e8f0',
          backgroundColor: '#f8fafc',
          color: '#64748b',
          fontSize: '0.8125rem',
        }}
      >
        <span>⏳</span>
        <span>Đang tải quyền xem tệp đính kèm...</span>
      </div>
    );
  }

  if (errorMsg || !resolvedUrl) {
    return (
      <div
        role="alert"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-start',
          gap: '0.5rem',
          padding: compact ? '0.625rem 0.75rem' : '0.875rem 1rem',
          borderRadius: '0.5rem',
          border: '1px solid #fecaca',
          backgroundColor: '#fef2f2',
          color: '#991b1b',
          fontSize: '0.8125rem',
        }}
      >
        <span>⚠️ {errorMsg || 'Không thể hiển thị tệp đính kèm.'}</span>
        <button
          type="button"
          onClick={handleRetry}
          style={{
            minHeight: '36px',
            padding: '0.25rem 0.75rem',
            borderRadius: '0.375rem',
            border: '1px solid #fca5a5',
            backgroundColor: '#ffffff',
            color: '#991b1b',
            fontWeight: 600,
            fontSize: '0.75rem',
            cursor: 'pointer',
          }}
        >
          🔄 Thử tải lại
        </button>
      </div>
    );
  }

  if (resourceType === 'video') {
    if (compact) {
      return (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <video
            src={resolvedUrl}
            preload="metadata"
            controls
            aria-label={alt}
            onError={() => setErrorMsg('Không thể phát video đính kèm. Liên kết có thể đã hết hạn.')}
            style={{
              width: '180px',
              maxHeight: '110px',
              borderRadius: '0.5rem',
              border: '1px solid #cbd5e1',
              backgroundColor: '#0f172a',
            }}
          />
          {onOpenPreview && (
            <button
              type="button"
              onClick={() => onOpenPreview(resolvedUrl, 'video')}
              style={{
                minHeight: '36px',
                padding: '0.375rem 0.625rem',
                borderRadius: '0.375rem',
                border: '1px solid #cbd5e1',
                backgroundColor: '#ffffff',
                color: '#0f172a',
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              🔍 Phóng to video
            </button>
          )}
        </div>
      );
    }

    return (
      <div
        style={{
          borderRadius: '0.5rem',
          overflow: 'hidden',
          border: '1px solid #e2e8f0',
          backgroundColor: '#0f172a',
          display: 'flex',
          justifyContent: 'center',
        }}
      >
        <video
          src={resolvedUrl}
          controls
          preload="metadata"
          aria-label={alt}
          onError={() => setErrorMsg('Không thể phát video đính kèm. Liên kết có thể đã hết hạn.')}
          style={{ maxWidth: '100%', maxHeight }}
        />
      </div>
    );
  }

  if (compact) {
    return (
      <button
        type="button"
        onClick={() => onOpenPreview?.(resolvedUrl, 'image')}
        title={onOpenPreview ? 'Bấm để xem ảnh phóng to' : undefined}
        style={{
          width: '88px',
          height: '88px',
          borderRadius: '0.5rem',
          overflow: 'hidden',
          border: '1px solid #cbd5e1',
          padding: 0,
          background: '#f8fafc',
          cursor: onOpenPreview ? 'pointer' : 'default',
          display: 'inline-flex',
        }}
      >
        <img
          src={resolvedUrl}
          alt={alt}
          onError={() => setErrorMsg('Không thể tải ảnh đính kèm. Vui lòng thử lại.')}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      </button>
    );
  }

  return (
    <div
      style={{
        borderRadius: '0.5rem',
        overflow: 'hidden',
        border: '1px solid #e2e8f0',
        maxHeight,
        backgroundColor: '#0f172a',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <img
        src={resolvedUrl}
        alt={alt}
        onError={() => setErrorMsg('Không thể tải ảnh đính kèm. Vui lòng thử lại.')}
        style={{ maxWidth: '100%', maxHeight, objectFit: 'contain' }}
      />
    </div>
  );
};
