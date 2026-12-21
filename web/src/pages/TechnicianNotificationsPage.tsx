import React, { useCallback, useEffect, useRef, useState } from 'react';
import axiosClient from '../api/axiosClient';
import { API_ENDPOINTS } from '../api/endpoints';
import { ApiEnvelope } from '../utils/auth';
import { formatResidentDate, ResidentNotice } from '../utils/residentPortal';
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
} from '../components/common';

export const TechnicianNotificationsPage: React.FC = () => {
  const isMountedRef = useRef(true);
  const fetchSeqRef = useRef(0);

  const [notices, setNotices] = useState<ResidentNotice[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedNotice, setSelectedNotice] = useState<ResidentNotice | null>(null);

  const fetchNotices = useCallback(async (targetPage: number) => {
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    setError('');
    try {
      const res = (await axiosClient.get(
        `${API_ENDPOINTS.NOTIFICATIONS.LIST}?page=${targetPage}&limit=10`
      )) as unknown as ApiEnvelope<ResidentNotice[]>;
      if (seq !== fetchSeqRef.current || !isMountedRef.current) return;
      setNotices(Array.isArray(res?.data) ? res.data : []);
      setPage(res?.pagination?.page ?? targetPage);
      setTotalPages(Math.max(1, res?.pagination?.totalPages ?? 1));
      setTotal(res?.pagination?.total ?? 0);
    } catch (err: unknown) {
      if (seq !== fetchSeqRef.current || !isMountedRef.current) return;
      setError((err as { message?: string })?.message || 'Không thể tải bảng tin tòa nhà.');
    } finally {
      if (seq === fetchSeqRef.current && isMountedRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    void fetchNotices(page);
    return () => {
      isMountedRef.current = false;
    };
  }, [fetchNotices, page]);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <FeatureHeader
        accent="cyan"
        eyebrow="Bảng tin tòa nhà"
        icon="📢"
        title="Bảng tin tòa nhà"
        description="Thông báo chung toàn tòa nhà dành cho kỹ thuật viên (lịch cắt điện/nước, bảo trì)"
        actions={
          <Button variant="secondary" size="sm" isLoading={loading} onClick={() => void fetchNotices(page)}>
            Tải lại
          </Button>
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
              title="Chưa có thông báo chung nào"
              description="Hiện chưa có thông báo toàn tòa nhà nào được Ban Quản Lý phát hành."
            />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {notices.map((notice) => (
            <Card key={notice.id} className="border-l-4 border-l-cyan-500 hover:border-y-cyan-300 hover:border-r-cyan-300">
              <CardContent className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="cyan">Toàn tòa nhà</Badge>
                  <span className="text-xs text-slate-500">{formatResidentDate(notice.createdAt)}</span>
                </div>
                <h3 className="text-base font-bold text-slate-900">{notice.title}</h3>
                <p className="text-sm text-slate-600 line-clamp-3 whitespace-pre-wrap">{notice.content}</p>
                <div className="pt-1">
                  <Button variant="secondary" size="sm" onClick={() => setSelectedNotice(notice)}>
                    Đọc chi tiết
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
            Đóng
          </Button>
        }
      >
        {selectedNotice && (
          <div className="space-y-3">
            <div className="text-xs text-slate-500 flex items-center justify-between">
              <Badge variant="primary">Toàn tòa nhà</Badge>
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

export default TechnicianNotificationsPage;
