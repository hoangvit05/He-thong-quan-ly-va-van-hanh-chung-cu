import React, { useCallback, useEffect, useRef, useState } from 'react';
import axiosClient from '../../../api/axiosClient';
import { API_ENDPOINTS } from '../../../api/endpoints';
import { ApiEnvelope } from '../../../utils/auth';
import { fetchAllPaginatedItems } from '../../../utils/apiPagination';
import {
  RESIDENT_TICKET_STEPS,
  ResidentTicket,
  formatResidentDate,
  getResidentTicketStatusLabel,
} from '../../../utils/residentPortal';
import { formatTicketCategoryLabel } from '../../../constants/ticketCategories';
import { getTicketIncidentMediaUrls } from '../../../utils/mediaUpload';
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

function statusLeftBorderClass(status: string): string {
  switch (status) {
    case 'PENDING':
      return 'border-l-4 border-l-amber-500';
    case 'ASSIGNED':
      return 'border-l-4 border-l-sky-500';
    case 'IN_PROGRESS':
      return 'border-l-4 border-l-blue-600';
    case 'COMPLETED':
      return 'border-l-4 border-l-emerald-500';
    default:
      return 'border-l-4 border-l-slate-400';
  }
}

function statusBadgeVariant(status: string): 'warning' | 'info' | 'primary' | 'success' | 'neutral' {
  switch (status) {
    case 'PENDING':
      return 'warning';
    case 'ASSIGNED':
      return 'info';
    case 'IN_PROGRESS':
      return 'primary';
    case 'COMPLETED':
      return 'success';
    default:
      return 'neutral';
  }
}

const PAGE_SIZE = 10;

