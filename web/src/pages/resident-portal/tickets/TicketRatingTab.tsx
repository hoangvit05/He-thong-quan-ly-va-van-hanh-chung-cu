import React, { useCallback, useEffect, useRef, useState } from 'react';
import axiosClient from '../../../api/axiosClient';
import { API_ENDPOINTS } from '../../../api/endpoints';
import { ApiEnvelope } from '../../../utils/auth';
import {
  ResidentTicket,
  formatResidentDate,
  validateResidentRatingInput,
} from '../../../utils/residentPortal';
import { formatTicketCategoryLabel } from '../../../constants/ticketCategories';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  ConfirmDialog,
  EmptyState,
  LoadingSpinner,
  Modal,
  Pagination,
  SecureMediaViewer,
} from '../../../components/common';

export const TicketRatingTab: React.FC = () => {
  const isMountedRef = useRef(true);
  const listSeqRef = useRef(0);
  const detailSeqRef = useRef(0);
  const submitLockRef = useRef(false);

  const [tickets, setTickets] = useState<ResidentTicket[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successNotice, setSuccessNotice] = useState('');

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detailTicket, setDetailTicket] = useState<ResidentTicket | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [rateError, setRateError] = useState('');
  const [confirmRejectOpen, setConfirmRejectOpen] = useState(false);
  const [rejectLoading, setRejectLoading] = useState(false);

  const fetchCompleted = useCallback(async (targetPage: number, silent = false) => {
    const seq = ++listSeqRef.current;
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const res = (await axiosClient.get(
        `${API_ENDPOINTS.TICKETS.MY_TICKETS}?page=${targetPage}&limit=10&status=COMPLETED`
      )) as unknown as ApiEnvelope<ResidentTicket[]>;
      if (seq !== listSeqRef.current || !isMountedRef.current) return;
      const items = Array.isArray(res?.data) ? res.data : [];
      const nextTotal = res?.pagination?.total ?? 0;
      const nextTotalPages = Math.max(1, res?.pagination?.totalPages ?? 1);
      if (items.length === 0 && targetPage > 1 && nextTotal > 0 && targetPage > nextTotalPages) {
        void fetchCompleted(nextTotalPages, silent);
        return;
      }
      setTickets(items);
      setPage(res?.pagination?.page ?? targetPage);
      setTotalPages(nextTotalPages);
      setTotal(nextTotal);
    } catch (err: unknown) {
      if (seq !== listSeqRef.current || !isMountedRef.current) return;
      if (!silent) {
        setError((err as { message?: string })?.message || 'Không thể tải danh sách phiếu chờ nghiệm thu.');
      }
    } finally {
      if (seq === listSeqRef.current && isMountedRef.current && !silent) {
        setLoading(false);
      }
    }
  }, []);

  const fetchDetail = useCallback(async (id: number) => {
    const seq = ++detailSeqRef.current;
    setDetailLoading(true);
    setDetailError('');
    try {
      const res = (await axiosClient.get(
        API_ENDPOINTS.TICKETS.DETAIL(id)
      )) as unknown as ApiEnvelope<ResidentTicket>;
      if (seq !== detailSeqRef.current || !isMountedRef.current) return;
      setDetailTicket(res?.data ?? null);
    } catch (err: unknown) {
      if (seq !== detailSeqRef.current || !isMountedRef.current) return;
      setDetailError((err as { message?: string })?.message || 'Không thể tải thông tin nghiệm thu.');
    } finally {
      if (seq === detailSeqRef.current && isMountedRef.current) {
        setDetailLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    void fetchCompleted(page);
    const timer = setInterval(() => {
      void fetchCompleted(page, true);
    }, 15000);
    return () => clearInterval(timer);
  }, [fetchCompleted, page]);

  useEffect(() => {
    if (selectedId === null) {
      setDetailTicket(null);
      setDetailError('');
      return;
    }
    setRating(0);
    setComment('');
    setAccepted(false);
    setRateError('');
    void fetchDetail(selectedId);
  }, [fetchDetail, selectedId]);

  const handleSubmitRating = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedId === null || submitLockRef.current || submitting) return;

    const validationErr = validateResidentRatingInput(
      detailTicket?.status,
      rating,
      accepted,
      comment
    );
    if (validationErr) {
      setRateError(validationErr);
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setRateError('');

    try {
      await axiosClient.post(API_ENDPOINTS.TICKETS.RATE(selectedId), {
        rating,
        ratingComment: comment.trim(),
      });
      if (!isMountedRef.current) return;
      const ratedId = selectedId;
      setSelectedId(null);
      setSuccessNotice(`Đã ghi nhận đánh giá nghiệm thu và đóng phiếu #${ratedId}. Phiếu đã được chuyển sang mục Lịch sử.`);
      void fetchCompleted(page);
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setRateError((err as { message?: string })?.message || 'Không thể gửi đánh giá lúc này.');
    } finally {
      submitLockRef.current = false;
      if (isMountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  const handleRejectCompletion = async () => {
    if (selectedId === null || rejectLoading) return;
    setRejectLoading(true);
    setRateError('');
    try {
      await axiosClient.put(API_ENDPOINTS.TICKETS.TICKET_STATUS(selectedId), {
        status: 'IN_PROGRESS',
      });
      if (!isMountedRef.current) return;
      const rejectedId = selectedId;
      setConfirmRejectOpen(false);
      setSelectedId(null);
      setSuccessNotice(`Đã từ chối nghiệm thu phiếu #${rejectedId} và chuyển lại kỹ thuật viên xử lý tiếp.`);
      void fetchCompleted(page);
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setConfirmRejectOpen(false);
      setRateError((err as { message?: string })?.message || 'Không thể gửi yêu cầu sửa lại lúc này.');
    } finally {
      if (isMountedRef.current) {
        setRejectLoading(false);
      }
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">
          Các phiếu đã sửa xong và đang chờ bạn kiểm tra nghiệm thu, chấm điểm chất lượng.
        </p>
      </div>

      {successNotice && (
        <AlertBanner type="success" message={successNotice} onClose={() => setSuccessNotice('')} />
      )}
      {error && <AlertBanner type="error" message={error} onClose={() => setError('')} />}

      {loading && tickets.length === 0 ? (
        <Card>
          <CardContent>
            <div className="py-10 flex justify-center">
              <LoadingSpinner size="lg" text="Đang tải danh sách chờ nghiệm thu..." />
            </div>
          </CardContent>
        </Card>
      ) : tickets.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              title="Không có phiếu chờ nghiệm thu"
              description="Hiện tại không có phiếu sự cố nào ở trạng thái Đã sửa xong cần đánh giá."
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {tickets.map((ticket) => (
            <Card key={ticket.id} className="border-l-4 border-l-emerald-500">
              <CardContent className="h-full">
                <div className="flex flex-col h-full justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        #{ticket.id} — {ticket.title || formatTicketCategoryLabel(ticket.category)}
                      </span>
                      <Badge variant="success" dot>Đã sửa xong</Badge>
                    </div>
                    <div className="text-xs text-slate-500">
                      Ngày gửi: {formatResidentDate(ticket.createdAt)}
                    </div>
                    <p className="text-sm text-slate-700 line-clamp-2">{ticket.description}</p>
                  </div>

                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setSuccessNotice('');
                      setSelectedId(ticket.id);
                    }}
                  >
                    Nghiệm thu phiếu #{ticket.id}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <Pagination
          currentPage={page}
          totalPages={totalPages}
          totalRecords={total}
          onPageChange={(nextPage) => setPage(nextPage)}
        />
      )}

      <Modal
        isOpen={selectedId !== null}
        onClose={() => {
          if (!submitting) {
            setSelectedId(null);
            void fetchCompleted(page, true);
          }
        }}
        title={selectedId !== null ? `Nghiệm thu & đánh giá phiếu #${selectedId}` : ''}
        maxWidth="lg"
      >
        {detailLoading && !detailTicket ? (
          <div className="py-8 flex justify-center">
            <LoadingSpinner text="Đang tải thông tin phiếu..." />
          </div>
        ) : detailError ? (
          <AlertBanner type="error" message={detailError} />
        ) : detailTicket ? (
          <form onSubmit={handleSubmitRating} className="space-y-4">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-sm space-y-1">
              <div className="font-bold text-slate-900">
                {detailTicket.title || formatTicketCategoryLabel(detailTicket.category)}
              </div>
              <p className="text-slate-700 whitespace-pre-wrap">{detailTicket.description}</p>
              {detailTicket.materials && (
                <p className="text-xs text-amber-800 pt-1">
                  <strong>Vật tư thay thế:</strong> {detailTicket.materials}
                </p>
              )}
            </div>

            {detailTicket.completedMediaUrl && /^https?:\/\//i.test(detailTicket.completedMediaUrl) && (
              <div>
                <div className="text-xs font-semibold text-emerald-700 mb-1">
                  Ảnh/video nghiệm thu do kỹ thuật viên cung cấp
                </div>
                <SecureMediaViewer
                  mediaUrl={detailTicket.completedMediaUrl}
                  alt={`Nghiệm thu #${detailTicket.id}`}
                />
              </div>
            )}

            {detailTicket.status !== 'COMPLETED' ? (
              <AlertBanner
                type="warning"
                message="Phiếu không còn ở trạng thái chờ nghiệm thu. Đóng và tải lại danh sách."
              />
            ) : (
              <>
                {rateError && <AlertBanner type="error" message={rateError} onClose={() => setRateError('')} />}

                <div>
                  <div className="text-sm font-semibold text-slate-800 mb-2">
                    Chất lượng sửa chữa: {rating ? `${rating}/5 sao` : 'Chưa chọn'} <span className="text-rose-500">*</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {([1, 2, 3, 4, 5] as const).map((star) => (
                      <button
                        key={star}
                        type="button"
                        disabled={submitting}
                        onClick={() => setRating(star)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-semibold border transition min-h-[44px] ${
                          rating >= star
                            ? 'bg-amber-50 text-amber-900 border-amber-400'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        } ${rating === star ? 'ring-2 ring-amber-400' : ''}`}
                      >
                        <svg
                          className={`w-4 h-4 shrink-0 ${rating >= star ? 'text-amber-500' : 'text-slate-300'}`}
                          viewBox="0 0 20 20"
                          fill="currentColor"
                          aria-hidden="true"
                        >
                          <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                        </svg>
                        <span>{star} sao</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="res-rating-comment" className="block text-sm font-semibold text-slate-700 mb-1">
                    Nhận xét nghiệm thu (không bắt buộc, tối đa 500 ký tự)
                  </label>
                  <textarea
                    id="res-rating-comment"
                    rows={3}
                    maxLength={500}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    disabled={submitting}
                    placeholder="Nhận xét về thái độ và chất lượng sửa chữa..."
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <label className="flex items-center gap-2 text-sm text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={accepted}
                    onChange={(e) => setAccepted(e.target.checked)}
                    disabled={submitting}
                    className="w-4 h-4 rounded border-slate-300 text-indigo-600"
                  />
                  <span>Tôi xác nhận đã kiểm tra việc sửa chữa</span>
                </label>

                <div className="flex flex-wrap justify-between gap-2 pt-2 border-t border-slate-200">
                  <Button
                    type="button"
                    variant="danger"
                    disabled={submitting || rejectLoading}
                    onClick={() => setConfirmRejectOpen(true)}
                  >
                    Yêu cầu sửa lại
                  </Button>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={submitting || rejectLoading}
                      onClick={() => setSelectedId(null)}
                    >
                      Đóng
                    </Button>
                    <Button type="submit" variant="primary" isLoading={submitting}>
                      Gửi đánh giá và đóng phiếu
                    </Button>
                  </div>
                </div>
              </>
            )}
          </form>
        ) : null}
      </Modal>

      <ConfirmDialog
        isOpen={confirmRejectOpen}
        onClose={() => !rejectLoading && setConfirmRejectOpen(false)}
        onConfirm={handleRejectCompletion}
        title="Từ Chối Nghiệm Thu & Yêu Cầu Sửa Lại"
        message={`Bạn xác nhận việc sửa chữa cho phiếu #${selectedId} chưa đạt yêu cầu và muốn trả phiếu về trạng thái Đang xử lý để kỹ thuật viên khắc phục lại?`}
        confirmLabel="Yêu cầu sửa lại"
        confirmVariant="danger"
        isLoading={rejectLoading}
      />
    </div>
  );
};
