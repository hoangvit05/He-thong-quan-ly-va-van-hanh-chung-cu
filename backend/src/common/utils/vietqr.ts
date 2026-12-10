// =========================================================================
// TIỆN ÍCH SINH MÃ VIETQR ĐỘNG (DYNAMIC VIETQR GENERATOR)
// Đảm bảo fail-closed ở Production khi thiếu cấu hình ngân hàng thật của BQL,
// tách bạch rõ chế độ demo/test opt-in (ALLOW_DEMO_VIETQR=true).
// =========================================================================

export interface VietQRParams {
  bankId?: string;       // Mã BIN/tên ngân hàng (ví dụ: "MB", "ICB", "VCB")
  accountNo?: string;    // Số tài khoản Ban quản lý
  accountName?: string;  // Tên chủ tài khoản BQL
  amount: number;        // Số tiền cần nộp (VND nguyên dương)
  description: string;   // Cú pháp nộp: ví dụ "HOA DON PHONG 101 T2026-10"
  template?: 'compact' | 'compact2' | 'qr_only' | 'print';
}

export interface VietQRResolvedConfig {
  bankId: string;
  accountNo: string;
  accountName: string | null;
  isDemo: boolean;
}

export interface VietQRDetails {
  bankId: string;
  accountNo: string;
  accountName: string | null;
  amount: number;
  transferContent: string;
  vietQrUrl: string;
  isDemo: boolean;
}

export type VietQRErrorCode = 'VIETQR_NOT_CONFIGURED' | 'VIETQR_INVALID_CONFIG' | 'VIETQR_INVALID_INPUT';

export class VietQRConfigError extends Error {
  public readonly code: VietQRErrorCode;

  constructor(code: VietQRErrorCode, message: string) {
    super(message);
    this.name = 'VietQRConfigError';
    this.code = code;
  }
}

const VALID_BANK_ID_REGEX = /^[A-Za-z0-9]{2,20}$/;
const VALID_ACCOUNT_NO_REGEX = /^[A-Za-z0-9]{4,30}$/;
const PLACEHOLDER_VALUES = new Set([
  'YOUR_BANK_ID',
  'YOUR_ACCOUNT_NO',
  'CHANGE_ME',
  'REPLACE_ME',
  'SAMPLE',
]);

function isPlaceholder(value: string): boolean {
  return PLACEHOLDER_VALUES.has(value.trim().toUpperCase());
}

/**
 * Phân giải và xác thực cấu hình tài khoản ngân hàng BQL cho VietQR.
 * - Production: BẮT BUỘC cấu hình BQL_BANK_ID & BQL_ACCOUNT_NO hợp lệ, từ chối mọi fallback mặc định (fail-closed).
 * - Non-production: ưu tiên BQL_BANK_ID + BQL_ACCOUNT_NO thật; chỉ dùng tài khoản demo khi ALLOW_DEMO_VIETQR=true.
 */
export function resolveVietQRConfig(overrides?: {
  bankId?: string;
  accountNo?: string;
  accountName?: string;
}): VietQRResolvedConfig {
  const isProduction = process.env.NODE_ENV === 'production';
  const rawBankOverride = overrides?.bankId?.trim() || '';
  const rawAccountOverride = overrides?.accountNo?.trim() || '';

  let bankId = '';
  let accountNo = '';
  let accountName: string | null = overrides?.accountName?.trim() || process.env.BQL_ACCOUNT_NAME?.trim() || null;
  let isDemo = false;

  if (rawBankOverride || rawAccountOverride) {
    if (!rawBankOverride || !rawAccountOverride) {
      throw new VietQRConfigError(
        'VIETQR_INVALID_CONFIG',
        'Cấu hình VietQR truyền vào thiếu bankId hoặc accountNo.'
      );
    }
    bankId = rawBankOverride;
    accountNo = rawAccountOverride;
  } else {
    const envBankId = process.env.BQL_BANK_ID?.trim() || '';
    const envAccountNo = process.env.BQL_ACCOUNT_NO?.trim() || '';

    if (envBankId || envAccountNo) {
      if (!envBankId || !envAccountNo) {
        throw new VietQRConfigError(
          'VIETQR_INVALID_CONFIG',
          'Cấu hình VietQR không đầy đủ: cần khai báo cả BQL_BANK_ID và BQL_ACCOUNT_NO.'
        );
      }
      bankId = envBankId;
      accountNo = envAccountNo;
    } else if (!isProduction && process.env.ALLOW_DEMO_VIETQR === 'true') {
      bankId = 'MB';
      accountNo = '9999999999';
      accountName = accountName || 'BQL CHUNG CU (DEMO)';
      isDemo = true;
    } else {
      throw new VietQRConfigError(
        'VIETQR_NOT_CONFIGURED',
        isProduction
          ? 'Cổng VietQR chưa được cấu hình tài khoản ngân hàng Ban quản lý (BQL_BANK_ID, BQL_ACCOUNT_NO) ở môi trường Production.'
          : 'Chưa cấu hình tài khoản ngân hàng BQL_BANK_ID/BQL_ACCOUNT_NO (hoặc ALLOW_DEMO_VIETQR=true cho môi trường dev/test).'
      );
    }
  }

  if (
    !VALID_BANK_ID_REGEX.test(bankId) ||
    !VALID_ACCOUNT_NO_REGEX.test(accountNo) ||
    isPlaceholder(bankId) ||
    isPlaceholder(accountNo)
  ) {
    throw new VietQRConfigError(
      'VIETQR_INVALID_CONFIG',
      'Thông tin tài khoản ngân hàng VietQR (BQL_BANK_ID / BQL_ACCOUNT_NO) không đúng định dạng hợp lệ.'
    );
  }

  if (accountName) {
    accountName = accountName.slice(0, 100);
  }

  return {
    bankId,
    accountNo,
    accountName,
    isDemo,
  };
}

