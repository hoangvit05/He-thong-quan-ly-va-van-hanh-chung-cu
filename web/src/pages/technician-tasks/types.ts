import { MediaResourceType } from '../../utils/mediaUpload';

// =========================================================================
// KIỂU DỮ LIỆU & HELPER HIỂN THỊ CHO KHÔNG GIAN KỸ THUẬT VIÊN
// =========================================================================

export type TicketStatusType = 'PENDING' | 'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CLOSED';

export interface TicketRoomRelation {
  id: number;
  roomNumber: string;
  floor?: number;
}

export interface TicketResidentRelation {
  id: number;
  fullName: string;
  phone?: string | null;
  email?: string | null;
}

export interface TicketTechnicianRelation {
  id: number;
  fullName: string;
  phone?: string | null;
}

export interface TechnicianTicketItem {
  id: number;
  title?: string | null;
  category: string;
  description: string;
  mediaUrl?: string | null;
  completedMediaUrl?: string | null;
  materials?: string | null;
  status: TicketStatusType;
  roomId?: number | null;
  residentId: number;
  technicianId?: number | null;
  rating?: number | null;
  ratingComment?: string | null;
  isDuplicate?: boolean;
  createdAt: string;
  updatedAt: string;
  room?: TicketRoomRelation | null;
  resident?: TicketResidentRelation | null;
  technician?: TicketTechnicianRelation | null;
}

export type StatusFilterType = 'ALL' | 'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CLOSED';

export interface TaskOverviewStats {
  total: number;
  assigned: number;
  inProgress: number;
  completed: number;
  closed: number;
}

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

export interface PreviewMediaState {
  url: string;
  title: string;
  resourceType: MediaResourceType;
}

export const CATEGORY_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'Tất cả phân loại sự cố' },
  { value: 'Điện', label: 'Điện & Chiếu sáng' },
  { value: 'Nước', label: 'Nước & Hệ thống cấp thoát nước' },
  { value: 'Thang máy', label: 'Thang máy & Cửa tự động' },
  { value: 'PCCC', label: 'PCCC & Cảnh báo cháy' },
  { value: 'Khóa cửa', label: 'Khóa thông minh & Cửa ra vào' },
  { value: 'Khác', label: 'Sự cố khác' },
];

export function formatTechnicianDateTime(isoString?: string | null): string {
  if (!isoString) return 'Chưa xác định';
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return isoString;
    return new Intl.DateTimeFormat('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(date);
  } catch {
    return isoString;
  }
}
