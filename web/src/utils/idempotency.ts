// =========================================================================
// PERSISTENT IDEMPOTENCY KEY MANAGEMENT FOR WEB MUTATIONS
// Phù hợp hợp đồng Idempotency-Key của Backend (TTL 24h, Regex [A-Za-z0-9._:-]{1,128})
// =========================================================================

export const WEB_IDEMPOTENCY_STORAGE_KEY = 'web_pending_payment_idempotency';
export const WEB_TICKET_IDEMPOTENCY_STORAGE_KEY = 'web_pending_ticket_idempotency';
export const WEB_IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

export interface TicketPayloadSignatureInput {
  title?: string;
  category: string;
  description: string;
  roomId?: null;
  mediaUrl?: string;
  mediaUrls?: string[];
}

export interface PendingTicketIdempotencyEntry {
  userId: number;
  idempotencyKey: string;
  fingerprint: string;
  createdAt: number;
}

export interface PaymentPayloadSignatureInput {
  invoiceId: number;
  paidAmount: number;
  paymentMethod: string;
  transactionCode?: string;
  note?: string;
}

export interface PendingIdempotencyEntry {
  userId: number;
  invoiceId: number;
  idempotencyKey: string;
  fingerprint: string;
  createdAt: number;
}

export function generateIdempotencyKey(prefix = 'web-pay'): string {
  const safePrefix = prefix.replace(/[^A-Za-z0-9._:-]/g, '').slice(0, 20) || 'web';
  const rand =
    typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random()
          .toString(36)
          .slice(2, 10)}`;
  return `${safePrefix}-${rand}`.slice(0, 128);
}

export function computePaymentPayloadFingerprint(input: PaymentPayloadSignatureInput): string {
  const normalized = {
    invoiceId: input.invoiceId,
    paidAmount: Number(input.paidAmount).toFixed(2),
    paymentMethod: String(input.paymentMethod || '').trim().toUpperCase(),
    transactionCode: input.transactionCode ? input.transactionCode.trim().toUpperCase() : null,
    note: input.note ? input.note.trim() : null,
  };
  return JSON.stringify(normalized);
}

function readEntries(): Record<string, PendingIdempotencyEntry> {
  try {
    if (typeof sessionStorage === 'undefined') return {};
    const raw = sessionStorage.getItem(WEB_IDEMPOTENCY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, PendingIdempotencyEntry>;
  } catch {
    return {};
  }
}

function writeEntries(entries: Record<string, PendingIdempotencyEntry>): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (Object.keys(entries).length === 0) {
      sessionStorage.removeItem(WEB_IDEMPOTENCY_STORAGE_KEY);
      return;
    }
    sessionStorage.setItem(WEB_IDEMPOTENCY_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Best-effort persistence when sessionStorage is unavailable
  }
}

/**
 * Trả về Idempotency-Key hiện tại nếu cùng userId + invoiceId + payload chưa hết hạn,
 * hoặc sinh khóa mới nếu payload thay đổi hay chưa có khóa.
 */
export function getOrCreatePaymentIdempotencyKey(
  userId: number,
  input: PaymentPayloadSignatureInput
): string {
  const now = Date.now();
  const fingerprint = computePaymentPayloadFingerprint(input);
  const storeKey = `${userId}:${input.invoiceId}`;
  const entries = readEntries();

  for (const [k, entry] of Object.entries(entries)) {
    if (!entry || typeof entry.createdAt !== 'number' || now - entry.createdAt > WEB_IDEMPOTENCY_TTL_MS) {
      delete entries[k];
    }
  }

  const existing = entries[storeKey];
  if (
    existing &&
    existing.userId === userId &&
    existing.invoiceId === input.invoiceId &&
    existing.fingerprint === fingerprint &&
    /^[A-Za-z0-9._:-]{1,128}$/.test(existing.idempotencyKey)
  ) {
    return existing.idempotencyKey;
  }

  const nextKey = generateIdempotencyKey(`pay-${input.invoiceId}`);
  entries[storeKey] = {
    userId,
    invoiceId: input.invoiceId,
    idempotencyKey: nextKey,
    fingerprint,
    createdAt: now,
  };
  writeEntries(entries);
  return nextKey;
}

export function clearPaymentIdempotencyKey(userId: number, invoiceId: number): void {
  const storeKey = `${userId}:${invoiceId}`;
  const entries = readEntries();
  if (storeKey in entries) {
    delete entries[storeKey];
    writeEntries(entries);
  }
}

export function clearAllWebIdempotencyKeys(): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(WEB_IDEMPOTENCY_STORAGE_KEY);
      sessionStorage.removeItem(WEB_TICKET_IDEMPOTENCY_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function computeTicketPayloadFingerprint(input: TicketPayloadSignatureInput): string {
  const normalizedMediaUrls =
    Array.isArray(input.mediaUrls) && input.mediaUrls.length > 0
      ? input.mediaUrls.map((u) => String(u || '').trim()).filter(Boolean)
      : undefined;
  const normalized = {
    title: input.title ? input.title.trim() : null,
    category: String(input.category || '').trim(),
    description: String(input.description || '').trim(),
    roomId: input.roomId === null ? null : undefined,
    mediaUrl: input.mediaUrl ? input.mediaUrl.trim() : null,
    ...(normalizedMediaUrls ? { mediaUrls: normalizedMediaUrls } : {}),
  };
  return JSON.stringify(normalized);
}

function readTicketEntries(): Record<string, PendingTicketIdempotencyEntry> {
  try {
    if (typeof sessionStorage === 'undefined') return {};
    const raw = sessionStorage.getItem(WEB_TICKET_IDEMPOTENCY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, PendingTicketIdempotencyEntry>;
  } catch {
    return {};
  }
}

function writeTicketEntries(entries: Record<string, PendingTicketIdempotencyEntry>): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (Object.keys(entries).length === 0) {
      sessionStorage.removeItem(WEB_TICKET_IDEMPOTENCY_STORAGE_KEY);
      return;
    }
    sessionStorage.setItem(WEB_TICKET_IDEMPOTENCY_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Best-effort persistence when sessionStorage is unavailable
  }
}

export function getOrCreateTicketIdempotencyKey(
  userId: number,
  input: TicketPayloadSignatureInput
): string {
  const now = Date.now();
  const fingerprint = computeTicketPayloadFingerprint(input);
  const storeKey = `${userId}:ticket`;
  const entries = readTicketEntries();

  for (const [k, entry] of Object.entries(entries)) {
    if (!entry || typeof entry.createdAt !== 'number' || now - entry.createdAt > WEB_IDEMPOTENCY_TTL_MS) {
      delete entries[k];
    }
  }

  const existing = entries[storeKey];
  if (
    existing &&
    existing.userId === userId &&
    existing.fingerprint === fingerprint &&
    /^[A-Za-z0-9._:-]{1,128}$/.test(existing.idempotencyKey)
  ) {
    return existing.idempotencyKey;
  }

  const nextKey = generateIdempotencyKey('web-tkt');
  entries[storeKey] = {
    userId,
    idempotencyKey: nextKey,
    fingerprint,
    createdAt: now,
  };
  writeTicketEntries(entries);
  return nextKey;
}

export function clearTicketIdempotencyKey(userId: number): void {
  const storeKey = `${userId}:ticket`;
  const entries = readTicketEntries();
  if (storeKey in entries) {
    delete entries[storeKey];
    writeTicketEntries(entries);
  }
}