/**
 * Kiểm tra cấu hình VietQR khi khởi động server.
 * - Nếu chỉ khai báo một nửa hoặc sai định dạng ở Production -> Fail-Fast.
 * - Nếu chưa cấu hình ở Production -> ghi cảnh báo rõ ràng (endpoint VietQR sẽ fail-closed HTTP 503).
 */
export function validateVietQRConfigAtStartup(): void {
  const isProduction = process.env.NODE_ENV === 'production';
  const envBankId = process.env.BQL_BANK_ID?.trim() || '';
  const envAccountNo = process.env.BQL_ACCOUNT_NO?.trim() || '';

  if (envBankId || envAccountNo) {
    resolveVietQRConfig();
    return;
  }

  if (isProduction) {
    console.warn(
      '[VietQR Config Warning] BQL_BANK_ID và BQL_ACCOUNT_NO chưa được cấu hình ở Production. API sinh mã VietQR sẽ từ chối phục vụ (fail-closed HTTP 503) cho đến khi được cấu hình hợp lệ.'
    );
  }
}

/**
 * Sinh đầy đủ thông tin chuyển khoản ngân hàng & đường dẫn ảnh mã QR động chuẩn VietQR.
 * Lưu ý: Chỉ hỗ trợ tạo QR thanh toán, KHÔNG chứng minh giao dịch đã được ngân hàng ghi nhận.
 */
export function generateVietQRDetails(params: VietQRParams): VietQRDetails {
  const resolved = resolveVietQRConfig({
    bankId: params.bankId,
    accountNo: params.accountNo,
    accountName: params.accountName,
  });

  if (typeof params.amount !== 'number' || !Number.isFinite(params.amount) || params.amount <= 0) {
    throw new VietQRConfigError(
      'VIETQR_INVALID_INPUT',
      'Số tiền tạo mã VietQR phải là số dương lớn hơn 0.'
    );
  }

  const cleanAmount = Math.round(params.amount);
  if (cleanAmount <= 0) {
    throw new VietQRConfigError(
      'VIETQR_INVALID_INPUT',
      'Số tiền tạo mã VietQR sau làm tròn phải lớn hơn 0 VND.'
    );
  }

  const transferContent = String(params.description || '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, 120);

  if (!transferContent) {
    throw new VietQRConfigError(
      'VIETQR_INVALID_INPUT',
      'Nội dung chuyển khoản VietQR không được để trống.'
    );
  }

  const template = params.template || 'compact';
  const encodedInfo = encodeURIComponent(transferContent);
  const encodedName = resolved.accountName
    ? `&accountName=${encodeURIComponent(resolved.accountName)}`
    : '';

  const vietQrUrl = `https://img.vietqr.io/image/${encodeURIComponent(resolved.bankId)}-${encodeURIComponent(resolved.accountNo)}-${template}.png?amount=${cleanAmount}&addInfo=${encodedInfo}${encodedName}`;

  return {
    bankId: resolved.bankId,
    accountNo: resolved.accountNo,
    accountName: resolved.accountName,
    amount: cleanAmount,
    transferContent,
    vietQrUrl,
    isDemo: resolved.isDemo,
  };
}

/**
 * Hàm tương thích trả về URL ảnh mã QR động từ cổng VietQR Quốc gia
 */
export function generateVietQRUrl(params: VietQRParams): string {
  return generateVietQRDetails(params).vietQrUrl;
}
