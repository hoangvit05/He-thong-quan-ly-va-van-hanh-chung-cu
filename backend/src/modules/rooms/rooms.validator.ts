// =========================================================================
// VALIDATOR PHÂN HỆ QUẢN LÝ CĂN HỘ (ROOMS MODULE)
// Phụ trách: Việt Hoàng (Backend Lead)
// =========================================================================

import { RoomStatus } from '@prisma/client';
import { MAX_POSTGRES_INT4, parsePositiveInt } from '../../common/utils/validation';

function parseStrictInteger(val: unknown): number | null {
  if (val === undefined || val === null || typeof val === 'boolean') return null;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!/^-?\d+$/.test(trimmed)) return null;
    const num = Number(trimmed);
    return Number.isSafeInteger(num) && Math.abs(num) <= MAX_POSTGRES_INT4 ? num : null;
  }
  if (typeof val === 'number') {
    return Number.isInteger(val) && Math.abs(val) <= MAX_POSTGRES_INT4 ? val : null;
  }
  return null;
}

function parseStrictPositiveNumber(val: unknown): number | null {
  if (val === undefined || val === null || typeof val === 'boolean') return null;
  if (typeof val === 'string' && val.trim() === '') return null;
  if (typeof val !== 'string' && typeof val !== 'number') return null;
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export interface ValidationResult<T> {
  isValid: boolean;
  errors: string[];
  parsed?: T;
}

export interface RoomsQuery {
  page: number;
  limit: number;
  search?: string;
  floor?: number;
  status?: RoomStatus;
}

export interface CreateRoomInput {
  roomNumber: string;
  floor: number;
  area: number;
  status: RoomStatus;
}

export interface UpdateRoomInput {
  roomNumber?: string;
  floor?: number;
  area?: number;
  status?: RoomStatus;
}

const VALID_ROOM_STATUSES: RoomStatus[] = [
  RoomStatus.VACANT,
  RoomStatus.OCCUPIED,
  RoomStatus.MAINTENANCE,
];

/**
 * Validate query params cho API GET /api/rooms
 */
export function validateRoomsQuery(query: any): ValidationResult<RoomsQuery> {
  const errors: string[] = [];
  const q = query || {};

  let page = 1;
  if (q.page !== undefined && q.page !== '') {
    const parsedPage = parsePositiveInt(q.page);
    if (!parsedPage) {
      errors.push("Tham số 'page' phải là số nguyên dương lớn hơn hoặc bằng 1.");
    } else {
      page = parsedPage;
    }
  }

  let limit = 20;
  if (q.limit !== undefined && q.limit !== '') {
    const parsedLimit = parsePositiveInt(q.limit);
    if (!parsedLimit || parsedLimit > 100) {
      errors.push("Tham số 'limit' phải là số nguyên từ 1 đến 100.");
    } else {
      limit = parsedLimit;
    }
  }

  if (Number(page - 1) * Number(limit) > MAX_POSTGRES_INT4) {
    errors.push("Tham số 'page' vượt quá giới hạn phân trang cho phép.");
  }

  let floor: number | undefined;
  if (q.floor !== undefined && q.floor !== '') {
    const parsedFloor = parseStrictInteger(q.floor);
    if (parsedFloor === null) {
      errors.push("Tham số 'floor' phải là số nguyên hợp lệ.");
    } else {
      floor = parsedFloor;
    }
  }

  let status: RoomStatus | undefined;
  if (q.status !== undefined && q.status !== '') {
    const statusStr = String(q.status).toUpperCase();
    if (VALID_ROOM_STATUSES.includes(statusStr as RoomStatus)) {
      status = statusStr as RoomStatus;
    } else {
      errors.push(
        `Tham số 'status' không hợp lệ. Các giá trị hợp lệ: ${VALID_ROOM_STATUSES.join(', ')}.`
      );
    }
  }

  const search = typeof q.search === 'string' && q.search.trim() ? q.search.trim().slice(0, 100) : undefined;

  if (errors.length > 0) {
    return { isValid: false, errors };
  }

  return {
    isValid: true,
    errors: [],
    parsed: { page, limit, search, floor, status },
  };
}

/**
 * Validate payload cho API POST /api/rooms
 */
export function validateCreateRoomInput(body: any): ValidationResult<CreateRoomInput> {
  const errors: string[] = [];

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      isValid: false,
      errors: ['Dữ liệu tạo căn hộ không hợp lệ (yêu cầu JSON object).'],
    };
  }

  const { roomNumber, floor, area, status } = body;

  // 1. Validate roomNumber
  if (roomNumber === undefined || roomNumber === null || typeof roomNumber !== 'string') {
    errors.push('Số phòng (roomNumber) là bắt buộc và phải là chuỗi văn bản.');
  } else {
    const trimmed = roomNumber.trim();
    if (!trimmed) {
      errors.push('Số phòng (roomNumber) không được để trống.');
    } else if (trimmed.length > 50) {
      errors.push('Số phòng (roomNumber) không được vượt quá 50 ký tự.');
    } else if (trimmed.includes(':')) {
      errors.push('Số phòng (roomNumber) không được chứa dấu hai chấm (:).');
    }
  }

  // 2. Validate floor
  const parsedFloor = parseStrictInteger(floor);
  if (floor === undefined || floor === null || floor === '') {
    errors.push('Tầng (floor) là bắt buộc.');
  } else if (parsedFloor === null) {
    errors.push('Tầng (floor) phải là số nguyên hợp lệ.');
  }

  // 3. Validate area
  const parsedArea = parseStrictPositiveNumber(area);
  if (area === undefined || area === null || area === '') {
    errors.push('Diện tích (area) là bắt buộc.');
  } else if (parsedArea === null) {
    errors.push('Diện tích (area) phải là số dương lớn hơn 0.');
  }

  // 4. Validate status (khởi tạo: chỉ chấp nhận VACANT hoặc MAINTENANCE, cấm OCCUPIED khi tạo mới)
  let initialStatus: RoomStatus = RoomStatus.VACANT;
  if (status !== undefined && status !== null && status !== '') {
    const statusStr = String(status).toUpperCase();
    if (statusStr === RoomStatus.OCCUPIED) {
      errors.push(
        'Không thể khởi tạo căn hộ ở trạng thái Đang có người ở (OCCUPIED) khi chưa có cư dân được phê duyệt.'
      );
    } else if (statusStr === RoomStatus.VACANT || statusStr === RoomStatus.MAINTENANCE) {
      initialStatus = statusStr as RoomStatus;
    } else {
      errors.push(
        `Trạng thái căn hộ không hợp lệ. Chỉ chấp nhận: ${RoomStatus.VACANT}, ${RoomStatus.MAINTENANCE}.`
      );
    }
  }

  if (errors.length > 0) {
    return { isValid: false, errors };
  }

  return {
    isValid: true,
    errors: [],
    parsed: {
      roomNumber: String(roomNumber).trim(),
      floor: Number(floor),
      area: Number(area),
      status: initialStatus,
    },
  };
}

