import React, { useEffect, useState, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import axiosClient from '../../api/axiosClient';
import { API_ENDPOINTS } from '../../api/endpoints';
import {
  MediaResourceType,
  formatMediaWorkflowError,
  resolveDisplayMediaUrl,
} from '../../utils/mediaUpload';

export interface ImageLightboxProps {
  isOpen: boolean;
  src: string;
  alt: string;
  onClose: () => void;
}

/**
 * Hộp thoại phóng to ảnh toàn màn hình (Lightbox) dùng Portal.
 * Chặn phím Escape ở capture phase để không vô tình đóng Modal cha.
 */
export const ImageLightbox: React.FC<ImageLightboxProps> = ({ isOpen, src, alt, onClose }) => {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen || !src) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, src]);

  if (!isOpen || !src) return null;

  const lightboxNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt || 'Ảnh phóng to'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        backgroundColor: 'rgba(15, 23, 42, 0.88)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        gap: '0.75rem',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '92vw',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
        }}
      >
        <div
          style={{
            color: '#f8fafc',
            fontSize: '0.9375rem',
            fontWeight: 600,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {alt}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng ảnh phóng to"
          style={{
            width: '36px',
            height: '36px',
            borderRadius: '9999px',
            border: '1px solid rgba(255, 255, 255, 0.25)',
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            color: '#ffffff',
            fontSize: '1.25rem',
            lineHeight: 1,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          ×
        </button>
      </div>

      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          maxWidth: '92vw',
          maxHeight: '80vh',
          width: '100%',
        }}
      >
        <img
          src={src}
          alt={alt}
          style={{
            maxWidth: '92vw',
            maxHeight: '80vh',
            objectFit: 'contain',
            borderRadius: '0.5rem',
            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.5)',
            backgroundColor: '#0f172a',
          }}
        />
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '0.75rem',
          flexWrap: 'wrap',
        }}
      >
        <a
          href={src}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            minHeight: '36px',
            padding: '0.375rem 0.875rem',
            borderRadius: '0.5rem',
            border: '1px solid rgba(255, 255, 255, 0.3)',
            backgroundColor: 'rgba(255, 255, 255, 0.1)',
            color: '#f8fafc',
            fontSize: '0.8125rem',
            fontWeight: 600,
            textDecoration: 'none',
          }}
        >
          Mở trong thẻ mới
        </a>
        <button
          type="button"
          onClick={onClose}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            minHeight: '36px',
            padding: '0.375rem 1rem',
            borderRadius: '0.5rem',
            border: 'none',
            backgroundColor: '#ffffff',
            color: '#0f172a',
            fontSize: '0.8125rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Đóng
        </button>
      </div>
    </div>
  );

  if (typeof document === 'undefined') {
    return lightboxNode;
  }

  return createPortal(lightboxNode, document.body);
};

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
  const [lightboxOpen, setLightboxOpen] = useState<boolean>(false);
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
      setLightboxOpen(false);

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
        <span></span>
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
        <span>{errorMsg || 'Không thể hiển thị tệp đính kèm.'}</span>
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
          Thử tải lại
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
              Phóng to video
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

  const handleImageClick = () => {
    if (onOpenPreview) {
      onOpenPreview(resolvedUrl, 'image');
    } else {
      setLightboxOpen(true);
    }
  };

  if (compact) {
    return (
      <>
        <button
          type="button"
          onClick={handleImageClick}
          title="Bấm để phóng to ảnh"
          aria-label={`Phóng to ${alt}`}
          style={{
            width: '88px',
            height: '88px',
            borderRadius: '0.5rem',
            overflow: 'hidden',
            border: '1px solid #cbd5e1',
            padding: 0,
            background: '#f8fafc',
            cursor: 'zoom-in',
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
        {!onOpenPreview && (
          <ImageLightbox
            isOpen={lightboxOpen}
            src={resolvedUrl}
            alt={alt}
            onClose={() => setLightboxOpen(false)}
          />
        )}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleImageClick}
        title="Bấm để phóng to ảnh"
        aria-label={`Phóng to ${alt}`}
        style={{
          width: '100%',
          position: 'relative',
          padding: 0,
          cursor: 'zoom-in',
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
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            right: '0.5rem',
            bottom: '0.5rem',
            padding: '0.2rem 0.5rem',
            borderRadius: '9999px',
            backgroundColor: 'rgba(15, 23, 42, 0.72)',
            color: '#f8fafc',
            fontSize: '0.7rem',
            fontWeight: 600,
            pointerEvents: 'none',
          }}
        >
          Phóng to
        </span>
      </button>
      {!onOpenPreview && (
        <ImageLightbox
          isOpen={lightboxOpen}
          src={resolvedUrl}
          alt={alt}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </>
  );
};
