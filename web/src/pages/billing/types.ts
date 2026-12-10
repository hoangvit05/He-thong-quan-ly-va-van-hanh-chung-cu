// =========================================================================
// KIỂU DỮ LIỆU MODULE HÓA ĐƠN & THANH TOÁN (BILLING TYPES)
// =========================================================================

export type InvoiceStatusType = 'UNPAID' | 'PARTIALLY_PAID' | 'PAID';
export type PaymentMethodType = 'VIETQR' | 'BANK_TRANSFER' | 'CASH';

export interface PaymentRecord {
  id: number;
  invoiceId: number;
  amount: number | string;
  paymentMethod: PaymentMethodType | string;
  transactionCode?: string | null;
  note?: string | null;
  paidAt: string;
}

export interface InvoiceItem {
  id: number;
  roomId: number;
  month: string; // YYYY-MM
  managementFee: number | string;
  parkingFee: number | string;
  waterFee: number | string;
  otherFee: number | string;
  totalAmount: number | string;
  paidAmount: number | string;
  dueDate?: string | null;
  status: InvoiceStatusType;
  createdAt: string;
  updatedAt: string;
  room?: {
    id: number;
    roomNumber: string;
    floor?: number;
    area?: number;
  } | null;
  payments?: PaymentRecord[] | null;
}

export interface VietQrData {
  invoiceId: number;
  roomNumber: string;
  totalAmount: number | string;
  paidAmount: number | string;
  remainingAmount: number | string;
  isFullyPaid: boolean;
  bankId?: string | null;
  accountNo?: string | null;
  accountName?: string | null;
  transferContent?: string | null;
  vietQrUrl: string | null;
}

export interface RoomOption {
  id: number;
  roomNumber: string;
  floor: number;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiErrorShape {
  status?: number;
  code?: string;
  retryAfter?: number;
  requestId?: string;
  message?: string;
  data?: unknown;
  raw?: unknown;
}

export interface CreateInvoiceFormData {
  roomId: string;
  month: string;
  dueDate: string;
  managementFee: string;
  parkingFee: string;
  waterFee: string;
  otherFee: string;
}

export interface PayFormData {
  paidAmount: string;
  paymentMethod: PaymentMethodType;
  transactionCode: string;
  note: string;
}
