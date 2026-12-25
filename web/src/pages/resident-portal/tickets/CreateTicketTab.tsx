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
  MAX_RESIDENT_TICKET_IMAGES,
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
import {
  AlertBanner,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ImageLightbox,
} from '../../../components/common';

interface CreateTicketTabProps {
  onGoToTimeline: () => void;
}

interface ImageUploadItem {
  localId: string;
  file: File;
  previewUrl: string;
  stage: UploadStage;
  progress: number;
  error: string;
  confirmedAsset: ConfirmedMediaAsset | null;
  pendingConfirm: PendingMediaConfirm | null;
}

function makeLocalUploadId(): string {
  return `img_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export const CreateTicketTab: React.FC<CreateTicketTabProps> = ({ onGoToTimeline }) => {
  const isMountedRef = useRef(true);
  const submitLockRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const previewUrlsRef = useRef<Set<string>>(new Set());

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [customCategory, setCustomCategory] = useState('');
  const [description, setDescription] = useState('');
  const [isCommonArea, setIsCommonArea] = useState(false);

  const [attachments, setAttachments] = useState<ImageUploadItem[]>([]);
  const [selectionError, setSelectionError] = useState('');
  const [zoomedPreview, setZoomedPreview] = useState<{ src: string; alt: string } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [receipt, setReceipt] = useState<ResidentTicket | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    const controllers = abortControllersRef.current;
    const urls = previewUrlsRef.current;
    return () => {
      isMountedRef.current = false;
      for (const ctrl of controllers.values()) {
        ctrl.abort();
      }
      controllers.clear();
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
      urls.clear();
    };
  }, []);

  const updateAttachment = (
    localId: string,
    updater: (item: ImageUploadItem) => ImageUploadItem
  ) => {
    if (!isMountedRef.current) return;
    setAttachments((prev) => prev.map((item) => (item.localId === localId ? updater(item) : item)));
  };

  const resetUploadState = () => {
    for (const ctrl of abortControllersRef.current.values()) {
      ctrl.abort();
    }
    abortControllersRef.current.clear();
    for (const url of previewUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    previewUrlsRef.current.clear();
    setAttachments([]);
    setSelectionError('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRemoveAttachment = (localId: string) => {
    const ctrl = abortControllersRef.current.get(localId);
    if (ctrl) {
      ctrl.abort();
      abortControllersRef.current.delete(localId);
    }
    setAttachments((prev) => {
      const target = prev.find((item) => item.localId === localId);
      if (target?.previewUrl) {
        URL.revokeObjectURL(target.previewUrl);
        previewUrlsRef.current.delete(target.previewUrl);
      }
      return prev.filter((item) => item.localId !== localId);
    });
    setSelectionError('');
    setSubmitError('');
  };

  const runDirectUploadForItem = async (
    localId: string,
    file: File,
    existingPending: PendingMediaConfirm | null
  ) => {
    const prevCtrl = abortControllersRef.current.get(localId);
    if (prevCtrl) prevCtrl.abort();
    const abort = new AbortController();
    abortControllersRef.current.set(localId, abort);

    setSubmitError('');
    updateAttachment(localId, (item) => ({
      ...item,
      error: '',
      stage: existingPending ? 'confirming' : 'signing',
    }));

    try {
      const confirmed = await executeDirectSignedUpload(file, {
        purpose: 'tickets',
        signal: abort.signal,
        pendingConfirm: existingPending,
        onPendingConfirm: (pending) => {
          updateAttachment(localId, (item) => ({ ...item, pendingConfirm: pending }));
        },
        onStageChange: (stage) => {
          if (!abort.signal.aborted) {
            updateAttachment(localId, (item) => ({ ...item, stage }));
          }
        },
        onProgress: (pct) => {
          if (!abort.signal.aborted) {
            updateAttachment(localId, (item) => ({ ...item, progress: pct }));
          }
        },
        apiClient: axiosClient,
        endpoints: {
          SIGNATURE: API_ENDPOINTS.MEDIA.SIGNATURE,
          CONFIRM: API_ENDPOINTS.MEDIA.CONFIRM,
        },
      });

      if (!isMountedRef.current || abort.signal.aborted) return;
      updateAttachment(localId, (item) => ({
        ...item,
        confirmedAsset: confirmed,
        pendingConfirm: null,
        stage: 'confirmed',
        progress: 100,
        error: '',
      }));
    } catch (err: unknown) {
      if (!isMountedRef.current || abort.signal.aborted) return;
      const retryable = err instanceof MediaWorkflowStageError ? err.retryableConfirm : false;
      const message = formatMediaWorkflowError(err, 'Không thể tải ảnh đính kèm lên hệ thống.');
      updateAttachment(localId, (item) => ({
        ...item,
        stage: 'error',
        error: message,
        pendingConfirm: retryable ? item.pendingConfirm : null,
      }));
    } finally {
      if (abortControllersRef.current.get(localId) === abort) {
        abortControllersRef.current.delete(localId);
      }
    }
  };

  const handleRetryAttachment = async (item: ImageUploadItem) => {
    if (item.pendingConfirm) {
      const prevCtrl = abortControllersRef.current.get(item.localId);
      if (prevCtrl) prevCtrl.abort();
      const abort = new AbortController();
      abortControllersRef.current.set(item.localId, abort);

      updateAttachment(item.localId, (curr) => ({ ...curr, stage: 'confirming', error: '' }));
      try {
        const confirmed = await confirmDirectUploadedAsset(item.pendingConfirm, {
          signal: abort.signal,
          apiClient: axiosClient,
          confirmEndpoint: API_ENDPOINTS.MEDIA.CONFIRM,
        });
        if (!isMountedRef.current || abort.signal.aborted) return;
        updateAttachment(item.localId, (curr) => ({
          ...curr,
          confirmedAsset: confirmed,
          pendingConfirm: null,
          stage: 'confirmed',
          progress: 100,
          error: '',
        }));
      } catch (err: unknown) {
        if (!isMountedRef.current || abort.signal.aborted) return;
        const retryable = err instanceof MediaWorkflowStageError ? err.retryableConfirm : false;
        updateAttachment(item.localId, (curr) => ({
          ...curr,
          stage: 'error',
          error: formatMediaWorkflowError(err, 'Không thể xác nhận ảnh đã tải lên.'),
          pendingConfirm: retryable ? curr.pendingConfirm : null,
        }));
      } finally {
        if (abortControllersRef.current.get(item.localId) === abort) {
          abortControllersRef.current.delete(item.localId);
        }
      }
      return;
    }

    await runDirectUploadForItem(item.localId, item.file, null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = e.target.files ? Array.from(e.target.files) : [];
    // Reset input value để cho phép chọn lại cùng file sau khi xóa
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (selectedFiles.length === 0) return;

    setSelectionError('');
    setSubmitError('');

    const remainingSlots = MAX_RESIDENT_TICKET_IMAGES - attachments.length;
    if (remainingSlots <= 0) {
      setSelectionError(`Chỉ được đính kèm tối đa ${MAX_RESIDENT_TICKET_IMAGES} ảnh.`);
      return;
    }

    const errors: string[] = [];
    const newItems: ImageUploadItem[] = [];

    for (const file of selectedFiles) {
      if (newItems.length >= remainingSlots) {
        errors.push(`Chỉ được đính kèm tối đa ${MAX_RESIDENT_TICKET_IMAGES} ảnh.`);
        break;
      }

      const validation = validateMediaCandidateFile(file);
      if (!validation.isValid || !validation.resourceType) {
        errors.push(validation.error || `Tệp "${file.name}" không hợp lệ.`);
        continue;
      }
      if (validation.resourceType !== 'image') {
        errors.push('Chỉ hỗ trợ tải lên tệp ảnh (JPG, PNG, WebP). Không hỗ trợ video.');
        continue;
      }

      const previewUrl = URL.createObjectURL(file);
      previewUrlsRef.current.add(previewUrl);
      newItems.push({
        localId: makeLocalUploadId(),
        file,
        previewUrl,
        stage: 'signing',
        progress: 0,
        error: '',
        confirmedAsset: null,
        pendingConfirm: null,
      });
    }

    if (errors.length > 0) {
      setSelectionError(Array.from(new Set(errors)).join(' '));
    }

    if (newItems.length > 0) {
      setAttachments((prev) => [...prev, ...newItems]);
      for (const item of newItems) {
        void runDirectUploadForItem(item.localId, item.file, null);
      }
    }
  };

  const isAnyUploadBusy = attachments.some(
    (item) => item.stage === 'signing' || item.stage === 'uploading' || item.stage === 'confirming'
  );
  const hasUnconfirmedAttachment = attachments.some((item) => !item.confirmedAsset);
  const isAtImageLimit = attachments.length >= MAX_RESIDENT_TICKET_IMAGES;

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || submitting || isAnyUploadBusy) return;

    const validationMsg = validateResidentTicketInput(title, category, description);
    if (validationMsg) {
      setSubmitError(validationMsg);
      return;
    }

    if (hasUnconfirmedAttachment) {
      setSubmitError(
        'Có ảnh đính kèm chưa tải lên/xác nhận xong. Vui lòng chờ hoàn tất, thử lại hoặc xóa ảnh lỗi.'
      );
      return;
    }

    const confirmedUrls = attachments
      .map((item) => item.confirmedAsset?.secureUrl)
      .filter((url): url is string => typeof url === 'string' && url.length > 0);

    const userId = getStoredUser()?.id ?? 0;
    const payload: {
      title?: string;
      category: string;
      description: string;
      roomId?: null;
      mediaUrl?: string;
      mediaUrls?: string[];
    } = {
      ...(title.trim() ? { title: title.trim() } : {}),
      category: category.trim(),
      description: description.trim(),
      ...(isCommonArea ? { roomId: null } : {}),
      ...(confirmedUrls.length > 0
        ? {
            mediaUrl: confirmedUrls[0],
            mediaUrls: confirmedUrls,
          }
        : {}),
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
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-slate-800">
                  Ảnh hiện trạng đính kèm (tùy chọn)
                </div>
                <p className="text-xs text-slate-500 mt-0.5">Giới hạn 5 ảnh.</p>
              </div>
              {attachments.length > 0 && (
                <span className="text-xs font-semibold text-slate-600">
                  Đã chọn {attachments.length}/{MAX_RESIDENT_TICKET_IMAGES} ảnh
                </span>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              disabled={submitting || isAtImageLimit}
              onChange={handleFileChange}
              className="block w-full text-sm text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 disabled:opacity-50"
            />

            {selectionError && (
              <AlertBanner
                type="error"
                message={selectionError}
                onClose={() => setSelectionError('')}
              />
            )}

            {attachments.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {attachments.map((item) => {
                  const busy =
                    item.stage === 'signing' ||
                    item.stage === 'uploading' ||
                    item.stage === 'confirming';
                  return (
                    <div
                      key={item.localId}
                      className={`p-2.5 rounded-lg border space-y-2 ${
                        item.stage === 'error'
                          ? 'bg-red-50 border-red-200'
                          : item.stage === 'confirmed'
                          ? 'bg-emerald-50/60 border-emerald-200'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setZoomedPreview({ src: item.previewUrl, alt: item.file.name })}
                        title="Bấm để phóng to ảnh"
                        aria-label={`Phóng to ${item.file.name}`}
                        className="relative h-32 w-full overflow-hidden rounded-md bg-slate-900 flex items-center justify-center cursor-zoom-in p-0 border-0"
                      >
                        <img
                          src={item.previewUrl}
                          alt={`Xem trước ${item.file.name}`}
                          className="h-full w-full object-cover"
                        />
                      </button>

                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="text-xs font-medium text-slate-700 truncate"
                          title={item.file.name}
                        >
                          {item.file.name}
                        </span>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={submitting}
                          onClick={() => handleRemoveAttachment(item.localId)}
                        >
                          {busy ? 'Hủy' : 'Xóa'}
                        </Button>
                      </div>

                      {busy && (
                        <div role="status" aria-live="polite" className="space-y-1">
                          <div className="text-[11px] font-semibold text-indigo-700">
                            {item.stage === 'signing' && 'Đang xin chữ ký...'}
                            {item.stage === 'uploading' && `Đang tải lên... ${item.progress}%`}
                            {item.stage === 'confirming' && 'Đang xác nhận ảnh...'}
                          </div>
                          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-indigo-600 transition-all"
                              style={{ width: `${item.stage === 'confirming' ? 100 : item.progress}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {item.stage === 'confirmed' && item.confirmedAsset && (
                        <div className="text-[11px] font-semibold text-emerald-700">
                          Đã tải lên ({item.confirmedAsset.format.toUpperCase()})
                        </div>
                      )}

                      {item.stage === 'error' && item.error && (
                        <div role="alert" className="space-y-1.5">
                          <p className="text-[11px] font-medium text-red-700">{item.error}</p>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={submitting}
                            onClick={() => void handleRetryAttachment(item)}
                          >
                            {item.pendingConfirm ? 'Thử xác nhận lại' : 'Thử tải lên lại'}
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <Button
              type="submit"
              variant="primary"
              disabled={submitting || isAnyUploadBusy || hasUnconfirmedAttachment}
              isLoading={submitting}
            >
              Gửi báo hỏng
            </Button>
          </div>
        </form>
      </CardContent>

      <ImageLightbox
        isOpen={Boolean(zoomedPreview)}
        src={zoomedPreview?.src ?? ''}
        alt={zoomedPreview?.alt ?? ''}
        onClose={() => setZoomedPreview(null)}
      />
    </Card>
  );
};
