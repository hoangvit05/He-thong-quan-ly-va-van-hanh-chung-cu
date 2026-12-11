// =========================================================================
// KIỂU DỮ LIỆU MODULE CĂN HỘ & CƯ DÂN (RESIDENTS & ROOMS TYPES)
// =========================================================================

export type RoomStatusType = 'VACANT' | 'OCCUPIED' | 'MAINTENANCE';

export interface RoomItem {
  id: number;
  roomNumber: string;
  floor: number;
  area: number;
  status: RoomStatusType;
  residentCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ResidentItem {
  id: number;
  username: string;
  fullName: string;
  phone?: string | null;
  email?: string | null;
  role: string;
  roomId?: number | null;
  isApproved: boolean;
  createdAt: string;
  room?: {
    id: number;
    roomNumber: string;
    floor: number;
    area: number;
    status?: string;
  } | null;
}

export interface RoomFormData {
  roomNumber: string;
  floor: string;
  area: string;
  status: RoomStatusType;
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
  raw?: unknown;
}