/**
 * Validate payload cho API PUT /api/rooms/:id
 */
export function validateUpdateRoomInput(body: any): ValidationResult<UpdateRoomInput> {
  const errors: string[] = [];

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      isValid: false,
      errors: ['Dữ liệu cập nhật căn hộ không hợp lệ (yêu cầu JSON object).'],
    };
  }

  const { roomNumber, floor, area, status } = body;
  const hasUpdateFields =
    roomNumber !== undefined ||
    floor !== undefined ||
    area !== undefined ||
    status !== undefined;

  if (!hasUpdateFields) {
    return {
      isValid: false,
      errors: ['Cần cung cấp ít nhất một trường để cập nhật (roomNumber, floor, area, status).'],
    };
  }

  const parsed: UpdateRoomInput = {};

  // 1. roomNumber nếu có
  if (roomNumber !== undefined) {
    if (typeof roomNumber !== 'string') {
      errors.push('Số phòng (roomNumber) phải là chuỗi văn bản.');
    } else {
      const trimmed = roomNumber.trim();
      if (!trimmed) {
        errors.push('Số phòng (roomNumber) không được để trống.');
      } else if (trimmed.length > 50) {
        errors.push('Số phòng (roomNumber) không được vượt quá 50 ký tự.');
      } else if (trimmed.includes(':')) {
        errors.push('Số phòng (roomNumber) không được chứa dấu hai chấm (:).');
      } else {
        parsed.roomNumber = trimmed;
      }
    }
  }

  // 2. floor nếu có
  if (floor !== undefined) {
    const parsedFloor = parseStrictInteger(floor);
    if (parsedFloor === null) {
      errors.push('Tầng (floor) phải là số nguyên hợp lệ.');
    } else {
      parsed.floor = parsedFloor;
    }
  }

  // 3. area nếu có
  if (area !== undefined) {
    const parsedArea = parseStrictPositiveNumber(area);
    if (parsedArea === null) {
      errors.push('Diện tích (area) phải là số dương lớn hơn 0.');
    } else {
      parsed.area = parsedArea;
    }
  }

  // 4. status nếu có
  if (status !== undefined) {
    const statusStr = String(status).toUpperCase();
    if (VALID_ROOM_STATUSES.includes(statusStr as RoomStatus)) {
      parsed.status = statusStr as RoomStatus;
    } else {
      errors.push(
        `Trạng thái căn hộ không hợp lệ. Các giá trị hợp lệ: ${VALID_ROOM_STATUSES.join(', ')}.`
      );
    }
  }

  if (errors.length > 0) {
    return { isValid: false, errors };
  }

  return {
    isValid: true,
    errors: [],
    parsed,
  };
}

/**
 * Validate param id cho API phòng
 */
export function validateRoomIdParam(paramId: any): { isValid: boolean; roomId?: number; error?: string } {
  if (paramId === undefined || paramId === null || paramId === '') {
    return { isValid: false, error: 'Mã định danh căn hộ (id) là bắt buộc.' };
  }

  const id = parsePositiveInt(paramId);
  if (!id) {
    return { isValid: false, error: 'Mã định danh căn hộ (id) phải là số nguyên dương.' };
  }

  return { isValid: true, roomId: id };
}