export const TicketTimelineTab: React.FC = () => {
  const isMountedRef = useRef(true);
  const listSeqRef = useRef(0);
  const detailSeqRef = useRef(0);

  const [tickets, setTickets] = useState<ResidentTicket[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detailTicket, setDetailTicket] = useState<ResidentTicket | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [actionNotice, setActionNotice] = useState('');
  const [cancelTargetId, setCancelTargetId] = useState<number | null>(null);
  const [cancelLoading, setCancelLoading] = useState(false);

  const fetchList = useCallback(async (targetPage: number, silent = false) => {
    const seq = ++listSeqRef.current;
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const listRes = await fetchAllPaginatedItems<ResidentTicket>(
        API_ENDPOINTS.TICKETS.MY_TICKETS,
        undefined,
        { pageLimit: 50 }
      );
      if (seq !== listSeqRef.current || !isMountedRef.current) return;
      const historyItems = listRes.items.filter((item) => item.status !== 'COMPLETED');
      const nextTotal = historyItems.length;
      const nextTotalPages = Math.max(1, Math.ceil(nextTotal / PAGE_SIZE));
      const safePage = Math.min(Math.max(1, targetPage), nextTotalPages);
      const startIdx = (safePage - 1) * PAGE_SIZE;
      setTickets(historyItems.slice(startIdx, startIdx + PAGE_SIZE));
      setPage(safePage);
      setTotalPages(nextTotalPages);
      setTotal(nextTotal);
    } catch (err: unknown) {
      if (seq !== listSeqRef.current || !isMountedRef.current) return;
      if (!silent) {
        setError((err as { message?: string })?.message || 'Không thể tải danh sách phiếu.');
      }
    } finally {
      if (seq === listSeqRef.current && isMountedRef.current && !silent) {
        setLoading(false);
      }
    }
  }, []);

  const fetchDetail = useCallback(async (id: number, silent = false) => {
    const seq = ++detailSeqRef.current;
    if (!silent) {
      setDetailLoading(true);
      setDetailError('');
    }
    try {
      const res = (await axiosClient.get(
        API_ENDPOINTS.TICKETS.DETAIL(id)
      )) as unknown as ApiEnvelope<ResidentTicket>;
      if (seq !== detailSeqRef.current || !isMountedRef.current) return;
      setDetailTicket(res?.data ?? null);
    } catch (err: unknown) {
      if (seq !== detailSeqRef.current || !isMountedRef.current) return;
      if (!silent) {
        setDetailError((err as { message?: string })?.message || 'Không thể tải chi tiết phiếu.');
      }
    } finally {
      if (seq === detailSeqRef.current && isMountedRef.current && !silent) {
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
    void fetchList(page);
    const timer = setInterval(() => {
      void fetchList(page, true);
    }, 15000);
    return () => clearInterval(timer);
  }, [fetchList, page]);

  useEffect(() => {
    if (selectedId === null) {
      setDetailTicket(null);
      setDetailError('');
      return;
    }
    void fetchDetail(selectedId);
    const timer = setInterval(() => {
      void fetchDetail(selectedId, true);
    }, 15000);
    return () => clearInterval(timer);
  }, [fetchDetail, selectedId]);

  const handleConfirmCancelTicket = async () => {
    if (cancelTargetId === null || cancelLoading) return;
    setCancelLoading(true);
    setError('');
    try {
      await axiosClient.put(API_ENDPOINTS.TICKETS.TICKET_STATUS(cancelTargetId), {
        status: 'CLOSED',
      });
      if (!isMountedRef.current) return;
      const cancelledId = cancelTargetId;
      setCancelTargetId(null);
      setActionNotice(`Đã hủy phiếu sự cố #${cancelledId}.`);
      if (selectedId === cancelledId) {
        void fetchDetail(cancelledId, true);
      }
      void fetchList(page, true);
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setError((err as { message?: string })?.message || 'Không thể hủy phiếu sự cố lúc này.');
    } finally {
      if (isMountedRef.current) {
        setCancelLoading(false);
      }
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">
          Lịch sử các phiếu sự cố đã gửi và đã nghiệm thu (các phiếu chờ nghiệm thu hiển thị tại mục Nghiệm thu & đánh giá).
        </p>
      </div>

      {error && <AlertBanner type="error" message={error} onClose={() => setError('')} />}
      {actionNotice && <AlertBanner type="success" message={actionNotice} onClose={() => setActionNotice('')} />}

      {loading && tickets.length === 0 ? (
        <Card>
          <CardContent>
            <div className="py-10 flex justify-center">
              <LoadingSpinner size="lg" text="Đang tải danh sách phiếu..." />
            </div>
          </CardContent>
        </Card>
      ) : tickets.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              title="Chưa có lịch sử sự cố"
              description="Hiện chưa có phiếu sự cố nào trong lịch sử."
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {tickets.map((ticket) => (
            <Card key={ticket.id} className={statusLeftBorderClass(ticket.status)}>
              <CardContent className="h-full">
                <div className="flex flex-col h-full justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        #{ticket.id} — {ticket.title || formatTicketCategoryLabel(ticket.category)}
                      </span>
                      <Badge variant={statusBadgeVariant(ticket.status)} dot>
                        {getResidentTicketStatusLabel(ticket.status)}
                      </Badge>
                    </div>
                    <div className="text-xs text-slate-500">
                      Vị trí: {ticket.roomId === null ? 'Khu vực chung' : ticket.room?.roomNumber ? `Phòng ${ticket.room.roomNumber}` : 'Căn hộ của bạn'} · Ngày gửi: {formatResidentDate(ticket.createdAt)}
                    </div>
                    {ticket.isDuplicate && (
                      <Badge variant="warning">Trùng lặp trong 24h</Badge>
                    )}
                    <p className="text-sm text-slate-700 line-clamp-2">{ticket.description}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setSelectedId(ticket.id)}
                    >
                      Xem chi tiết #{ticket.id}
                    </Button>
                    {ticket.status === 'PENDING' && (
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => setCancelTargetId(ticket.id)}
                      >
                        Hủy phiếu
                      </Button>
                    )}
                  </div>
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
          setSelectedId(null);
          void fetchList(page, true);
        }}
        title={selectedId !== null ? `Chi tiết phiếu sự cố #${selectedId}` : ''}
        maxWidth="lg"
        footer={
          <div className="flex flex-wrap gap-2">
            {detailTicket?.status === 'PENDING' && (
              <Button
                variant="danger"
                onClick={() => setCancelTargetId(detailTicket.id)}
              >
                Hủy phiếu
              </Button>
            )}
            {selectedId !== null && (
              <Button
                variant="secondary"
                isLoading={detailLoading}
                onClick={() => void fetchDetail(selectedId)}
              >
                Cập nhật tiến độ
              </Button>
            )}
            <Button
              variant="primary"
              onClick={() => {
                setSelectedId(null);
                void fetchList(page, true);
              }}
            >
              Đóng
            </Button>
          </div>
        }
      >
        {detailLoading && !detailTicket ? (
          <div className="py-8 flex justify-center">
            <LoadingSpinner text="Đang tải tiến độ xử lý..." />
          </div>
        ) : detailError ? (
          <AlertBanner type="error" message={detailError} />
        ) : detailTicket ? (
          <div className="space-y-4">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1 text-sm">
              <div className="flex justify-between gap-2 items-center">
                <span className="font-bold text-slate-900">
                  {detailTicket.title || formatTicketCategoryLabel(detailTicket.category)}
                </span>
                <Badge variant={statusBadgeVariant(detailTicket.status)} dot>
                  {getResidentTicketStatusLabel(detailTicket.status)}
                </Badge>
              </div>
              <p className="text-slate-700 whitespace-pre-wrap">{detailTicket.description}</p>
              <div className="text-xs text-slate-500 pt-1">
                Thợ phụ trách: <strong>{detailTicket.technician?.fullName || 'Chưa được gán thợ'}</strong>
                {detailTicket.technician?.phone ? ` · SĐT: ${detailTicket.technician.phone}` : ''}
                {' · '}Cập nhật: {formatResidentDate(detailTicket.updatedAt)}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-sm font-semibold text-slate-800">
                Tiến độ xử lý (tự cập nhật mỗi 15 giây)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {RESIDENT_TICKET_STEPS.map((step) => {
                  const current = detailTicket.status === step.status;
                  return (
                    <div
                      key={step.status}
                      className={`p-2.5 rounded-lg border text-xs font-semibold text-center ${
                        current
                          ? 'bg-indigo-50 border-indigo-500 text-indigo-800'
                          : 'bg-white border-slate-200 text-slate-500'
                      }`}
                    >
                      {step.label}
                      {current ? ' (Hiện tại)' : ''}
                    </div>
                  );
                })}
              </div>
            </div>

            {detailTicket.materials && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-sm">
                <div className="font-semibold text-amber-900 mb-1">Vật tư sửa chữa đã kê khai</div>
                <p className="text-amber-800 whitespace-pre-wrap">{detailTicket.materials}</p>
              </div>
            )}

            {(() => {
              const incidentMediaUrls = getTicketIncidentMediaUrls(detailTicket);
              if (incidentMediaUrls.length === 0) return null;
              return (
                <div>
                  <div className="text-xs font-semibold text-slate-600 mb-1">
                    {incidentMediaUrls.length > 1
                      ? `Ảnh hiện trạng bạn gửi (${incidentMediaUrls.length} ảnh)`
                      : 'Ảnh hiện trạng bạn gửi'}
                  </div>
                  <div className={`grid gap-2 ${incidentMediaUrls.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
                    {incidentMediaUrls.map((url, idx) => (
                      <SecureMediaViewer
                        key={`${detailTicket.id}-incident-${idx}-${url}`}
                        mediaUrl={url}
                        alt={`Hiện trạng #${detailTicket.id} (${idx + 1}/${incidentMediaUrls.length})`}
                      />
                    ))}
                  </div>
                </div>
              );
            })()}

            {detailTicket.completedMediaUrl && /^https?:\/\//i.test(detailTicket.completedMediaUrl) && (
              <div>
                <div className="text-xs font-semibold text-emerald-700 mb-1">Ảnh/video nghiệm thu sau sửa chữa</div>
                <SecureMediaViewer
                  mediaUrl={detailTicket.completedMediaUrl}
                  alt={`Nghiệm thu #${detailTicket.id}`}
                />
              </div>
            )}

            {detailTicket.rating != null && (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-sm">
                <div className="font-semibold text-slate-800">
                  Đánh giá nghiệm thu: {detailTicket.rating}/5 sao
                </div>
                {detailTicket.ratingComment && (
                  <p className="text-slate-600 mt-1 italic">"{detailTicket.ratingComment}"</p>
                )}
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        isOpen={cancelTargetId !== null}
        onClose={() => !cancelLoading && setCancelTargetId(null)}
        onConfirm={handleConfirmCancelTicket}
        title="Xác Nhận Hủy Phiếu Sự Cố"
        message={`Bạn có chắc muốn hủy phiếu sự cố #${cancelTargetId}? Phiếu sẽ chuyển sang trạng thái Đã đóng và không được điều phối kỹ thuật viên nữa.`}
        confirmLabel="Xác nhận hủy phiếu"
        confirmVariant="danger"
        isLoading={cancelLoading}
      />
    </div>
  );
};
