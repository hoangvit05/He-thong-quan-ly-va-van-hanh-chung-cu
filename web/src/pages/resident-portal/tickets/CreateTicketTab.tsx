import React, { useEffect, useRef, useState } from 'react';
import axiosClient from '../../../api/axiosClient';
import { API_ENDPOINTS } from '../../../api/endpoints';
import { ApiEnvelope, getStoredUser } from '../../../utils/auth';
import {
  clearTicketIdempotencyKey,
  getOrCreateTicketIdempotencyKey,
} from '../../../utils/idempotency';
import {
  ConfirmedMediaAsset,
  MediaResourceType,
  MediaWorkflowStageError,
  PendingMediaConfirm,
  UploadStage,
  confirmDirectUploadedAsset,
  executeDirectSignedUpload,
  formatMediaWorkflowError,
  validateMediaCandidateFile,
} from '../../../utils/mediaUpload';
import {
  ResidentTicket,
  validateResidentTicketInput,
} from '../../../utils/residentPortal';
import { TICKET_CATEGORIES } from '../../../constants/ticketCategories';
import { AlertBanner, Button, Card, CardContent, CardHeader, CardTitle } from '../../../components/common';

interface CreateTicketTabProps {
  onGoToTimeline: () => void;
}

export const CreateTicketTab: React.FC<CreateTicketTabProps> = ({ onGoToTimeline }) => {
  const isMountedRef = useRef(true);
  const submitLockRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const pendingConfirmRef = useRef<PendingMediaConfirm | null>(null);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [customCategory, setCustomCategory] = useState('');
  const [description, setDescription] = useState('');
  const [isCommonArea, setIsCommonArea] = useState(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState('');
  const [localPreviewType, setLocalPreviewType] = useState<MediaResourceType>('image');
  const [uploadStage, setUploadStage] = useState<UploadStage>('idle');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [confirmedAsset, setConfirmedAsset] = useState<ConfirmedMediaAsset | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingMediaConfirm | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [receipt, setReceipt] = useState<ResidentTicket | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      uploadAbortRef.current?.abort();
      uploadAbortRef.current = null;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

  const resetUploadState = () => {
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = null;
    pendingConfirmRef.current = null;
    setSelectedFile(null);
    setLocalPreviewUrl('');
    setLocalPreviewType('image');
    setUploadStage('idle');
    setUploadProgress(0);
    setUploadError('');
    setConfirmedAsset(null);
    setPendingConfirm(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const runDirectUpload = async (file: File, existingPending: PendingMediaConfirm | null) => {
    uploadAbortRef.current?.abort();
    const abort = new AbortController();
    uploadAbortRef.current = abort;
    setUploadError('');
    setSubmitError('');

    try {
      const confirmed = await executeDirectSignedUpload(file, {
        purpose: 'tickets',
        signal: abort.signal,
        pendingConfirm: existingPending,
        onPendingConfirm: (pending) => {
          pendingConfirmRef.current = pending;
          if (isMountedRef.current) setPendingConfirm(pending);
        },
        onStageChange: (stage) => {
          if (isMountedRef.current && !abort.signal.aborted) {
            setUploadStage(stage);
          }
        },
        onProgress: (pct) => {
          if (isMountedRef.current && !abort.signal.aborted) {
            setUploadProgress(pct);
          }
        },
        apiClient: axiosClient,
        endpoints: {
          SIGNATURE: API_ENDPOINTS.MEDIA.SIGNATURE,
          CONFIRM: API_ENDPOINTS.MEDIA.CONFIRM,
        },
      });

      if (!isMountedRef.current || abort.signal.aborted) return null;
      setConfirmedAsset(confirmed);
      setUploadStage('confirmed');
      setUploadProgress(100);
      return confirmed;
    } catch (err: unknown) {
      if (!isMountedRef.current) return null;
      const isAbort = err instanceof MediaWorkflowStageError && err.isAbort;
      const retryable = err instanceof MediaWorkflowStageError ? err.retryableConfirm : false;
      if (!retryable && !isAbort) {
        pendingConfirmRef.current = null;
        setPendingConfirm(null);
      }
      if (isAbort) {
        setUploadStage(pendingConfirmRef.current ? 'error' : 'idle');
      } else {
        setUploadStage('error');
      }
      setUploadError(formatMediaWorkflowError(err, 'Không thể tải tệp đính kèm lên hệ thống.'));
      return null;
    } finally {
      if (uploadAbortRef.current === abort) {
        uploadAbortRef.current = null;
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = validateMediaCandidateFile(file);
    if (!validation.isValid || !validation.resourceType) {
      setUploadError(validation.error || 'Tệp không hợp lệ.');
      setUploadStage('error');
      setSelectedFile(null);
      setLocalPreviewUrl('');
      setConfirmedAsset(null);
      setPendingConfirm(null);
      pendingConfirmRef.current = null;
      return;
    }

    setSelectedFile(file);
    setLocalPreviewType(validation.resourceType);
    setLocalPreviewUrl(URL.createObjectURL(file));
    setConfirmedAsset(null);
    setPendingConfirm(null);
    pendingConfirmRef.current = null;
    void runDirectUpload(file, null);
  };

  const handleRetryMediaConfirmOrUpload = async () => {
    if (!selectedFile) return;
    if (pendingConfirmRef.current) {
      uploadAbortRef.current?.abort();
      const abort = new AbortController();
      uploadAbortRef.current = abort;
      setUploadError('');
      setUploadStage('confirming');
      try {
        const confirmed = await confirmDirectUploadedAsset(pendingConfirmRef.current, {
          signal: abort.signal,
          apiClient: axiosClient,
          confirmEndpoint: API_ENDPOINTS.MEDIA.CONFIRM,
        });
        if (!isMountedRef.current) return;
        pendingConfirmRef.current = null;
        setPendingConfirm(null);
        setConfirmedAsset(confirmed);
        setUploadStage('confirmed');
        setUploadProgress(100);
      } catch (err: unknown) {
        if (!isMountedRef.current) return;
        if (err instanceof MediaWorkflowStageError && !err.retryableConfirm) {
          pendingConfirmRef.current = null;
          setPendingConfirm(null);
        }
        setUploadStage('error');
        setUploadError(formatMediaWorkflowError(err, 'Không thể xác nhận tệp đã tải lên.'));
      } finally {
        if (uploadAbortRef.current === abort) {
          uploadAbortRef.current = null;
        }
      }
      return;
    }
    await runDirectUpload(selectedFile, null);
  };

  const isUploadBusy =
    uploadStage === 'signing' || uploadStage === 'uploading' || uploadStage === 'confirming';

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || submitting || isUploadBusy) return;

    const validationMsg = validateResidentTicketInput(title, category, description);
    if (validationMsg) {
      setSubmitError(validationMsg);
      return;
    }

    if (selectedFile && !confirmedAsset) {
      setSubmitError(
        'Tệp đính kèm chưa tải lên/xác nhận xong. Vui lòng chờ hoàn tất hoặc bấm Xóa tệp để gửi báo hỏng không kèm ảnh.'
      );
      return;
    }

    const userId = getStoredUser()?.id ?? 0;
    const payload: {
      title?: string;
      category: string;
      description: string;
      roomId?: null;
      mediaUrl?: string;
    } = {
      ...(title.trim() ? { title: title.trim() } : {}),
      category: category.trim(),
      description: description.trim(),
      ...(isCommonArea ? { roomId: null } : {}),
      ...(confirmedAsset?.secureUrl ? { mediaUrl: confirmedAsset.secureUrl } : {}),
    };

    const idempotencyKey = getOrCreateTicketIdempotencyKey(userId, payload);
    submitLockRef.current = true;
    setSubmitting(true);
    setSubmitError('');

    try {
      const res = (await axiosClient.post(API_ENDPOINTS.TICKETS.CREATE, payload, {
        headers: { 'Idempotency-Key': idempotencyKey },
      })) as unknown as ApiEnvelope<ResidentTicket>;

      clearTicketIdempotencyKey(userId);
      if (!isMountedRef.current) return;
      setReceipt(res.data);
      resetUploadState();
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      const apiErr = err as { status?: number; retryAfter?: number; message?: string };
      const status = apiErr?.status;
      const transientOrLocked =
        !status || status >= 500 || status === 429 || (status === 409 && Boolean(apiErr?.retryAfter));
      if (!transientOrLocked) {
        clearTicketIdempotencyKey(userId);
      }
      if (status === 409 && apiErr?.retryAfter) {
        setSubmitError(`Yêu cầu đang được xử lý trên máy chủ. Thử lại sau ${apiErr.retryAfter} giây.`);
      } else {
        setSubmitError(apiErr?.message || 'Không thể gửi phiếu báo hỏng lúc này.');
      }
    } finally {
      submitLockRef.current = false;
      if (isMountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  if (receipt) {
    return (
      <Card className="border-t-4 border-t-emerald-500">
        <CardContent className="space-y-4">
          <AlertBanner
            type={receipt.isDuplicate ? 'warning' : 'success'}
            message={`Đã tiếp nhận phiếu báo hỏng #${receipt.id}. ${
              receipt.isDuplicate
                ? 'Có sự cố tương tự trong 24 giờ qua; phiếu vẫn được lưu và gắn cờ để Ban quản lý kiểm tra.'
                : 'Bạn có thể theo dõi tại mục Lịch sử.'
            }`}
          />
          <div className="flex flex-wrap gap-3">
            <Button
              variant="primary"
              onClick={onGoToTimeline}
            >
              Xem lịch sử sự cố
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setReceipt(null);
                setTitle('');
                setCategory('');
                setSelectedCategoryId('');
                setCustomCategory('');
                setDescription('');
                setIsCommonArea(false);
                setSubmitError('');
                resetUploadState();
              }}
            >
              Tạo phiếu khác
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-t-4 border-t-orange-500">
      <CardHeader className="bg-orange-50/45">
        <CardTitle className="text-orange-950">Gửi phiếu báo hỏng / sự cố mới</CardTitle>
      </CardHeader>

      <CardContent>
        <form onSubmit={handleSubmitTicket} className="space-y-5">
        {submitError && (
          <AlertBanner
            type="error"
            message={submitError}
            onClose={() => setSubmitError('')}
          />
        )}

        <div>
          <label htmlFor="res-ticket-title" className="block text-sm font-semibold text-slate-700 mb-1">
            Tiêu đề (không bắt buộc, tối đa 100 ký tự)
          </label>
          <input
            id="res-ticket-title"
            type="text"
            maxLength={100}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={submitting}
            placeholder="Ví dụ: Rò rỉ nước bồn rửa chén"
            className="w-full min-h-[44px] border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div>
          <label
            htmlFor={selectedCategoryId === 'other' ? 'res-ticket-category' : undefined}
            className="block text-sm font-semibold text-slate-700 mb-1"
          >
            Danh mục sự cố <span className="text-rose-500">*</span>
          </label>
          <div className="flex flex-wrap gap-2 mb-2">
            {TICKET_CATEGORIES.map((cat) => {
              const isSelected = selectedCategoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    if (cat.id === 'other') {
                      setSelectedCategoryId('other');
                      setCategory(customCategory);
                    } else {
                      setSelectedCategoryId(cat.id);
                      setCategory(cat.value);
                    }
                  }}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition min-h-[36px] ${
                    isSelected
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                  title={cat.label}
                >
                  {cat.shortLabel}
                </button>
              );
            })}
          </div>
          {selectedCategoryId === 'other' && (
            <input
              id="res-ticket-category"
              type="text"
              required
              autoFocus
              maxLength={50}
              value={customCategory}
              onChange={(e) => {
                setCustomCategory(e.target.value);
                setCategory(e.target.value);
              }}
              disabled={submitting}
              placeholder="Nhập hạng mục sự cố khác (tối đa 50 ký tự)..."
              className="w-full min-h-[44px] border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
            />
          )}
        </div>

        <div>
          <label htmlFor="res-ticket-desc" className="block text-sm font-semibold text-slate-700 mb-1">
            Mô tả sự cố (5–2000 ký tự) <span className="text-rose-500">*</span>
          </label>
          <textarea
            id="res-ticket-desc"
            rows={4}
            required
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={submitting}
            placeholder="Mô tả chi tiết vị trí, tình trạng hư hỏng..."
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div className="text-sm font-semibold text-slate-800">Vị trí xảy ra sự cố</div>
          <div className="flex flex-wrap gap-3">
            <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="radio"
                name="ticket-location"
                checked={!isCommonArea}
                onChange={() => setIsCommonArea(false)}
                disabled={submitting}
              />
              <span>Trong căn hộ của tôi (nếu chưa gắn phòng, gửi khu vực chung)</span>
            </label>
            <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="radio"
                name="ticket-location"
                checked={isCommonArea}
                onChange={() => setIsCommonArea(true)}
                disabled={submitting}
              />
              <span>Khu vực chung tòa nhà</span>
            </label>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 space-y-3">
          <div>
            <div className="text-sm font-semibold text-slate-800">
              Ảnh / video hiện trạng đính kèm (tùy chọn)
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Hỗ trợ ảnh JPG/PNG/WebP tối đa 5 MB hoặc video MP4/MOV tối đa 20 MB. Tệp tải trực tiếp qua chữ ký Cloudinary.
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime"
            disabled={submitting || isUploadBusy}
            onChange={handleFileChange}
            className="block w-full text-sm text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100"
          />

          {selectedFile && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  {selectedFile.name} ({(selectedFile.size / (1024 * 1024)).toFixed(2)} MB)
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={submitting}
                  onClick={resetUploadState}
                >
                  {isUploadBusy ? 'Hủy tải tệp' : 'Xóa tệp'}
                </Button>
              </div>

              {localPreviewUrl && (
                <div className="max-h-48 overflow-hidden rounded-lg bg-slate-900 flex justify-center">
                  {localPreviewType === 'video' ? (
                    <video src={localPreviewUrl} controls className="max-h-48 max-w-full" />
                  ) : (
                    <img
                      src={localPreviewUrl}
                      alt="Xem trước tệp báo hỏng"
                      className="max-h-48 max-w-full object-contain"
                    />
                  )}
                </div>
              )}

              {isUploadBusy && (
                <div role="status" aria-live="polite" className="space-y-1.5">
                  <div className="text-xs font-semibold text-indigo-700">
                    {uploadStage === 'signing' && 'Đang xin chữ ký tải tệp từ máy chủ...'}
                    {uploadStage === 'uploading' && `Đang tải lên Cloudinary... ${uploadProgress}%`}
                    {uploadStage === 'confirming' && 'Đang xác nhận tệp với máy chủ...'}
                  </div>
                  <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 transition-all"
                      style={{ width: `${uploadStage === 'confirming' ? 100 : uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {uploadStage === 'confirmed' && confirmedAsset && (
                <div className="text-xs font-semibold text-emerald-700">
                  Đã tải lên và xác nhận thành công ({confirmedAsset.format.toUpperCase()},{' '}
                  {(confirmedAsset.bytes / 1024).toFixed(0)} KB).
                </div>
              )}
            </div>
          )}

          {uploadError && (
            <div role="alert" className="space-y-2">
              <AlertBanner type="error" message={uploadError} />
              {selectedFile && validateMediaCandidateFile(selectedFile).isValid && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleRetryMediaConfirmOrUpload()}
                >
                  {pendingConfirm ? 'Thử xác nhận lại' : 'Thử tải lên lại'}
                </Button>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <Button
            type="submit"
            variant="primary"
            disabled={submitting || isUploadBusy || Boolean(selectedFile && !confirmedAsset)}
            isLoading={submitting}
          >
            Gửi báo hỏng
          </Button>
        </div>
        </form>
      </CardContent>
    </Card>
  );
};
