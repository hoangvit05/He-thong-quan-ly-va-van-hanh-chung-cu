// =========================================================================
// ROUTE-LEVEL RATE LIMITING & ACCOUNT LOCKOUT (PROCESS-LOCAL + REDIS-READY INTERFACE)
// Lưu ý kiến trúc: Store mặc định là InMemoryRateLimitStore (chỉ đồng bộ trong 1 tiến trình Node.js).
// Không tuyên bố bảo vệ phân tán đa instance cho đến khi cấu hình adapter Redis dùng chung.
// =========================================================================

import { Request, Response, NextFunction } from 'express';

export interface RateLimitCounter {
  count: number;
  resetAt: number;
}

export interface RateLimitStore {
  increment(key: string, windowMs: number, now?: number): RateLimitCounter;
  get(key: string, now?: number): RateLimitCounter | null;
  reset(key: string): void;
  clear(): void;
}

export class InMemoryRateLimitStore implements RateLimitStore {
  private readonly store = new Map<string, RateLimitCounter>();
  private readonly maxEntries: number;

  constructor(maxEntries = 20000) {
    this.maxEntries = maxEntries;
    setInterval(() => this.purgeExpired(Date.now()), 60_000).unref();
  }

  private purgeExpired(now: number): void {
    for (const [k, entry] of this.store.entries()) {
      if (entry.resetAt <= now) {
        this.store.delete(k);
      }
    }
  }

  increment(key: string, windowMs: number, now = Date.now()): RateLimitCounter {
    const existing = this.store.get(key);
    let next: RateLimitCounter;

    if (!existing || existing.resetAt <= now) {
      next = { count: 1, resetAt: now + windowMs };
    } else {
      next = { count: existing.count + 1, resetAt: existing.resetAt };
    }

    if (!this.store.has(key) && this.store.size >= this.maxEntries) {
      this.purgeExpired(now);
      while (this.store.size >= this.maxEntries) {
        const oldest = this.store.keys().next().value;
        if (oldest === undefined) break;
        this.store.delete(oldest);
      }
    }

    this.store.delete(key);
    this.store.set(key, next);
    return next;
  }

  get(key: string, now = Date.now()): RateLimitCounter | null {
    const existing = this.store.get(key);
    if (!existing) return null;
    if (existing.resetAt <= now) {
      this.store.delete(key);
      return null;
    }
    return existing;
  }

  reset(key: string): void {
    this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }

  size(): number {
    return this.store.size;
  }
}

export function getClientIp(req: Request): string {
  // req.ip đã tôn trọng cấu hình Express app.set('trust proxy', ...) một cách an toàn
  return String(req.ip || req.socket?.remoteAddress || 'unknown');
}

export interface RouteRateLimitOptions {
  namespace: string;
  windowMs: number;
  maxRequests: number;
  message: string;
  keyGenerator?: (req: Request) => string;
  store?: RateLimitStore;
  bypassInUnitTests?: boolean;
}

const sharedStore = new InMemoryRateLimitStore(25000);

export function createRateLimiterMiddleware(options: RouteRateLimitOptions) {
  const store = options.store ?? sharedStore;

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const rawKey = options.keyGenerator
      ? options.keyGenerator(req)
      : req.user?.id
        ? `user:${req.user.id}`
        : `ip:${getClientIp(req)}`;
    const namespacedKey = `${options.namespace}:${rawKey}`;

    const entry = store.increment(namespacedKey, options.windowMs, now);
    const remaining = Math.max(0, options.maxRequests - entry.count);
    const resetSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

    res.setHeader?.('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader?.('X-RateLimit-Remaining', String(remaining));
    res.setHeader?.('X-RateLimit-Reset', String(resetSeconds));

    if (entry.count > options.maxRequests) {
      res.setHeader?.('Retry-After', String(resetSeconds));
      res.status(429).json({
        success: false,
        data: null,
        message: `${options.message} Vui lòng thử lại sau ${resetSeconds} giây.`,
      });
      return;
    }

    next();
  };
}

// =========================================================================
// CƠ CHẾ KHÓA TÀI KHOẢN KHI ĐĂNG NHẬP SAI (CHỐNG EVICTION & PASSWORD SPRAY)
// Tách biệt Map khóa đang hoạt động (activeAccountLocks) khỏi bộ đếm rolling
// để attacker không thể dùng username rác làm tràn LRU và giải khóa tài khoản nạn nhân.
// =========================================================================
interface AccountFailureEntry {
  count: number;
  firstAttemptAt: number;
}

const MAX_ACCOUNT_FAILED_ATTEMPTS = 5;
const ACCOUNT_WINDOW_MS = 5 * 60 * 1000;
const ACCOUNT_LOCK_DURATION_MS = 5 * 60 * 1000;
const MAX_FAILURE_COUNTERS = 20000;
const MAX_ACTIVE_LOCKOUTS = 50000;

const accountFailureCounters = new Map<string, AccountFailureEntry>();
const activeAccountLocks = new Map<string, number>();

setInterval(() => {
  const now = Date.now();
  for (const [k, unlockAt] of activeAccountLocks.entries()) {
    if (unlockAt <= now) activeAccountLocks.delete(k);
  }
  for (const [k, entry] of accountFailureCounters.entries()) {
    if (now - entry.firstAttemptAt > ACCOUNT_WINDOW_MS) accountFailureCounters.delete(k);
  }
}, 60_000).unref();

