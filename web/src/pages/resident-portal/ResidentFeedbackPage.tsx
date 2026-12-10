import React, { useCallback, useEffect, useRef, useState } from 'react';
import axiosClient from '../../api/axiosClient';
import { API_ENDPOINTS } from '../../api/endpoints';
import { ApiEnvelope } from '../../utils/auth';
import {
  ResidentFeedback,
  formatResidentDate,
  validateResidentFeedbackInput,
} from '../../utils/residentPortal';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  EmptyState,
  LoadingSpinner,
  Pagination,
} from '../../components/common';

export const ResidentFeedbackPage: React.FC = () => {
  const isMountedRef = useRef(true);
  const listSeqRef = useRef(0);
  const submitLockRef = useRef(false);

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState('');

  const [items, setItems] = useState<ResidentFeedback[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');

  const fetchMyFeedback = useCallback(async (targetPage: number, silent = false) => {
    const seq = ++listSeqRef.current;
    if (!silent) {
      setLoading(true);
      setListError('');
    }
    try {
      const res = (await axiosClient.get(
        `${API_ENDPOINTS.FEEDBACK.MY_FEEDBACK}?page=${targetPage}&limit=10`
      )) as unknown as ApiEnvelope<ResidentFeedback[]>;
      if (seq !== listSeqRef.current || !isMountedRef.current) return;
      setItems(Array.isArray(res?.data) ? res.data : []);
      setPage(res?.pagination?.page ?? targetPage);
      setTotalPages(Math.max(1, res?.pagination?.totalPages ?? 1));
      setTotal(res?.pagination?.total ?? 0);
    } catch (err: unknown) {
      if (seq !== listSeqRef.current || !isMountedRef.current) return;
      if (!silent) {
        setListError((err as { message?: string })?.message || 'Không thể tải danh sách góp ý.');
      }
    } finally {
      if (seq === listSeqRef.current && isMountedRef.current && !silent) {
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
    void fetchMyFeedback(page);
    const timer = setInterval(() => {
      void fetchMyFeedback(page, true);
    }, 30000);
    return () => clearInterval(timer);
  }, [fetchMyFeedback, page]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || submitting) return;

    const validationMsg = validateResidentFeedbackInput(title, content);
    if (validationMsg) {
      setSubmitError(validationMsg);
      setSubmitSuccess('');
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setSubmitError('');
    setSubmitSuccess('');

    try {
      const res = (await axiosClient.post(API_ENDPOINTS.FEEDBACK.SUBMIT, {
        title: title.trim(),
        content: content.trim(),
      })) as unknown as ApiEnvelope<ResidentFeedback>;

      if (!isMountedRef.current) return;
      const createdId = res?.data?.id;
      setSubmitSuccess(createdId ? `Đã tiếp nhận góp ý #${createdId}.` : 'Đã gửi góp ý thành công.');
      setTitle('');
      setContent('');
      if (page === 1) {
        void fetchMyFeedback(1);
      } else {
        setPage(1);
      }
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setSubmitError((err as { message?: string })?.message || 'Không thể gửi góp ý lúc này.');
    } finally {
      submitLockRef.current = false;
      if (isMountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Góp ý của tôi</h1>
          <p className="text-sm text-slate-500 mt-1">
            Gửi ý kiến đóng góp, phản ánh dịch vụ tới Ban Quản Lý và theo dõi phản hồi
          </p>
        </div>
        <Button variant="secondary" isLoading={loading} onClick={() => void fetchMyFeedback(page)}>
          Tải lại góp ý
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Gửi góp ý mới</CardTitle>
        </CardHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {submitError && (
            <AlertBanner type="error" message={submitError} onClose={() => setSubmitError('')} />
          )}
          {submitSuccess && (
            <AlertBanner type="success" message={submitSuccess} onClose={() => setSubmitSuccess('')} />
          )}

          <div>
            <label htmlFor="res-fb-title" className="block text-sm font-semibold text-slate-700 mb-1">
              Tiêu đề góp ý (3–200 ký tự) <span className="text-rose-500">*</span>
            </label>
            <input
              id="res-fb-title"
              type="text"
              required
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={submitting}
              placeholder="Ví dụ: Đề xuất bổ sung đèn chiếu sáng hành lang tầng 5"
              className="w-full min-h-[44px] border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="res-fb-content" className="block text-sm font-semibold text-slate-700 mb-1">
              Nội dung góp ý (5–2000 ký tự) <span className="text-rose-500">*</span>
            </label>
            <textarea
              id="res-fb-content"
              rows={4}
              required
              maxLength={2000}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              disabled={submitting}
              placeholder="Nhập chi tiết ý kiến hoặc đề xuất của bạn..."
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex justify-end">
            <Button type="submit" variant="primary" isLoading={submitting}>
              Gửi góp ý
            </Button>
          </div>
        </form>
      </Card>

      {listError && <AlertBanner type="error" message={listError} onClose={() => setListError('')} />}

      {loading && items.length === 0 ? (
        <Card>
          <div className="py-10 flex justify-center">
            <LoadingSpinner size="lg" text="Đang tải danh sách góp ý..." />
          </div>
        </Card>
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            title="Chưa có góp ý nào"
            description="Bạn chưa gửi góp ý hoặc phản ánh nào tới Ban quản lý."
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {items.map((fb) => (
            <Card key={fb.id}>
              <div className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      #{fb.id} — {fb.title}
                    </h3>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Ngày gửi: {formatResidentDate(fb.createdAt)}
                    </div>
                  </div>
                  <Badge variant={fb.isResolved ? 'success' : 'warning'} dot>
                    {fb.isResolved ? 'Đã giải quyết' : 'Đang xử lý'}
                  </Badge>
                </div>

                <p className="text-sm text-slate-700 whitespace-pre-wrap">{fb.content}</p>

                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-sm">
                  <div className="font-semibold text-slate-800 mb-1">
                    Phản hồi của Ban quản lý
                    {fb.repliedAt ? ` (${formatResidentDate(fb.repliedAt)})` : ''}
                  </div>
                  <p className="text-slate-600 whitespace-pre-wrap">
                    {fb.reply || 'Chưa có phản hồi.'}
                  </p>
                </div>
              </div>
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
    </div>
  );
};

export default ResidentFeedbackPage;
