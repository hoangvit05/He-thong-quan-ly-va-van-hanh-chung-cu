import React, { useCallback, useEffect, useRef, useState } from 'react';
import axiosClient from '../../api/axiosClient';
import { API_ENDPOINTS } from '../../api/endpoints';
import { ApiEnvelope } from '../../utils/auth';
import {
  ResidentNotice,
  formatResidentDate,
} from '../../utils/residentPortal';
import { useResidentNotificationSocket } from '../../utils/useResidentNotificationSocket';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  FeatureHeader,
  LoadingSpinner,
  Modal,
  Pagination,
} from '../../components/common';

export const ResidentNotificationsPage: React.FC = () => {
  const isMountedRef = useRef(true);
  const fetchSeqRef = useRef(0);

  const [notices, setNotices] = useState<ResidentNotice[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedNotice, setSelectedNotice] = useState<ResidentNotice | null>(null);

  const fetchNotices = useCallback(async (targetPage: number, silent = false) => {
    const seq = ++fetchSeqRef.current;
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const res = (await axiosClient.get(
        `${API_ENDPOINTS.NOTIFICATIONS.LIST}?page=${targetPage}&limit=20`
      )) as unknown as ApiEnvelope<ResidentNotice[]>;
      if (seq !== fetchSeqRef.current || !isMountedRef.current) return;
      setNotices(Array.isArray(res?.data) ? res.data : []);
      setPage(res?.pagination?.page ?? targetPage);
      setTotalPages(Math.max(1, res?.pagination?.totalPages ?? 1));
      setTotal(res?.pagination?.total ?? 0);
    } catch (err: unknown) {
      if (seq !== fetchSeqRef.current || !isMountedRef.current) return;
      if (!silent) {
        setError((err as { message?: string })?.message || 'Không thể tải bảng tin tòa nhà.');
      }
    } finally {
      if (seq === fetchSeqRef.current && isMountedRef.current && !silent) {
        setLoading(false);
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
    void fetchNotices(page);
  }, [fetchNotices, page]);

  const handleRealtimeRefresh = useCallback(
    (reason: 'connect' | 'notification:new') => {
      if (reason === 'notification:new') {
        if (page !== 1) {
          setPage(1);
        } else {
          void fetchNotices(1, true);
        }
      } else {
        void fetchNotices(page, true);
      }
    },
    [fetchNotices, page]
  );

  const socketConnected = useResidentNotificationSocket(handleRealtimeRefresh);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <FeatureHeader
        accent="cyan"
        eyebrow="Bảng tin tòa nhà"
        icon="🔔"
        title="Bảng tin tòa nhà"
        description="Thông báo chung và tin gửi riêng cho căn hộ của bạn"
        actions={
          <>
            <Badge variant={socketConnected ? 'success' : 'neutral'} dot>
              {socketConnected ? 'Đang nhận cập nhật trực tiếp' : 'Cập nhật thủ công'}
            </Badge>
            <Button
              variant="secondary"
              size="sm"
              isLoading={loading}
              onClick={() => void fetchNotices(page)}
            >
              Tải lại bảng tin
            </Button>
          </>
        }
      />

      {error && <AlertBanner type="error" message={error} onClose={() => setError('')} />}

      {loading && notices.length === 0 ? (
        <Card>
          <CardContent>
            <div className="py-10 flex justify-center">
              <LoadingSpinner size="lg" text="Đang tải thông báo tòa nhà..." />
            </div>
          </CardContent>
        </Card>
      ) : notices.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              title="Chưa có thông báo nào"
              description="Hiện tại chưa có thông báo nào trên trang này."
            />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {notices.map((notice) => (
            <Card
              key={notice.id}
              className={
                notice.targetRoom
                  ? 'border-l-4 border-l-violet-500'
                  : 'border-l-4 border-l-cyan-500'
              }
            >
              <CardContent className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant={notice.targetRoom ? 'violet' : 'cyan'}>
                    {notice.targetRoom ? `Căn hộ ${notice.targetRoom}` : 'Toàn tòa nhà'}
                  </Badge>
                  <span className="text-xs text-slate-500">{formatResidentDate(notice.createdAt)}</span>
                </div>
                <h3 className="text-base font-bold text-slate-900">{notice.title}</h3>
                <p className="text-sm text-slate-600 line-clamp-3 whitespace-pre-wrap">{notice.content}</p>
                <div className="pt-1">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setSelectedNotice(notice)}
                  >
                    Đọc thông báo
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
        isOpen={selectedNotice !== null}
        onClose={() => setSelectedNotice(null)}
        title={selectedNotice?.title || 'Chi tiết thông báo'}
        maxWidth="lg"
        footer={
          <Button variant="primary" onClick={() => setSelectedNotice(null)}>
            Đóng thông báo
          </Button>
        }
      >
        {selectedNotice && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <Badge variant={selectedNotice.targetRoom ? 'violet' : 'cyan'}>
                {selectedNotice.targetRoom ? `Căn hộ ${selectedNotice.targetRoom}` : 'Toàn tòa nhà'}
              </Badge>
              <span>
                {formatResidentDate(selectedNotice.createdAt)} ·{' '}
                {selectedNotice.author?.fullName || selectedNotice.author?.username || 'Ban quản lý'}
              </span>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
              {selectedNotice.content}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default ResidentNotificationsPage;