export function checkAccountLoginLockout(keys: string[], now = Date.now()): { locked: boolean; retryAfterSeconds: number } {
  let maxRemainingMs = 0;
  for (const key of keys) {
    if (!key) continue;
    const lockedUntil = activeAccountLocks.get(key);
    if (lockedUntil && lockedUntil > now) {
      maxRemainingMs = Math.max(maxRemainingMs, lockedUntil - now);
    } else if (lockedUntil && lockedUntil <= now) {
      activeAccountLocks.delete(key);
    }
  }
  return {
    locked: maxRemainingMs > 0,
    retryAfterSeconds: maxRemainingMs > 0 ? Math.ceil(maxRemainingMs / 1000) : 0,
  };
}

export function recordAccountLoginFailure(keys: string[], now = Date.now()): boolean {
  let triggeredLock = false;

  for (const key of keys) {
    if (!key) continue;
    const existing = accountFailureCounters.get(key);
    let next: AccountFailureEntry;
    if (!existing || now - existing.firstAttemptAt > ACCOUNT_WINDOW_MS) {
      next = { count: 1, firstAttemptAt: now };
    } else {
      next = { count: existing.count + 1, firstAttemptAt: existing.firstAttemptAt };
    }

    if (!accountFailureCounters.has(key) && accountFailureCounters.size >= MAX_FAILURE_COUNTERS) {
      const oldest = accountFailureCounters.keys().next().value;
      if (oldest !== undefined) accountFailureCounters.delete(oldest);
    }
    accountFailureCounters.delete(key);
    accountFailureCounters.set(key, next);

    if (next.count >= MAX_ACCOUNT_FAILED_ATTEMPTS) {
      if (activeAccountLocks.size >= MAX_ACTIVE_LOCKOUTS) {
        for (const [lk, unlockAt] of activeAccountLocks.entries()) {
          if (unlockAt <= now) activeAccountLocks.delete(lk);
        }
      }
      activeAccountLocks.set(key, now + ACCOUNT_LOCK_DURATION_MS);
      triggeredLock = true;
    }
  }

  return triggeredLock;
}

export function clearAccountLoginFailure(keys: string[]): void {
  for (const key of keys) {
    if (!key) continue;
    accountFailureCounters.delete(key);
    activeAccountLocks.delete(key);
  }
}

export function getActiveLockoutStoreSize(): number {
  return activeAccountLocks.size;
}

export function getFailureCounterStoreSize(): number {
  return accountFailureCounters.size;
}

// =========================================================================
// ROUTE RATE LIMITERS CẤU HÌNH SẴN
// =========================================================================
export const loginIpRateLimiter = createRateLimiterMiddleware({
  namespace: 'auth:login:ip',
  windowMs: 15 * 60 * 1000,
  maxRequests: 40,
  keyGenerator: (req) => `ip:${getClientIp(req)}`,
  message: 'Quá nhiều yêu cầu đăng nhập từ địa chỉ mạng của bạn.',
});

export const registerIpRateLimiter = createRateLimiterMiddleware({
  namespace: 'auth:register:ip',
  windowMs: 15 * 60 * 1000,
  maxRequests: 15,
  keyGenerator: (req) => `ip:${getClientIp(req)}`,
  message: 'Quá nhiều yêu cầu đăng ký tài khoản từ địa chỉ mạng của bạn.',
});

export const changePasswordRateLimiter = createRateLimiterMiddleware({
  namespace: 'auth:change_password',
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  keyGenerator: (req) => (req.user?.id ? `user:${req.user.id}` : `ip:${getClientIp(req)}`),
  message: 'Bạn đã thực hiện quá nhiều lần đổi mật khẩu.',
});

export const mediaSignatureRateLimiter = createRateLimiterMiddleware({
  namespace: 'media:signature',
  windowMs: 15 * 60 * 1000,
  maxRequests: 30,
  keyGenerator: (req) => (req.user?.id ? `user:${req.user.id}` : `ip:${getClientIp(req)}`),
  message: 'Bạn đã yêu cầu chữ ký tải tệp quá nhiều lần liên tiếp.',
});

export const ticketCreateRateLimiter = createRateLimiterMiddleware({
  namespace: 'tickets:create',
  windowMs: 10 * 60 * 1000,
  maxRequests: 25,
  keyGenerator: (req) => (req.user?.id ? `user:${req.user.id}` : `ip:${getClientIp(req)}`),
  message: 'Bạn đã gửi quá nhiều phiếu sự cố trong thời gian ngắn.',
});

export const sensitiveActionRateLimiter = createRateLimiterMiddleware({
  namespace: 'api:sensitive',
  windowMs: 10 * 60 * 1000,
  maxRequests: 40,
  keyGenerator: (req) => (req.user?.id ? `user:${req.user.id}` : `ip:${getClientIp(req)}`),
  message: 'Quá nhiều yêu cầu thao tác nhạy cảm trong thời gian ngắn.',
});

export function resetAllRateLimiters(): void {
  sharedStore.clear();
  accountFailureCounters.clear();
  activeAccountLocks.clear();
}
