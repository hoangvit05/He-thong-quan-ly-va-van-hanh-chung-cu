import React, { useCallback, useEffect, useRef, useState } from 'react';
import axiosClient from '../../api/axiosClient';
import { API_ENDPOINTS } from '../../api/endpoints';
import { ApiEnvelope } from '../../utils/auth';
import {
  RESIDENT_INVOICE_STATUS_LABELS,
  ResidentInvoice,
  ResidentVietQr,
  computeResidentRemainingAmount,
  formatResidentDate,
  formatResidentMoney,
  friendlyVietQrError,
  getResidentInvoiceDueInfo,
  isSafeHttpsQrUrl,
  normalizeResidentMonth,
} from '../../utils/residentPortal';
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

function invoiceBadgeVariant(
  status: string,
  isAlert: boolean
): 'warning' | 'danger' | 'sky' | 'success' | 'neutral' {
  if (isAlert) return 'danger';
  switch (status) {
    case 'UNPAID':
      return 'warning';
    case 'PARTIALLY_PAID':
      return 'sky';
    case 'PAID':
      return 'success';
    default:
      return 'neutral';
  }
}

function invoiceLeftBorderClass(status: string): string {
  switch (status) {
    case 'UNPAID':
      return 'border-l-4 border-l-amber-500';
    case 'PARTIALLY_PAID':
      return 'border-l-4 border-l-sky-500';
    case 'PAID':
      return 'border-l-4 border-l-emerald-500';
    default:
      return 'border-l-4 border-l-slate-300';
  }
}

