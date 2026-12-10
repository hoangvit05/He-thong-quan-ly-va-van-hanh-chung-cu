import AsyncStorage from '@react-native-async-storage/async-storage';
import { tokenStore } from './apiClient';
import { sessionDigestForToken } from './media';

export const PENDING_TICKET_IDEMPOTENCY_KEY = '@apartment-management/pending-ticket-idempotency';
export const PENDING_TICKET_IDEMPOTENCY_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface TicketPayloadForIdempotency {
  title?: string;
  category: string;
  description: string;
  roomId?: null;
  mediaUrl?: string;
}

export interface TicketFormDraft {
  title: string;
  category: string;
  description: string;
  common: boolean;
}

export interface PendingTicketIdempotencyRecord {
  idempotencyKey: string;
  payloadFingerprint: string;
  draft: TicketFormDraft;
  savedAt: number;
}

let storageQueue: Promise<unknown> = Promise.resolve();
function runTicketIdempotencyStorage<T>(job: () => Promise<T>): Promise<T> {
  const next = storageQueue.then(job);
  storageQueue = next.catch(() => undefined);
  return next;
}

export function generateTicketIdempotencyKey(): string {
  const ts = Date.now().toString(36);
  let rand = '';
  const globalCrypto = (globalThis as { crypto?: { getRandomValues?: (buf: Uint8Array) => void; randomUUID?: () => string } }).crypto;
  if (globalCrypto && typeof globalCrypto.randomUUID === 'function') {
    rand = globalCrypto.randomUUID();
  } else if (globalCrypto && typeof globalCrypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(12);
    globalCrypto.getRandomValues(bytes);
    rand = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  } else {
    rand = `${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 10)}`;
  }
  return `tkt-${ts}-${rand}`.replace(/[^A-Za-z0-9._:-]/g, '').slice(0, 128);
}

export function computeTicketPayloadFingerprint(payload: TicketPayloadForIdempotency): string {
  return JSON.stringify({
    title: typeof payload.title === 'string' && payload.title.trim() ? payload.title.trim() : null,
    category: payload.category.trim(),
    description: payload.description.trim(),
    common: payload.roomId === null,
    mediaUrl: typeof payload.mediaUrl === 'string' && payload.mediaUrl.trim() ? payload.mediaUrl.trim() : null,
  });
}

function isValidStoredRecord(raw: unknown, expectedDigest: string): raw is PendingTicketIdempotencyRecord & { sessionDigest: string } {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Record<string, unknown>;
  if (r.sessionDigest !== expectedDigest) return false;
  if (typeof r.idempotencyKey !== 'string' || !/^[A-Za-z0-9._:-]{1,128}$/.test(r.idempotencyKey)) return false;
  if (typeof r.payloadFingerprint !== 'string' || !r.payloadFingerprint) return false;
  if (typeof r.savedAt !== 'number' || !Number.isFinite(r.savedAt)) return false;
  const age = Date.now() - r.savedAt;
  if (age > PENDING_TICKET_IDEMPOTENCY_MAX_AGE_MS || age < -60000) return false;
  const draft = r.draft as Record<string, unknown> | undefined;
  if (
    !draft ||
    typeof draft !== 'object' ||
    typeof draft.title !== 'string' ||
    typeof draft.category !== 'string' ||
    typeof draft.description !== 'string' ||
    typeof draft.common !== 'boolean'
  ) {
    return false;
  }
  return true;
}

export async function clearPendingTicketSubmission(): Promise<void> {
  await runTicketIdempotencyStorage(async () => {
    try {
      await AsyncStorage.removeItem(PENDING_TICKET_IDEMPOTENCY_KEY);
    } catch {
      // Best-effort local storage clear
    }
  });
}

export async function loadPendingTicketSubmission(): Promise<PendingTicketIdempotencyRecord | null> {
  return runTicketIdempotencyStorage(async () => {
    try {
      const snapshot = await tokenStore.snapshot();
      if (!snapshot.token) {
        await AsyncStorage.removeItem(PENDING_TICKET_IDEMPOTENCY_KEY);
        return null;
      }
      const raw = await AsyncStorage.getItem(PENDING_TICKET_IDEMPOTENCY_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as unknown;
      const expectedDigest = sessionDigestForToken(snapshot.token);
      if (!isValidStoredRecord(parsed, expectedDigest)) {
        await AsyncStorage.removeItem(PENDING_TICKET_IDEMPOTENCY_KEY);
        return null;
      }
      return {
        idempotencyKey: parsed.idempotencyKey,
        payloadFingerprint: parsed.payloadFingerprint,
        draft: parsed.draft,
        savedAt: parsed.savedAt,
      };
    } catch {
      try {
        await AsyncStorage.removeItem(PENDING_TICKET_IDEMPOTENCY_KEY);
      } catch {
        // ignore
      }
      return null;
    }
  });
}

/**
 * Chuẩn bị Idempotency-Key cho lượt gửi báo hỏng:
 * - Tái sử dụng đúng key đã lưu nếu cùng phiên và cùng nội dung payload.
 * - Sinh key mới và lưu xuống AsyncStorage TRƯỚC khi gửi request nếu payload thay đổi hoặc chưa có key.
 */
export async function prepareTicketSubmission(
  payload: TicketPayloadForIdempotency,
  draft: TicketFormDraft,
  expectedSessionVersion?: number
): Promise<{ idempotencyKey: string; sessionVersion: number }> {
  return runTicketIdempotencyStorage(async () => {
    const snapshot = await tokenStore.snapshot();
    if (!snapshot.token) {
      throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
    }
    if (expectedSessionVersion !== undefined && snapshot.version !== expectedSessionVersion) {
      throw new Error('Phiên đăng nhập đã thay đổi.');
    }

    const digest = sessionDigestForToken(snapshot.token);
    const fingerprint = computeTicketPayloadFingerprint(payload);

    try {
      const existingRaw = await AsyncStorage.getItem(PENDING_TICKET_IDEMPOTENCY_KEY);
      if (existingRaw) {
        const parsed = JSON.parse(existingRaw) as unknown;
        if (isValidStoredRecord(parsed, digest) && parsed.payloadFingerprint === fingerprint) {
          return { idempotencyKey: parsed.idempotencyKey, sessionVersion: snapshot.version };
        }
      }
    } catch {
      // Corrupted cache -> fall through and mint fresh key
    }

    const idempotencyKey = generateTicketIdempotencyKey();
    const record = {
      sessionDigest: digest,
      idempotencyKey,
      payloadFingerprint: fingerprint,
      draft: {
        title: draft.title,
        category: draft.category,
        description: draft.description,
        common: draft.common,
      },
      savedAt: Date.now(),
    };

    try {
      await AsyncStorage.setItem(PENDING_TICKET_IDEMPOTENCY_KEY, JSON.stringify(record));
    } catch {
      // Best-effort persistence: request still proceeds with generated key
    }

    return { idempotencyKey, sessionVersion: snapshot.version };
  });
}

tokenStore.subscribe((event) => {
  if (event !== 'set') void clearPendingTicketSubmission();
});
