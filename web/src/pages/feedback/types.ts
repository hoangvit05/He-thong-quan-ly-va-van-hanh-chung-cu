// =========================================================================
// KIỂU DỮ LIỆU ĐỐI TƯỢNG PHẢN ÁNH CƯ DÂN (FEEDBACK TYPES)
// =========================================================================

export interface FeedbackResident {
  id: number;
  fullName: string;
  roomId?: number | null;
}

export interface FeedbackRoom {
  id: number;
  roomNumber: string;
  floor?: number;
}

export interface FeedbackItem {
  id: number;
  residentId: number;
  resident?: FeedbackResident | null;
  roomId?: number | null;
  room?: FeedbackRoom | null;
  title: string;
  content: string;
  reply?: string | null;
  isResolved: boolean;
  repliedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type FeedbackStatusFilter = 'ALL' | 'PENDING' | 'RESOLVED';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiErrorShape {
  status?: number;
  message?: string;
  data?: unknown;
}
