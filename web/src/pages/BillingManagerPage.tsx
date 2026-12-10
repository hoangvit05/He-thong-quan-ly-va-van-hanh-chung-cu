// =========================================================================
// TRANG QUẢN LÝ HÓA ĐƠN & ĐỐI SOÁT THANH TOÁN (BILLING MANAGER PAGE)
// Phụ trách: Thành viên Đức (Senior React + TypeScript Frontend Developer)
// Phạm vi: web/src/pages/BillingManagerPage.tsx
// Chuẩn hóa: Civic Clarity + Warm Modern Design System (WCAG 2.2 AA)
// Đặc tả an toàn:
//   1. Decimal Precision: Tính toán tiền tệ chính xác qua cents (chặn sai số float).
//   2. Anti-Race Condition: Request Sequence Counters độc lập.
//   3. Chống nộp thừa (Overpayment Guard) & Kiểm soát chuyển trạng thái.
//   4. Chống trùng lặp: Bắt lỗi 409 chuẩn: "Căn hộ này đã được lập hóa đơn tháng này rồi".
//   5. Đối soát thanh toán minh bạch: Không tự động chuyển PAID chỉ vì có mã QR.
// =========================================================================

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import axiosClient from '../api/axiosClient';
import { API_ENDPOINTS } from '../api/endpoints';
import { ApiEnvelope, getStoredUser } from '../utils/auth';
import {
  clearPaymentIdempotencyKey,
  getOrCreatePaymentIdempotencyKey,
} from '../utils/idempotency';
import { fetchAllPaginatedItems, formatPaginationWarning } from '../utils/apiPagination';
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  StatCard,
  Badge,
  Pagination,
  LoadingSpinner,
  EmptyState,
  AlertBanner,
} from '../components/common';
import {
  ApiErrorShape,
  CreateInvoiceFormData,
  InvoiceItem,
  InvoiceStatusType,
  PaginationMeta,
  PayFormData,
  PaymentMethodType,
  RoomOption,
  VietQrData,
} from './billing/types';
import {
  MAX_SAFE_FEE_CENTS,
  MAX_INVOICE_CENTS,
  MAX_PAYMENT_CENTS,
  parseDecimalToCents,
  toCents,
  subtractMoney,
  centsToApiNumber,
  formatCents,
  formatCurrency,
} from './billing/money';
import { CreateInvoiceModal } from './billing/CreateInvoiceModal';
import { VietQrModal } from './billing/VietQrModal';
import { PaymentReconciliationModal } from './billing/PaymentReconciliationModal';
import { PaymentHistoryModal } from './billing/PaymentHistoryModal';

export * from './billing/types';
export * from './billing/money';

// -------------------------------------------------------------------------
// COMPONENT CHÍNH: BillingManagerPage
// -------------------------------------------------------------------------

