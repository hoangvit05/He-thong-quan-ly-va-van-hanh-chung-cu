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
  FeatureHeader,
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
import { BillingOverviewStats } from './billing/BillingOverviewStats';
import { BillingFilterBar } from './billing/BillingFilterBar';
import { BillingInvoiceTable } from './billing/BillingInvoiceTable';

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
      clearCreateCloseTimer();
      clearPayCloseTimer();
    };
  }, []);

  // Request Sequence Counters & modal auto-close timer refs độc lập
  const invoicesListSeqRef = useRef<number>(0);
  const invoicesStatsSeqRef = useRef<number>(0);
  const roomsOptionsSeqRef = useRef<number>(0);
  const qrReqSeqRef = useRef<number>(0);
  const createCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const payCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearCreateCloseTimer = () => {
    if (createCloseTimerRef.current) {
      clearTimeout(createCloseTimerRef.current);
      createCloseTimerRef.current = null;
    }
  };
  const clearPayCloseTimer = () => {
    if (payCloseTimerRef.current) {
      clearTimeout(payCloseTimerRef.current);
      payCloseTimerRef.current = null;
    }
  };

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

        clearCreateCloseTimer();
        createCloseTimerRef.current = setTimeout(() => {
          createCloseTimerRef.current = null;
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

  // Mở modal VietQR (có sequence guard chống race condition khi chuyển hóa đơn nhanh)
  const handleOpenVietQrModal = async (invoice: InvoiceItem) => {
    const reqSeq = ++qrReqSeqRef.current;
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

      if (reqSeq !== qrReqSeqRef.current || !isMountedRef.current) return;
      if (res && res.data) {
        setQrData(res.data);
      } else {
        setQrError('Không nhận được dữ liệu mã VietQR từ máy chủ.');
      }
    } catch (err: unknown) {
      if (reqSeq !== qrReqSeqRef.current || !isMountedRef.current) return;
      setQrError(parseErrorMessage(err, 'Không thể tạo mã VietQR thanh toán.'));
    } finally {
      if (reqSeq === qrReqSeqRef.current && isMountedRef.current) {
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

        clearPayCloseTimer();
        payCloseTimerRef.current = setTimeout(() => {
          payCloseTimerRef.current = null;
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
            : ' Có thể máy chủ đã tiếp nhận giao dịch trước khi phản hồi bị ngắt; giữ nguyên thông tin và bấm thử lại để hệ thống chống ghi trùng tự động.';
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

  const resetBillingFilters = () => {
    setMonthFilter('');
    setRoomFilter('');
    setStatusFilter('');
  };

  return (
    <div style={{ width: '100%', maxWidth: '1280px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* HEADER TRANG & NÚT TẠO MỚI */}
      <FeatureHeader
        accent="emerald"
        eyebrow="Tài chính & Kế toán"
        icon="💳"
        title="Quản Lý Hóa Đơn & Đối Soát Thanh Toán"
        description="Lập biểu phí định kỳ, kiểm tra thanh toán qua VietQR và đối soát sổ sách kế toán chung cư"
        actions={
          <>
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
          </>
        }
      />

      {actionNotice && (
        <AlertBanner
          type={actionNotice.type}
          message={actionNotice.text}
          onClose={() => setActionNotice(null)}
        />
      )}

      {/* THỐNG KÊ TỔNG QUAN 6 CHỈ SỐ BẰNG STATCARD */}
      <BillingOverviewStats
        systemStats={systemStats}
        systemStatsLoading={systemStatsLoading}
        pageFinancialSummary={pageFinancialSummary}
      />

      {systemStatsError && <AlertBanner type="warning" message={systemStatsError} />}
      {roomsPaginationWarning && <AlertBanner type="warning" message={roomsPaginationWarning} />}

      {/* BỘ LỌC TÌM KIẾM */}
      <BillingFilterBar
        monthFilter={monthFilter}
        setMonthFilter={setMonthFilter}
        roomFilter={roomFilter}
        setRoomFilter={setRoomFilter}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        availableRooms={availableRooms}
        onResetFilters={resetBillingFilters}
      />

      {/* DANH SÁCH HÓA ĐƠN */}
      <BillingInvoiceTable
        invoices={invoices}
        loading={loading}
        errorMessage={errorMessage}
        pagination={pagination}
        hasActiveFilter={Boolean(monthFilter || roomFilter || statusFilter)}
        onResetFilters={resetBillingFilters}
        onOpenCreateModal={handleOpenCreateModal}
        onOpenVietQrModal={handleOpenVietQrModal}
        onOpenPayModal={handleOpenPayModal}
        onViewPayments={setViewingPaymentsInvoice}
        onPageChange={(p) => fetchInvoices(p)}
      />

      <CreateInvoiceModal
        isOpen={isCreateModalOpen}
        onClose={() => {
          clearCreateCloseTimer();
          setIsCreateModalOpen(false);
        }}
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
        onClose={() => {
          qrReqSeqRef.current++;
          setIsQrModalOpen(false);
          setQrLoading(false);
        }}
        invoice={currentQrInvoice}
        loading={qrLoading}
        error={qrError}
        imageError={qrImageError}
        onImageError={() => setQrImageError(true)}
        qrData={qrData}
      />

      <PaymentReconciliationModal
        isOpen={isPayModalOpen}
        onClose={() => {
          clearPayCloseTimer();
          setIsPayModalOpen(false);
        }}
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