export const ResidentInvoicesPage: React.FC = () => {
  const isMountedRef = useRef(true);
  const listSeqRef = useRef(0);
  const qrSeqRef = useRef(0);

  const [monthInput, setMonthInput] = useState('');
  const [filterMonth, setFilterMonth] = useState('');
  const [filterError, setFilterError] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [invoices, setInvoices] = useState<ResidentInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedInvoice, setSelectedInvoice] = useState<ResidentInvoice | null>(null);
  const [qrData, setQrData] = useState<ResidentVietQr | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState('');
  const [qrImageError, setQrImageError] = useState(false);

  const fetchInvoices = useCallback(async (targetPage: number, monthFilter: string) => {
    const seq = ++listSeqRef.current;
    setLoading(true);
    setError('');
    try {
      const query = `?page=${targetPage}&limit=20${
        monthFilter ? `&month=${encodeURIComponent(monthFilter)}` : ''
      }`;
      const res = (await axiosClient.get(
        `${API_ENDPOINTS.INVOICES.MY_INVOICE}${query}`
      )) as unknown as ApiEnvelope<ResidentInvoice[]>;
      if (seq !== listSeqRef.current || !isMountedRef.current) return;
      setInvoices(Array.isArray(res?.data) ? res.data : []);
      setPage(res?.pagination?.page ?? targetPage);
      setTotalPages(Math.max(1, res?.pagination?.totalPages ?? 1));
      setTotal(res?.pagination?.total ?? 0);
    } catch (err: unknown) {
      if (seq !== listSeqRef.current || !isMountedRef.current) return;
      setError((err as { message?: string })?.message || 'Không thể tải danh sách hóa đơn.');
    } finally {
      if (seq === listSeqRef.current && isMountedRef.current) {
        setLoading(false);
      }
    }
  }, []);

  const fetchVietQr = useCallback(async (invoiceId: number) => {
    const seq = ++qrSeqRef.current;
    setQrLoading(true);
    setQrError('');
    setQrImageError(false);
    try {
      const res = (await axiosClient.get(
        API_ENDPOINTS.INVOICES.VIETQR(invoiceId)
      )) as unknown as ApiEnvelope<ResidentVietQr>;
      if (seq !== qrSeqRef.current || !isMountedRef.current) return;
      setQrData(res?.data ?? null);
    } catch (err: unknown) {
      if (seq !== qrSeqRef.current || !isMountedRef.current) return;
      const rawMsg = (err as { message?: string })?.message || 'Không thể tải thông tin thanh toán VietQR.';
      setQrError(friendlyVietQrError(rawMsg));
    } finally {
      if (seq === qrSeqRef.current && isMountedRef.current) {
        setQrLoading(false);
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
    void fetchInvoices(page, filterMonth);
  }, [fetchInvoices, page, filterMonth]);

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeResidentMonth(monthInput);
    if (normalized === null) {
      setFilterError('Nhập tháng theo dạng 2026-11 hoặc 11/2026.');
      return;
    }
    setFilterError('');
    if (normalized === filterMonth && page === 1) {
      void fetchInvoices(1, filterMonth);
    } else {
      setFilterMonth(normalized);
      setPage(1);
    }
  };

  const handleClearFilter = () => {
    setMonthInput('');
    setFilterError('');
    if (!filterMonth && page === 1) {
      void fetchInvoices(1, '');
    } else {
      setFilterMonth('');
      setPage(1);
    }
  };

  const openInvoiceDetail = (invoice: ResidentInvoice) => {
    setSelectedInvoice(invoice);
    setQrData(null);
    void fetchVietQr(invoice.id);
  };

  const selectedDueInfo = selectedInvoice ? getResidentInvoiceDueInfo(selectedInvoice) : null;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <FeatureHeader
        accent="emerald"
        eyebrow="Tài chính căn hộ"
        icon=""
        title="Hóa đơn căn hộ"
        description="Theo dõi phí sinh hoạt hàng tháng, lịch sử thanh toán và thông tin chuyển khoản VietQR"
      />

      <Card className="border-t-4 border-t-emerald-500">
        <CardContent>
          <form onSubmit={handleLookup} className="space-y-3">
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[220px]">
                <label htmlFor="res-invoice-month" className="block text-sm font-semibold text-slate-700 mb-1">
                  Tra cứu theo tháng (YYYY-MM hoặc MM/YYYY)
                </label>
                <input
                  id="res-invoice-month"
                  type="text"
                  maxLength={32}
                  value={monthInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    setMonthInput(val);
                    setFilterError('');
                    if (!val.trim() && filterMonth) {
                      setFilterMonth('');
                      setPage(1);
                    }
                  }}
                  placeholder="2026-11 hoặc 11/2026"
                  className="w-full min-h-[44px] border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <Button type="submit" variant="primary" disabled={loading}>
                Tra cứu
              </Button>
              <Button type="button" variant="secondary" onClick={handleClearFilter}>
                Xóa bộ lọc
              </Button>
            </div>
            {filterError && <AlertBanner type="error" message={filterError} />}
            <div className="text-xs text-slate-500">
              {filterMonth ? `Đang lọc tháng ${filterMonth}` : 'Đang xem tất cả hóa đơn'}
            </div>
          </form>
        </CardContent>
      </Card>

      {error && <AlertBanner type="error" message={error} onClose={() => setError('')} />}

      {loading && invoices.length === 0 ? (
        <Card>
          <CardContent>
            <div className="py-10 flex justify-center">
              <LoadingSpinner size="lg" text="Đang tải hóa đơn căn hộ..." />
            </div>
          </CardContent>
        </Card>
      ) : invoices.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              title="Chưa có hóa đơn"
              description="Chưa có hóa đơn nào phù hợp với khoảng thời gian đã chọn."
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {invoices.map((invoice) => {
            const remaining = computeResidentRemainingAmount(invoice.totalAmount, invoice.paidAmount);
            const dueInfo = getResidentInvoiceDueInfo(invoice);
            return (
              <Card
                key={invoice.id}
                className={
                  dueInfo.isAlert
                    ? '!border-2 !border-red-500 ring-2 ring-red-200/80 bg-red-50/20'
                    : invoiceLeftBorderClass(invoice.status)
                }
              >
                <CardContent className="h-full">
                  <div className="flex flex-col h-full justify-between gap-4">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-base font-bold text-slate-900">Tháng {invoice.month}</span>
                        <Badge variant={invoiceBadgeVariant(invoice.status, dueInfo.isAlert)} dot>
                          {RESIDENT_INVOICE_STATUS_LABELS[invoice.status] || invoice.status}
                        </Badge>
                      </div>
                      <dl className="space-y-1.5 text-sm">
                        <div className="flex justify-between">
                          <dt className="text-slate-500">Tổng tiền</dt>
                          <dd className="font-bold text-slate-900">{formatResidentMoney(invoice.totalAmount)}</dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-500">Đã thanh toán</dt>
                          <dd className="font-semibold text-emerald-700">{formatResidentMoney(invoice.paidAmount)}</dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-500">Còn thiếu</dt>
                          <dd className="font-semibold text-rose-600">{formatResidentMoney(remaining)}</dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-500">Hạn thanh toán</dt>
                          <dd className={dueInfo.isAlert ? 'font-semibold text-red-600' : 'text-slate-700'}>
                            {formatResidentDate(invoice.dueDate)}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-500">Thời hạn thanh toán</dt>
                          <dd
                            className={
                              dueInfo.isAlert
                                ? 'font-bold text-red-600'
                                : dueInfo.state === 'paid'
                                ? 'font-semibold text-emerald-700'
                                : 'font-medium text-slate-700'
                            }
                          >
                            {dueInfo.shortLabel}
                          </dd>
                        </div>
                      </dl>
                      {dueInfo.isAlert && (
                        <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">
                          Cảnh báo: {dueInfo.label}. Vui lòng thanh toán sớm.
                        </div>
                      )}
                    </div>

                    <Button variant="primary" size="sm" onClick={() => openInvoiceDetail(invoice)}>
                      Xem chi tiết và thanh toán
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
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
        isOpen={selectedInvoice !== null}
        onClose={() => {
          setSelectedInvoice(null);
          void fetchInvoices(page, filterMonth);
        }}
        title={selectedInvoice ? `Chi tiết hóa đơn tháng ${selectedInvoice.month}` : ''}
        maxWidth="lg"
        footer={
          selectedInvoice ? (
            <div className="flex gap-2">
              <Button
                variant="secondary"
                isLoading={qrLoading}
                onClick={() => void fetchVietQr(selectedInvoice.id)}
              >
                Kiểm tra lại thanh toán
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  setSelectedInvoice(null);
                  void fetchInvoices(page, filterMonth);
                }}
              >
                Đóng
              </Button>
            </div>
          ) : undefined
        }
      >
        {selectedInvoice && (
          <div className="space-y-4">
            {selectedDueInfo?.isAlert && (
              <AlertBanner
                type="error"
                message={`Cảnh báo: ${selectedDueInfo.label}. Vui lòng thanh toán sớm.`}
              />
            )}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Phí quản lý</span>
                <span className="font-medium">{formatResidentMoney(selectedInvoice.managementFee)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Phí gửi xe</span>
                <span className="font-medium">{formatResidentMoney(selectedInvoice.parkingFee)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tiền nước</span>
                <span className="font-medium">{formatResidentMoney(selectedInvoice.waterFee)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tiền điện</span>
                <span className="font-medium">{formatResidentMoney(selectedInvoice.otherFee)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 font-bold text-slate-900">
                <span>Tổng tiền</span>
                <span>{formatResidentMoney(selectedInvoice.totalAmount)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Đã thanh toán</span>
                <span className="font-semibold text-emerald-700">
                  {formatResidentMoney(qrData?.paidAmount ?? selectedInvoice.paidAmount)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Còn thiếu</span>
                <span className="font-semibold text-rose-600">
                  {formatResidentMoney(
                    qrData?.remainingAmount ??
                      computeResidentRemainingAmount(selectedInvoice.totalAmount, selectedInvoice.paidAmount)
                  )}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Hạn thanh toán</span>
                <span className={selectedDueInfo?.isAlert ? 'font-semibold text-red-600' : ''}>
                  {formatResidentDate(selectedInvoice.dueDate)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Thời hạn thanh toán</span>
                <span
                  className={
                    selectedDueInfo?.isAlert
                      ? 'font-bold text-red-600'
                      : selectedDueInfo?.state === 'paid'
                      ? 'font-semibold text-emerald-700'
                      : 'font-medium text-slate-700'
                  }
                >
                  {selectedDueInfo?.shortLabel}
                </span>
              </div>
            </div>

            {qrLoading ? (
              <div className="py-6 flex justify-center">
                <LoadingSpinner text="Đang tải thông tin chuyển khoản VietQR..." />
              </div>
            ) : qrError ? (
              <AlertBanner type="error" message={qrError} />
            ) : qrData ? (
              <div className="p-4 rounded-xl border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">
                    {qrData.isFullyPaid ? 'Đã thanh toán đầy đủ' : 'Chuyển khoản VietQR'}
                  </span>
                  <span className="text-sm font-bold text-rose-600">
                    Còn thiếu: {formatResidentMoney(qrData.remainingAmount)}
                  </span>
                </div>

                {!qrData.isFullyPaid && (
                  <>
                    {isSafeHttpsQrUrl(qrData.vietQrUrl) && !qrImageError ? (
                      <div className="flex justify-center p-3 bg-white rounded-xl border border-slate-200">
                        <img
                          src={qrData.vietQrUrl!}
                          alt="Mã VietQR thanh toán hóa đơn"
                          onError={() => setQrImageError(true)}
                          className="w-64 h-64 object-contain"
                        />
                      </div>
                    ) : (
                      <AlertBanner
                        type="warning"
                        message="Chưa tải được ảnh VietQR. Vui lòng dùng thông tin chuyển khoản thủ công bên dưới."
                      />
                    )}

                    <dl className="space-y-1.5 text-sm bg-slate-50 p-3 rounded-lg border border-slate-200">
                      {qrData.bankId && (
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-500">Ngân hàng</dt>
                          <dd className="font-semibold">{qrData.bankId}</dd>
                        </div>
                      )}
                      {qrData.accountNo && (
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-500">Số tài khoản</dt>
                          <dd className="font-mono font-semibold">{qrData.accountNo}</dd>
                        </div>
                      )}
                      {qrData.accountName && (
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-500">Chủ tài khoản</dt>
                          <dd className="font-semibold">{qrData.accountName}</dd>
                        </div>
                      )}
                      {qrData.transferContent && (
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-500">Nội dung CK</dt>
                          <dd className="font-mono font-semibold text-indigo-700">{qrData.transferContent}</dd>
                        </div>
                      )}
                    </dl>

                    <p className="text-xs text-slate-500 leading-relaxed">
                      Quét mã để điền thông tin chuyển khoản. Hóa đơn chỉ được cập nhật trạng thái sau khi Ban quản lý đối soát và xác nhận giao dịch thực tế.
                    </p>
                  </>
                )}
              </div>
            ) : null}

            <div className="p-4 rounded-xl border border-slate-200 space-y-2">
              <div className="text-sm font-bold text-slate-900">Lịch sử thanh toán</div>
              {selectedInvoice.payments?.length ? (
                <ul className="divide-y divide-slate-100 text-sm">
                  {selectedInvoice.payments.map((payment) => (
                    <li key={payment.id} className="py-2 flex justify-between gap-2">
                      <span className="text-slate-600">
                        {formatResidentDate(payment.paidAt)} ·{' '}
                        {payment.paymentMethod === 'VIETQR'
                          ? 'VietQR'
                          : payment.paymentMethod === 'BANK_TRANSFER'
                          ? 'Chuyển khoản ngân hàng'
                          : payment.paymentMethod === 'CASH'
                          ? 'Tiền mặt'
                          : payment.paymentMethod}
                      </span>
                      <span className="font-semibold text-emerald-700">
                        +{formatResidentMoney(payment.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-500">Chưa có giao dịch được ghi nhận.</p>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default ResidentInvoicesPage;