export const BillingManagerPage: React.FC = () => {
  const isMountedRef = useRef<boolean>(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Request Sequence Counters độc lập
  const invoicesListSeqRef = useRef<number>(0);
  const invoicesStatsSeqRef = useRef<number>(0);
  const roomsOptionsSeqRef = useRef<number>(0);

  // STATE: Danh sách & phân trang
  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 15,
    total: 0,
    totalPages: 1,
  });

  // STATE: Bộ lọc
  const [monthFilter, setMonthFilter] = useState<string>('');
  const [roomFilter, setRoomFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [availableRooms, setAvailableRooms] = useState<RoomOption[]>([]);
  const [roomsPaginationWarning, setRoomsPaginationWarning] = useState<string>('');

  // STATE: Thống kê hệ thống độc lập
  const [systemStats, setSystemStats] = useState<{
    totalInvoices: number | null;
    unpaidCount: number | null;
    partiallyPaidCount: number | null;
    incompleteCount: number | null;
    paidCount: number | null;
  }>({
    totalInvoices: null,
    unpaidCount: null,
    partiallyPaidCount: null,
    incompleteCount: null,
    paidCount: null,
  });
  const [systemStatsLoading, setSystemStatsLoading] = useState<boolean>(false);
  const [systemStatsError, setSystemStatsError] = useState<string>('');

  // STATE: Modal Tạo hóa đơn mới
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [createFormData, setCreateFormData] = useState<CreateInvoiceFormData>({
    roomId: '',
    month: new Date().toISOString().slice(0, 7),
    dueDate: '',
    managementFee: '0',
    parkingFee: '0',
    waterFee: '0',
    otherFee: '0',
  });
  const [createSubmitting, setCreateSubmitting] = useState<boolean>(false);
  const [createError, setCreateError] = useState<string>('');
  const [createSuccess, setCreateSuccess] = useState<string>('');

  // STATE: Modal Xem mã VietQR
  const [isQrModalOpen, setIsQrModalOpen] = useState<boolean>(false);
  const [qrLoading, setQrLoading] = useState<boolean>(false);
  const [qrError, setQrError] = useState<string>('');
  const [qrImageError, setQrImageError] = useState<boolean>(false);
  const [qrData, setQrData] = useState<VietQrData | null>(null);
  const [currentQrInvoice, setCurrentQrInvoice] = useState<InvoiceItem | null>(null);

  const createSubmittingRef = useRef<boolean>(false);
  const paySubmittingRef = useRef<boolean>(false);

  // STATE: Modal Đối soát thanh toán
  const [isPayModalOpen, setIsPayModalOpen] = useState<boolean>(false);
  const [payInvoice, setPayInvoice] = useState<InvoiceItem | null>(null);
  const [payFormData, setPayFormData] = useState<PayFormData>({
    paidAmount: '',
    paymentMethod: 'VIETQR' as PaymentMethodType,
    transactionCode: '',
    note: '',
  });
  const [paySubmitting, setPaySubmitting] = useState<boolean>(false);
  const [payError, setPayError] = useState<string>('');
  const [paySuccess, setPaySuccess] = useState<string>('');

  // STATE: Modal Xem lịch sử thanh toán
  const [viewingPaymentsInvoice, setViewingPaymentsInvoice] = useState<InvoiceItem | null>(null);

  // Thông báo toàn trang
  const [actionNotice, setActionNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const parseErrorMessage = (err: unknown, fallback: string): string => {
    if (typeof err === 'object' && err !== null) {
      const apiErr = err as ApiErrorShape;
      if (typeof apiErr.message === 'string' && apiErr.message.trim()) {
        return apiErr.message;
      }
    }
    return fallback;
  };

  // Nạp danh sách căn hộ phục vụ dropdown (tuân thủ giới hạn Backend limit <= 100)
  const fetchRoomsForFilter = useCallback(async () => {
    const seq = ++roomsOptionsSeqRef.current;
    try {
      const roomsRes = await fetchAllPaginatedItems<RoomOption>(API_ENDPOINTS.ROOMS.LIST);

      if (seq !== roomsOptionsSeqRef.current || !isMountedRef.current) return;
      setAvailableRooms(roomsRes.items);
      setRoomsPaginationWarning(
        roomsRes.truncated && !roomsRes.aborted
          ? formatPaginationWarning('căn hộ trong bộ lọc', roomsRes)
          : ''
      );
    } catch {
      // Giữ danh sách cũ nếu lỗi cục bộ
    }
  }, []);

  // Nạp thống kê độc lập toàn hệ thống
  const fetchSystemStats = useCallback(async () => {
    const seq = ++invoicesStatsSeqRef.current;
    setSystemStatsLoading(true);
    setSystemStatsError('');

    try {
      const [totalRes, unpaidRes, partialRes, paidRes] = await Promise.allSettled([
        axiosClient.get(`${API_ENDPOINTS.INVOICES.LIST}?page=1&limit=1`),
        axiosClient.get(`${API_ENDPOINTS.INVOICES.LIST}?status=UNPAID&page=1&limit=1`),
        axiosClient.get(`${API_ENDPOINTS.INVOICES.LIST}?status=PARTIALLY_PAID&page=1&limit=1`),
        axiosClient.get(`${API_ENDPOINTS.INVOICES.LIST}?status=PAID&page=1&limit=1`),
      ]);

      if (seq !== invoicesStatsSeqRef.current || !isMountedRef.current) return;

      let hasFailures = false;
      const extractTotal = (res: PromiseSettledResult<unknown>): number | null => {
        if (res.status === 'fulfilled') {
          const env = res.value as unknown as ApiEnvelope<unknown[]>;
          if (
            typeof env?.pagination?.total === 'number' &&
            Number.isFinite(env.pagination.total) &&
            env.pagination.total >= 0
          ) {
            return env.pagination.total;
          }
        }
        hasFailures = true;
        return null;
      };

      const total = extractTotal(totalRes);
      const unpaid = extractTotal(unpaidRes);
      const partial = extractTotal(partialRes);
      const paid = extractTotal(paidRes);

      let incomplete: number | null = null;
      if (unpaid !== null && partial !== null) {
        incomplete = unpaid + partial;
      }

      if (hasFailures) {
        setSystemStatsError('Không thể nạp đầy đủ số liệu thống kê hóa đơn từ máy chủ.');
      } else {
        setSystemStatsError('');
      }

      setSystemStats({
        totalInvoices: total,
        unpaidCount: unpaid,
        partiallyPaidCount: partial,
        incompleteCount: incomplete,
        paidCount: paid,
      });
    } catch (err: unknown) {
      if (seq === invoicesStatsSeqRef.current && isMountedRef.current) {
        setSystemStatsError(parseErrorMessage(err, 'Lỗi nạp thống kê hóa đơn.'));
      }
    } finally {
      if (seq === invoicesStatsSeqRef.current && isMountedRef.current) {
        setSystemStatsLoading(false);
      }
    }
  }, []);

  // Nạp danh sách hóa đơn theo trang và bộ lọc
  const fetchInvoices = useCallback(
    async (targetPage = 1) => {
      const currentSeq = ++invoicesListSeqRef.current;
      setLoading(true);
      setErrorMessage('');

      try {
        const queryParams = new URLSearchParams();
        queryParams.set('page', String(targetPage));
        queryParams.set('limit', String(pagination.limit));

        if (monthFilter) {
          queryParams.set('month', monthFilter);
        }
        if (roomFilter) {
          queryParams.set('roomId', roomFilter);
        }
        if (statusFilter) {
          queryParams.set('status', statusFilter);
        }

        const res = (await axiosClient.get(
          `${API_ENDPOINTS.INVOICES.LIST}?${queryParams.toString()}`
        )) as unknown as ApiEnvelope<InvoiceItem[]>;

        if (currentSeq !== invoicesListSeqRef.current || !isMountedRef.current) return;

        let list: InvoiceItem[] = [];
        let meta: PaginationMeta = {
          page: targetPage,
          limit: pagination.limit,
          total: 0,
          totalPages: 1,
        };

        if (res && typeof res === 'object') {
          if (Array.isArray(res.data)) list = res.data;
          if (res.pagination) meta = res.pagination;
        }

        setInvoices(list);
        setPagination(meta);
      } catch (err: unknown) {
        if (currentSeq !== invoicesListSeqRef.current || !isMountedRef.current) return;
        setErrorMessage(parseErrorMessage(err, 'Không thể nạp danh sách hóa đơn từ máy chủ.'));
        setInvoices([]);
      } finally {
        if (currentSeq === invoicesListSeqRef.current && isMountedRef.current) {
          setLoading(false);
        }
      }
    },
    [monthFilter, roomFilter, statusFilter, pagination.limit]
  );

  useEffect(() => {
    fetchRoomsForFilter();
    fetchSystemStats();
  }, [fetchRoomsForFilter, fetchSystemStats]);

  useEffect(() => {
    fetchInvoices(1);
  }, [fetchInvoices]);

  // Tính tổng tài chính trên trang hiện tại bằng cents
  const pageFinancialSummary = useMemo(() => {
    let sumTotalCents = 0;
    let sumPaidCents = 0;
    let sumRemainingCents = 0;
    let hasInvalidData = false;

    for (const inv of invoices) {
      const totalC = toCents(inv.totalAmount, true);
      const paidC = toCents(inv.paidAmount, true);

      if (totalC === null || paidC === null) {
        hasInvalidData = true;
        break;
      }

      const remC = subtractMoney(totalC, paidC);
      if (remC === null) {
        hasInvalidData = true;
        break;
      }

      sumTotalCents += totalC;
      sumPaidCents += paidC;
      sumRemainingCents += remC;
    }

    return {
      hasInvalidData,
      totalFormatted: hasInvalidData ? 'N/A' : formatCents(sumTotalCents),
      paidFormatted: hasInvalidData ? 'N/A' : formatCents(sumPaidCents),
      remainingFormatted: hasInvalidData ? 'N/A' : formatCents(sumRemainingCents),
    };
  }, [invoices]);

  // Tính tổng tiền realtime khi tạo hóa đơn
  const calculatedTotalNewInvoiceCents = useMemo(() => {
    const mgmt = toCents(createFormData.managementFee, false, MAX_SAFE_FEE_CENTS);
    const park = toCents(createFormData.parkingFee, false, MAX_SAFE_FEE_CENTS);
    const water = toCents(createFormData.waterFee, false, MAX_SAFE_FEE_CENTS);
    const other = toCents(createFormData.otherFee, false, MAX_SAFE_FEE_CENTS);
    if (mgmt === null || park === null || water === null || other === null) return null;
    const sum = mgmt + park + water + other;
    return Number.isSafeInteger(sum) && sum <= MAX_INVOICE_CENTS ? sum : null;
  }, [
    createFormData.managementFee,
    createFormData.parkingFee,
    createFormData.waterFee,
    createFormData.otherFee,
  ]);

  // Mở modal tạo hóa đơn mới
  const handleOpenCreateModal = () => {
    setCreateFormData({
      roomId: availableRooms.length > 0 ? String(availableRooms[0].id) : '',
      month: new Date().toISOString().slice(0, 7),
      dueDate: '',
      managementFee: '0',
      parkingFee: '0',
      waterFee: '0',
      otherFee: '0',
    });
    setCreateError('');
    setCreateSuccess('');
    setIsCreateModalOpen(true);
  };

  // Gửi form tạo hóa đơn - Bắt lỗi 409 chuẩn: "Căn hộ này đã được lập hóa đơn tháng này rồi"
  const handleSubmitCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createSubmittingRef.current || createSubmitting) return;
    setCreateError('');
    setCreateSuccess('');

    const parsedRoomId = parseInt(createFormData.roomId, 10);
    if (isNaN(parsedRoomId) || parsedRoomId <= 0) {
      setCreateError('Vui lòng chọn căn hộ hợp lệ.');
      return;
    }

    const monthRegex = /^\d{4}-(0[1-9]|1[0-2])$/;
    if (!monthRegex.test(createFormData.month.trim())) {
      setCreateError('Định dạng kỳ hóa đơn không hợp lệ. Vui lòng chọn theo dạng YYYY-MM.');
      return;
    }

    const mgmtRes = parseDecimalToCents(createFormData.managementFee, 'Phí quản lý', true, MAX_SAFE_FEE_CENTS);
    if (!mgmtRes.isValid) {
      setCreateError(mgmtRes.error || 'Phí quản lý không hợp lệ.');
      return;
    }
    const parkRes = parseDecimalToCents(createFormData.parkingFee, 'Phí gửi xe', true, MAX_SAFE_FEE_CENTS);
    if (!parkRes.isValid) {
      setCreateError(parkRes.error || 'Phí gửi xe không hợp lệ.');
      return;
    }
    const waterRes = parseDecimalToCents(createFormData.waterFee, 'Tiền nước', true, MAX_SAFE_FEE_CENTS);
    if (!waterRes.isValid) {
      setCreateError(waterRes.error || 'Tiền nước không hợp lệ.');
      return;
    }
    const otherRes = parseDecimalToCents(createFormData.otherFee, 'Phí khác', true, MAX_SAFE_FEE_CENTS);
    if (!otherRes.isValid) {
      setCreateError(otherRes.error || 'Phí khác không hợp lệ.');
      return;
    }

    const totalNewInvoiceCents = mgmtRes.cents + parkRes.cents + waterRes.cents + otherRes.cents;
    if (totalNewInvoiceCents <= 0) {
      setCreateError('Tổng số tiền hóa đơn phải lớn hơn 0 VND.');
      return;
    }
    if (!Number.isSafeInteger(totalNewInvoiceCents) || totalNewInvoiceCents > MAX_INVOICE_CENTS) {
      const maxVndStr = (MAX_INVOICE_CENTS / 100).toLocaleString('vi-VN');
      setCreateError(`Tổng hóa đơn vượt quá giới hạn tối đa cho phép (${maxVndStr} VND).`);
      return;
    }

    createSubmittingRef.current = true;
    setCreateSubmitting(true);
    try {
      await axiosClient.post(API_ENDPOINTS.INVOICES.CREATE, {
        roomId: parsedRoomId,
        month: createFormData.month.trim(),
        dueDate: createFormData.dueDate ? new Date(createFormData.dueDate).toISOString() : undefined,
        managementFee: centsToApiNumber(mgmtRes.cents),
        parkingFee: centsToApiNumber(parkRes.cents),
        waterFee: centsToApiNumber(waterRes.cents),
        otherFee: centsToApiNumber(otherRes.cents),
      });

      if (isMountedRef.current) {
        setCreateSuccess(`Lập hóa đơn tháng [${createFormData.month}] thành công!`);
        await fetchInvoices(1);
        fetchSystemStats();

        setTimeout(() => {
          if (isMountedRef.current) {
            setIsCreateModalOpen(false);
            setCreateSuccess('');
          }
        }, 700);
      }
    } catch (err: unknown) {
      if (isMountedRef.current) {
        const apiErr = err as ApiErrorShape;
        // Bắt lỗi 409 trùng lặp với thông điệp chuẩn xác
        if (
          apiErr?.status === 409 ||
          apiErr?.message?.includes('đã được lập hóa đơn') ||
          apiErr?.message?.includes('P2002') ||
          apiErr?.message?.includes('trùng lặp')
        ) {
          setCreateError('Căn hộ này đã được lập hóa đơn tháng này rồi');
        } else {
          setCreateError(parseErrorMessage(err, 'Lỗi khi lập biểu phí định kỳ.'));
        }
      }
    } finally {
      createSubmittingRef.current = false;
      if (isMountedRef.current) {
        setCreateSubmitting(false);
      }
    }
  };

  // Mở modal VietQR
  const handleOpenVietQrModal = async (invoice: InvoiceItem) => {
    setCurrentQrInvoice(invoice);
    setQrData(null);
    setQrError('');
    setQrImageError(false);
    setQrLoading(true);
    setIsQrModalOpen(true);

    try {
      const res = (await axiosClient.get(
        API_ENDPOINTS.INVOICES.VIETQR(invoice.id)
      )) as unknown as ApiEnvelope<VietQrData>;

      if (res && res.data && isMountedRef.current) {
        setQrData(res.data);
      } else if (isMountedRef.current) {
        setQrError('Không nhận được dữ liệu mã VietQR từ máy chủ.');
      }
    } catch (err: unknown) {
      if (isMountedRef.current) {
        setQrError(parseErrorMessage(err, 'Không thể tạo mã VietQR thanh toán.'));
      }
    } finally {
      if (isMountedRef.current) {
        setQrLoading(false);
      }
    }
  };

  // Mở modal đối soát thanh toán
  const handleOpenPayModal = (invoice: InvoiceItem) => {
    if (invoice.status === 'PAID') {
      setActionNotice({
        type: 'error',
        text: 'Hóa đơn này đã được thanh toán đầy đủ 100%. Không cần đối soát thêm.',
      });
      return;
    }

    const totalCents = toCents(invoice.totalAmount, true);
    const paidCents = toCents(invoice.paidAmount, true);

    if (totalCents === null || paidCents === null) {
      setActionNotice({
        type: 'error',
        text: 'Hóa đơn này chứa dữ liệu tài chính không hợp lệ từ máy chủ. Không thể mở đối soát.',
      });
      return;
    }

    const remainingCents = subtractMoney(totalCents, paidCents);
    if (remainingCents === null) {
      setActionNotice({
        type: 'error',
        text: 'Không thể tính toán số tiền còn thiếu do dữ liệu không hợp lệ.',
      });
      return;
    }
    const remainingAmountStr =
      remainingCents % 100 === 0
        ? String(remainingCents / 100)
        : (remainingCents / 100).toFixed(2);

    setPayInvoice(invoice);
    setPayFormData({
      paidAmount: remainingAmountStr,
      paymentMethod: 'VIETQR',
      transactionCode: '',
      note: '',
    });
    setPayError('');
    setPaySuccess('');
    setIsPayModalOpen(true);
  };

  // Gửi xác nhận đối soát thanh toán (Chống nộp thừa & Idempotency-Key bền vững)
  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInvoice || paySubmittingRef.current || paySubmitting) return;

    setPayError('');
    setPaySuccess('');

    const totalCents = toCents(payInvoice.totalAmount, true);
    const currentPaidCents = toCents(payInvoice.paidAmount, true);

    if (totalCents === null || currentPaidCents === null) {
      setPayError('Dữ liệu hóa đơn từ máy chủ không hợp lệ. Không thể xác nhận thanh toán.');
      return;
    }

    const remainingCents = subtractMoney(totalCents, currentPaidCents);
    if (remainingCents === null) {
      setPayError('Không thể xác định số tiền còn thiếu của hóa đơn.');
      return;
    }

    const payRes = parseDecimalToCents(payFormData.paidAmount, 'Số tiền thanh toán', true, MAX_PAYMENT_CENTS);
    if (!payRes.isValid) {
      setPayError(payRes.error || 'Số tiền thanh toán không hợp lệ.');
      return;
    }

    const inputCents = payRes.cents;
    if (inputCents <= 0) {
      setPayError('Số tiền thanh toán phải lớn hơn 0.');
      return;
    }

    // Chặn nộp thừa
    if (inputCents > remainingCents) {
      setPayError('Số tiền thanh toán vượt quá số tiền còn thiếu. Vui lòng kiểm tra lại.');
      return;
    }

    paySubmittingRef.current = true;
    setPaySubmitting(true);
    const currentUserId = getStoredUser()?.id ?? 0;
    const payload: {
      paidAmount: number;
      paymentMethod: PaymentMethodType;
      transactionCode?: string;
      note?: string;
    } = {
      paidAmount: centsToApiNumber(inputCents),
      paymentMethod: payFormData.paymentMethod,
      transactionCode: payFormData.transactionCode.trim() || undefined,
      note: payFormData.note.trim() || undefined,
    };
    const idempotencyKey = getOrCreatePaymentIdempotencyKey(currentUserId, {
      invoiceId: payInvoice.id,
      ...payload,
    });

    try {
      const res = (await axiosClient.put(
        API_ENDPOINTS.INVOICES.UPDATE_STATUS(payInvoice.id),
        payload,
        {
          headers: {
            'Idempotency-Key': idempotencyKey,
          },
        }
      )) as unknown as ApiEnvelope<InvoiceItem>;

      clearPaymentIdempotencyKey(currentUserId, payInvoice.id);
      const updated = res?.data;

      if (isMountedRef.current) {
        setInvoices((prev) =>
          prev.map((inv) =>
            inv.id === payInvoice.id
              ? updated || {
                  ...inv,
                  paidAmount: (currentPaidCents + inputCents) / 100,
                  status: currentPaidCents + inputCents >= totalCents ? 'PAID' : 'PARTIALLY_PAID',
                }
              : inv
          )
        );

        setPaySuccess('Xác nhận thanh toán và ghi nhận giao dịch thành công!');
        fetchInvoices(pagination.page);
        fetchSystemStats();

        setTimeout(() => {
          if (isMountedRef.current) {
            setIsPayModalOpen(false);
            setPaySuccess('');
            setPayInvoice(null);
          }
        }, 700);
      }
    } catch (err: unknown) {
      if (isMountedRef.current) {
        const apiErr = err as ApiErrorShape;
        const status = apiErr?.status;
        const backendMessage = parseErrorMessage(err, 'Lỗi khi cập nhật thanh toán cho hóa đơn.');

        // Giữ nguyên Idempotency-Key khi mất kết nối / 5xx / 429 / 409 đang xử lý (Retry-After) để retry an toàn
        if (!status || status >= 500 || status === 429 || (status === 409 && Boolean(apiErr.retryAfter))) {
          const retryHint = apiErr.retryAfter
            ? ` Vui lòng thử lại sau ${apiErr.retryAfter} giây.`
            : ' Có thể máy chủ đã tiếp nhận giao dịch trước khi phản hồi bị ngắt; giữ nguyên thông tin và bấm thử lại sẽ dùng cùng khóa Idempotency-Key để tránh ghi trùng.';
          setPayError(`${backendMessage}${retryHint}`);
        } else if (status === 409) {
          if (backendMessage.toLowerCase().includes('idempotency-key')) {
            clearPaymentIdempotencyKey(currentUserId, payInvoice.id);
          }
          setPayError(backendMessage);
          fetchInvoices(pagination.page);
        } else {
          // 400 / 401 / 403 / 404: backend không giữ khóa idempotency
          clearPaymentIdempotencyKey(currentUserId, payInvoice.id);
          setPayError(backendMessage);
        }
      }
    } finally {
      paySubmittingRef.current = false;
      if (isMountedRef.current) {
        setPaySubmitting(false);
      }
    }
  };

  const renderStatusBadge = (status: InvoiceStatusType) => {
    switch (status) {
      case 'UNPAID':
        return <Badge variant="warning">Chưa nộp</Badge>;
      case 'PARTIALLY_PAID':
        return <Badge variant="info">Nộp một phần</Badge>;
      case 'PAID':
        return <Badge variant="success">Đã hoàn tất</Badge>;
      default:
        return <Badge variant="neutral">{status}</Badge>;
    }
  };

  return (
    <div style={{ width: '100%', maxWidth: '1280px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* HEADER TRANG & NÚT TẠO MỚI */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
            Quản Lý Hóa Đơn & Đối Soát Thanh Toán
          </h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0 0' }}>
            Lập biểu phí định kỳ, kiểm tra thanh toán qua VietQR và đối soát sổ sách kế toán chung cư
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <Button
            variant="secondary"
            onClick={() => {
              fetchInvoices(pagination.page);
              fetchSystemStats();
            }}
            isLoading={loading}
          >
            🔄 Tải lại dữ liệu
          </Button>
          <Button variant="primary" onClick={handleOpenCreateModal}>
            ➕ Lập hóa đơn mới
          </Button>
        </div>
      </div>

      {actionNotice && (
        <AlertBanner
          type={actionNotice.type}
          message={actionNotice.text}
          onClose={() => setActionNotice(null)}
        />
      )}

      {/* THỐNG KÊ TỔNG QUAN 6 CHỈ SỐ BẰNG STATCARD */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '0.75rem',
        }}
      >
        <StatCard
          title="Tổng hóa đơn hệ thống"
          value={systemStats.totalInvoices !== null ? systemStats.totalInvoices : (systemStatsLoading ? '...' : '0')}
          colorScheme="slate"
        />
        <StatCard
          title="Chưa thanh toán"
          value={systemStats.unpaidCount !== null ? systemStats.unpaidCount : (systemStatsLoading ? '...' : '0')}
          colorScheme="amber"
        />
        <StatCard
          title="Đã nộp một phần"
          value={systemStats.partiallyPaidCount !== null ? systemStats.partiallyPaidCount : (systemStatsLoading ? '...' : '0')}
          colorScheme="indigo"
        />
        <StatCard
          title="Đã thanh toán 100%"
          value={systemStats.paidCount !== null ? systemStats.paidCount : (systemStatsLoading ? '...' : '0')}
          colorScheme="emerald"
        />
        <StatCard
          title="Đã thu (Trang hiện tại)"
          value={pageFinancialSummary.paidFormatted}
          colorScheme="emerald"
        />
        <StatCard
          title="Công nợ (Trang hiện tại)"
          value={pageFinancialSummary.remainingFormatted}
          colorScheme="rose"
        />
      </div>

      {systemStatsError && <AlertBanner type="warning" message={systemStatsError} />}
      {roomsPaginationWarning && <AlertBanner type="warning" message={roomsPaginationWarning} />}

      {/* BỘ LỌC TÌM KIẾM */}
      <Card>
        <div style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '0.75rem',
              alignItems: 'flex-end',
            }}
          >
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
                Kỳ hóa đơn (tháng)
              </label>
              <input
                type="month"
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.5rem 0.75rem',
                  fontSize: '0.875rem',
                  borderRadius: '0.375rem',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  boxSizing: 'border-box',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
                Căn hộ
              </label>
              <select
                value={roomFilter}
                onChange={(e) => setRoomFilter(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.5rem 0.75rem',
                  fontSize: '0.875rem',
                  borderRadius: '0.375rem',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  boxSizing: 'border-box',
                }}
              >
                <option value="">Tất cả căn hộ</option>
                {availableRooms.map((r) => (
                  <option key={r.id} value={String(r.id)}>
                    Phòng {r.roomNumber} (Tầng {r.floor})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
                Trạng thái thanh toán
              </label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.5rem 0.75rem',
                  fontSize: '0.875rem',
                  borderRadius: '0.375rem',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  boxSizing: 'border-box',
                }}
              >
                <option value="">Tất cả trạng thái</option>
                <option value="UNPAID">Chưa thanh toán (UNPAID)</option>
                <option value="PARTIALLY_PAID">Thanh toán một phần (PARTIALLY_PAID)</option>
                <option value="PAID">Đã thanh toán đầy đủ (PAID)</option>
              </select>
            </div>
          </div>

          {(monthFilter || roomFilter || statusFilter) && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '0.5rem' }}>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setMonthFilter('');
                  setRoomFilter('');
                  setStatusFilter('');
                }}
              >
                ✕ Xóa bộ lọc
              </Button>
            </div>
          )}
        </div>
      </Card>

      {/* DANH SÁCH HÓA ĐƠN */}
      <Card>
        <CardHeader>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <CardTitle>
              Danh Mục Hóa Đơn ({pagination.total} bản ghi)
            </CardTitle>
            {loading && <LoadingSpinner size="sm" />}
          </div>
        </CardHeader>

        {errorMessage && (
          <div style={{ padding: '0 1.25rem 1rem 1.25rem' }}>
            <AlertBanner type="error" message={errorMessage} />
          </div>
        )}

        {loading ? (
          <div style={{ padding: '3rem', textAlign: 'center' }}>
            <LoadingSpinner size="lg" text="Đang nạp dữ liệu hóa đơn..." />
          </div>
        ) : invoices.length === 0 ? (
          <div style={{ padding: '2rem' }}>
            <EmptyState
              title="Không có hóa đơn nào"
              description={
                monthFilter || roomFilter || statusFilter
                  ? 'Không tìm thấy hóa đơn nào phù hợp với bộ lọc đã chọn.'
                  : 'Hiện tại hệ thống chưa lập hóa đơn nào cho tòa nhà.'
              }
              actionLabel={
                (monthFilter || roomFilter || statusFilter)
                  ? 'Xóa bộ lọc'
                  : 'Lập hóa đơn đầu tiên'
              }
              onAction={
                (monthFilter || roomFilter || statusFilter)
                  ? () => {
                      setMonthFilter('');
                      setRoomFilter('');
                      setStatusFilter('');
                    }
                  : handleOpenCreateModal
              }
            />
          </div>
        ) : (
          <>
            <div style={{ overflowX: 'auto', width: '100%' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
                <thead>
                  <tr style={{ backgroundColor: 'var(--bg-muted, #f8fafc)', borderBottom: '1px solid var(--border-color)' }}>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                      Mã HĐ / Kỳ
                    </th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                      Căn hộ
                    </th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                      Chi tiết biểu phí
                    </th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                      Tổng tiền
                    </th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                      Đã nộp / Còn thiếu
                    </th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                      Trạng thái
                    </th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase', textAlign: 'right' }}>
                      Thao tác
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((inv) => {
                    const totalCents = toCents(inv.totalAmount, true);
                    const paidCents = toCents(inv.paidAmount, true);
                    const remainingCents = totalCents !== null && paidCents !== null ? subtractMoney(totalCents, paidCents) : null;

                    return (
                      <tr key={inv.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td style={{ padding: '0.875rem 1rem', verticalAlign: 'middle' }}>
                          <div style={{ display: 'flex', flexDirection: 'column' }}>
                            <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                              #{inv.id}
                            </span>
                            <span style={{ fontSize: '0.8125rem', color: 'var(--primary-color, #2563eb)', fontWeight: 600 }}>
                              Kỳ: {inv.month}
                            </span>
                            {inv.dueDate && (
                              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                                Hạn: {new Date(inv.dueDate).toLocaleDateString('vi-VN')}
                              </span>
                            )}
                          </div>
                        </td>

                        <td style={{ padding: '0.875rem 1rem', verticalAlign: 'middle' }}>
                          <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                            {inv.room?.roomNumber ? `Phòng ${inv.room.roomNumber}` : `Phòng #${inv.roomId}`}
                          </span>
                        </td>

                        <td style={{ padding: '0.875rem 1rem', verticalAlign: 'middle', fontSize: '0.8125rem' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.125rem', color: 'var(--text-secondary)' }}>
                            <span>Quản lý: {formatCurrency(inv.managementFee)}</span>
                            <span>Gửi xe: {formatCurrency(inv.parkingFee)}</span>
                            <span>Nước: {formatCurrency(inv.waterFee)}</span>
                            {Number(inv.otherFee) > 0 && <span>Khác: {formatCurrency(inv.otherFee)}</span>}
                          </div>
                        </td>

                        <td style={{ padding: '0.875rem 1rem', verticalAlign: 'middle' }}>
                          <span style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.9375rem' }}>
                            {formatCurrency(inv.totalAmount, true)}
                          </span>
                        </td>

                        <td style={{ padding: '0.875rem 1rem', verticalAlign: 'middle' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.125rem' }}>
                            <span style={{ color: '#059669', fontWeight: 600 }}>
                              Đã nộp: {formatCurrency(inv.paidAmount, true)}
                            </span>
                            <span style={{ color: remainingCents === 0 ? '#059669' : '#e11d48', fontWeight: 600 }}>
                              Thiếu: {formatCents(remainingCents)}
                            </span>
                          </div>
                        </td>

                        <td style={{ padding: '0.875rem 1rem', verticalAlign: 'middle' }}>
                          {renderStatusBadge(inv.status)}
                        </td>

                        <td style={{ padding: '0.875rem 1rem', verticalAlign: 'middle', textAlign: 'right' }}>
                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', flexWrap: 'nowrap' }}>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleOpenVietQrModal(inv)}
                              title="Xem mã VietQR ngân hàng"
                            >
                              📱 VietQR
                            </Button>
                            {inv.status !== 'PAID' && (
                              <Button
                                variant="primary"
                                size="sm"
                                onClick={() => handleOpenPayModal(inv)}
                                title="Đối soát và ghi nhận thu tiền"
                              >
                                💵 Thu tiền
                              </Button>
                            )}
                            {inv.payments && inv.payments.length > 0 && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setViewingPaymentsInvoice(inv)}
                                title="Xem lịch sử các đợt nộp tiền"
                              >
                                📋 Lịch sử
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {pagination.totalPages > 1 && (
              <div style={{ padding: '1rem', borderTop: '1px solid var(--border-color)' }}>
                <Pagination
                  currentPage={pagination.page}
                  totalPages={pagination.totalPages}
                  totalRecords={pagination.total}
                  onPageChange={(p) => fetchInvoices(p)}
                />
              </div>
            )}
          </>
        )}
      </Card>

      <CreateInvoiceModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSubmit={handleSubmitCreateInvoice}
        formData={createFormData}
        setFormData={setCreateFormData}
        availableRooms={availableRooms}
        submitting={createSubmitting}
        error={createError}
        success={createSuccess}
        calculatedTotalCents={calculatedTotalNewInvoiceCents}
      />

      <VietQrModal
        isOpen={isQrModalOpen}
        onClose={() => setIsQrModalOpen(false)}
        invoice={currentQrInvoice}
        loading={qrLoading}
        error={qrError}
        imageError={qrImageError}
        onImageError={() => setQrImageError(true)}
        qrData={qrData}
      />

      <PaymentReconciliationModal
        isOpen={isPayModalOpen}
        onClose={() => setIsPayModalOpen(false)}
        onSubmit={handleSubmitPayment}
        invoice={payInvoice}
        formData={payFormData}
        setFormData={setPayFormData}
        submitting={paySubmitting}
        error={payError}
        success={paySuccess}
      />

      <PaymentHistoryModal
        invoice={viewingPaymentsInvoice}
        onClose={() => setViewingPaymentsInvoice(null)}
      />
    </div>
  );
};

export default BillingManagerPage;
