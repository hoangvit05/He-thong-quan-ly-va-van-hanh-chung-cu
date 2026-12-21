// =========================================================================
// PORTAL MODE CONFIGURATION (TEST MODE VS REAL MODE)
// Chế độ hoạt động được quyết định tĩnh từ môi trường build/deploy (Fail-Closed).
// Tuyệt đối không cung cấp công tắc UI để chuyển đổi Backend/Database Production.
// =========================================================================

export type PortalMode = 'test' | 'real';

export interface PortalModeResolutionInput {
  portalModeEnv?: unknown;
  viteMode?: unknown;
  isProd?: unknown;
  isDev?: unknown;
}

export interface PortalModeConfig {
  mode: PortalMode;
  isTestMode: boolean;
  isRealMode: boolean;
  allowMultiSessionVault: boolean;
  allowActorSwitching: boolean;
  storageType: 'sessionStorage' | 'localStorage';
  label: string;
  shortLabel: string;
  description: string;
}

function readMetaEnv(): Record<string, unknown> | undefined {
  try {
    if (typeof import.meta !== 'undefined' && (import.meta as { env?: Record<string, unknown> }).env) {
      return (import.meta as { env?: Record<string, unknown> }).env;
    }
  } catch {
    // Ignore when import.meta.env is unavailable
  }
  return undefined;
}

function normalizeModeValue(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

/**
 * Xác định chế độ Portal theo nguyên tắc Fail-Closed tuyệt đối:
 * 1. Nếu `import.meta.env.PROD === true` -> LUÔN LUÔN trả về `'real'`, không có ngoại lệ
 *    (kể cả khi `VITE_PORTAL_MODE=test`, `VITE_MODE=test`, hoặc build với `--mode test`).
 * 2. Chỉ cho phép `'test'` khi ĐỒNG THỜI thỏa cả 4 điều kiện:
 *    - `DEV === true`
 *    - `PROD === false`
 *    - `MODE === 'test'`
 *    - `VITE_PORTAL_MODE === 'test'`
 * 3. Mọi trường hợp thiếu biến, giá trị không hợp lệ hoặc không xác định -> `'real'`.
 */
export function resolvePortalMode(input?: PortalModeResolutionInput): PortalMode {
  const metaEnv = readMetaEnv();
  const rawEnvMode = normalizeModeValue(
    input && 'portalModeEnv' in input ? input.portalModeEnv : metaEnv?.VITE_PORTAL_MODE
  );
  const rawViteMode = normalizeModeValue(
    input && 'viteMode' in input ? input.viteMode : metaEnv?.MODE
  );
  const rawIsProd = input && 'isProd' in input ? input.isProd : metaEnv?.PROD;
  const rawIsDev = input && 'isDev' in input ? input.isDev : metaEnv?.DEV;

  // Fail-Closed tuyệt đối: Production build luôn khóa về REAL MODE
  if (rawIsProd === true) {
    return 'real';
  }

  // Chỉ bật TEST MODE khi cả 4 điều kiện đều khớp nghiêm ngặt
  if (
    rawIsDev === true &&
    rawIsProd === false &&
    rawViteMode === 'test' &&
    rawEnvMode === 'test'
  ) {
    return 'test';
  }

  return 'real';
}

export function getPortalMode(): PortalMode {
  return resolvePortalMode();
}

export function isTestPortalMode(mode: PortalMode = getPortalMode()): boolean {
  return mode === 'test';
}

export function getPortalModeConfig(mode: PortalMode = getPortalMode()): PortalModeConfig {
  if (mode === 'test') {
    return {
      mode: 'test',
      isTestMode: true,
      isRealMode: false,
      allowMultiSessionVault: true,
      allowActorSwitching: true,
      storageType: 'sessionStorage',
      label: 'CHẾ ĐỘ THỬ NGHIỆM',
      shortLabel: 'THỬ NGHIỆM',
      description: 'Môi trường kiểm thử đa phiên độc lập (xác thực và phân quyền thật từ máy chủ)',
    };
  }

  return {
    mode: 'real',
    isTestMode: false,
    isRealMode: true,
    allowMultiSessionVault: false,
    allowActorSwitching: false,
    storageType: 'localStorage',
    label: 'CHẾ ĐỘ VẬN HÀNH',
    shortLabel: 'VẬN HÀNH',
    description: 'Môi trường vận hành chuẩn phân quyền (1 phiên duy nhất theo vai trò)',
  };
}
