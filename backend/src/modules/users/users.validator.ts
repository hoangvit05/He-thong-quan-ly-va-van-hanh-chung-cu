import { Role } from '@prisma/client';
import { normalizePhone, validatePasswordStrength } from '../../common/utils/security';
import { MAX_POSTGRES_INT4, parsePositiveInt } from '../../common/utils/validation';

export interface ValidationResult<T> {
  isValid: boolean;
  errors: string[];
  parsed?: T;
}

export interface AdminUsersQuery {
  role?: Role;
  isActive?: boolean;
  page: number;
  limit: number;
  search?: string;
}

export interface CreateStaffInput {
  username: string;
  password: string;
  fullName: string;
  role: Role;
  phone?: string | null;
  email?: string | null;
}

export interface CreateResidentInput {
  username: string;
  password: string;
  fullName: string;
  phone?: string | null;
  email?: string | null;
  roomId: number | null;
  isApproved: boolean;
}

export interface UpdateAdminUserInput {
  fullName?: string;
  phone?: string | null;
  email?: string | null;
}

export interface AdminResetPasswordInput {
  newPassword: string;
}

export interface ResidentsQuery {
  roomId?: number;
  isApproved?: boolean;
  page: number;
  limit: number;
  search?: string;
}

const ALLOWED_STAFF_ROLES: Role[] = [Role.BQL, Role.TECHNICIAN];

/**
 * Validate query params cho API GET /api/admin/users
 */
export function validateAdminUsersQuery(query: any): ValidationResult<AdminUsersQuery> {
  const errors: string[] = [];
  const q = query || {};

  let role: Role | undefined;
  if (q.role !== undefined && q.role !== '') {
    const roleStr = String(q.role).toUpperCase();
    if (Object.values(Role).includes(roleStr as Role)) {
      role = roleStr as Role;
    } else {
      errors.push(`Tham số 'role' không hợp lệ. Các giá trị hợp lệ: ${Object.values(Role).join(', ')}.`);
    }
  }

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

  if ((page - 1) * limit > MAX_POSTGRES_INT4) {
    errors.push("Tham số 'page' vượt quá giới hạn phân trang cho phép.");
  }

  let isActive: boolean | undefined;
  if (q.isActive !== undefined && q.isActive !== '') {
    const rawActive = String(q.isActive).trim().toLowerCase();
    if (rawActive === 'true') {
      isActive = true;
    } else if (rawActive === 'false') {
      isActive = false;
    } else {
      errors.push("Tham số 'isActive' phải là 'true' hoặc 'false'.");
    }
  }

  const search = typeof q.search === 'string' && q.search.trim() ? q.search.trim().slice(0, 100) : undefined;

  if (errors.length > 0) {
    return { isValid: false, errors };
  }

  return {
    isValid: true,
    errors: [],
    parsed: { role, isActive, page, limit, search },
  };
}

function parseAccountIdentityFields(
  body: any,
  errors: string[]
): { username: string; password: string; fullName: string; phone: string | null; email: string | null } {
  // 1. Username
  if (!body.username || typeof body.username !== 'string' || !body.username.trim()) {
    errors.push('Tên đăng nhập (username) là bắt buộc.');
  } else {
    const trimmedUsername = body.username.trim();
    if (trimmedUsername.length < 3 || trimmedUsername.length > 50) {
      errors.push('Tên đăng nhập phải có độ dài từ 3 đến 50 ký tự.');
    } else if (!/^[a-zA-Z0-9_]+$/.test(trimmedUsername)) {
      errors.push('Tên đăng nhập chỉ được chứa các ký tự chữ cái, số và dấu gạch dưới (_).');
    }
  }

  // 2. Password
  const passwordCheck = validatePasswordStrength(body.password, 'Mật khẩu');
  if (!passwordCheck.isValid && passwordCheck.error) {
    errors.push(passwordCheck.error);
  }

  // 3. FullName
  if (!body.fullName || typeof body.fullName !== 'string' || !body.fullName.trim()) {
    errors.push('Họ và tên (fullName) là bắt buộc.');
  } else {
    const trimmedFullName = body.fullName.trim();
    if (trimmedFullName.length < 2 || trimmedFullName.length > 100) {
      errors.push('Họ và tên phải có độ dài từ 2 đến 100 ký tự.');
    }
  }

  // 4. Phone (optional, normalized)
  let phone: string | null = null;
  if (body.phone !== undefined && body.phone !== null && body.phone !== '') {
    if (typeof body.phone !== 'string') {
      errors.push('Số điện thoại phải là chuỗi ký tự.');
    } else {
      const normalized = normalizePhone(body.phone);
      if (!/^(0|\+)[0-9]{7,15}$/.test(normalized) && !/^[0-9]{8,15}$/.test(normalized)) {
        errors.push('Số điện thoại không hợp lệ (yêu cầu từ 8 đến 15 chữ số).');
      } else {
        phone = normalized;
      }
    }
  }

  // 5. Email (optional)
  let email: string | null = null;
  if (body.email !== undefined && body.email !== null && body.email !== '') {
    if (typeof body.email !== 'string') {
      errors.push('Email phải là chuỗi ký tự.');
    } else {
      const trimmedEmail = body.email.trim().toLowerCase();
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (trimmedEmail.length > 100 || !emailRegex.test(trimmedEmail)) {
        errors.push('Định dạng email không hợp lệ.');
      } else {
        email = trimmedEmail;
      }
    }
  }

  return {
    username: typeof body.username === 'string' ? body.username.trim() : '',
    password: typeof body.password === 'string' ? body.password : '',
    fullName: typeof body.fullName === 'string' ? body.fullName.trim() : '',
    phone,
    email,
  };
}

/**
 * Validate dữ liệu đầu vào cho API POST /api/admin/users
 */
export function validateCreateStaffInput(body: any): ValidationResult<CreateStaffInput> {
  const errors: string[] = [];

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      isValid: false,
      errors: ['Dữ liệu gửi lên không hợp lệ (yêu cầu JSON object).'],
    };
  }

  const base = parseAccountIdentityFields(body, errors);

  // Role - Chỉ cho phép BQL hoặc TECHNICIAN
  if (!body.role) {
    errors.push(`Vai trò (role) là bắt buộc. Chỉ cho phép: ${ALLOWED_STAFF_ROLES.join(', ')}.`);
  } else {
    const roleStr = String(body.role).toUpperCase();
    if (!ALLOWED_STAFF_ROLES.includes(roleStr as Role)) {
      errors.push(`Vai trò '${body.role}' không được phép tạo qua API này. Chỉ cho phép tạo: ${ALLOWED_STAFF_ROLES.join(', ')}.`);
    }
  }

  if (errors.length > 0) {
    return { isValid: false, errors };
  }

  return {
    isValid: true,
    errors: [],
    parsed: {
      username: base.username,
      password: base.password,
      fullName: base.fullName,
      role: String(body.role).toUpperCase() as Role,
      phone: base.phone,
      email: base.email,
    },
  };
}

/**
 * Validate dữ liệu đầu vào cho API POST /api/apartments/residents (BQL tạo tài khoản cư dân)
 */
export function validateCreateResidentInput(body: any): ValidationResult<CreateResidentInput> {
  const errors: string[] = [];

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      isValid: false,
      errors: ['Dữ liệu gửi lên không hợp lệ (yêu cầu JSON object).'],
    };
  }

  const base = parseAccountIdentityFields(body, errors);

  let roomId: number | null = null;
  if (body.roomId !== undefined && body.roomId !== null && body.roomId !== '') {
    const parsedRoomId = parsePositiveInt(body.roomId);
    if (!parsedRoomId) {
      errors.push('Mã căn hộ (roomId) phải là số nguyên dương hợp lệ.');
    } else {
      roomId = parsedRoomId;
    }
  }

  let isApproved = false;
  if (body.isApproved !== undefined) {
    if (typeof body.isApproved !== 'boolean') {
      errors.push('Trường isApproved phải là giá trị boolean.');
    } else {
      isApproved = body.isApproved;
    }
  }

  if (isApproved && roomId === null) {
    errors.push('Cần chọn căn hộ (roomId) khi phê duyệt ngay tài khoản cư dân.');
  }

  if (errors.length > 0) {
    return { isValid: false, errors };
  }

  return {
    isValid: true,
    errors: [],
    parsed: {
      username: base.username,
      password: base.password,
      fullName: base.fullName,
      phone: base.phone,
      email: base.email,
      roomId,
      isApproved,
    },
  };
}

/**
 * Validate query params cho API GET /api/apartments/residents
 */
export function validateResidentsQuery(query: any): ValidationResult<ResidentsQuery> {
  const errors: string[] = [];
  const q = query || {};

  let roomId: number | undefined;
  if (q.roomId !== undefined && q.roomId !== '') {
    const parsedRoomId = parsePositiveInt(q.roomId);
    if (!parsedRoomId) {
      errors.push("Tham số 'roomId' phải là số nguyên dương.");
    } else {
      roomId = parsedRoomId;
    }
  }

  let isApproved: boolean | undefined;
  if (q.isApproved !== undefined && q.isApproved !== '') {
    const val = String(q.isApproved).toLowerCase().trim();
    if (val === 'true') {
      isApproved = true;
    } else if (val === 'false') {
      isApproved = false;
    } else {
      errors.push("Tham số 'isApproved' phải là giá trị boolean ('true' hoặc 'false').");
    }
  }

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

  if ((page - 1) * limit > MAX_POSTGRES_INT4) {
    errors.push("Tham số 'page' vượt quá giới hạn phân trang cho phép.");
  }

  const search = typeof q.search === 'string' && q.search.trim() ? q.search.trim().slice(0, 100) : undefined;

  if (errors.length > 0) {
    return { isValid: false, errors };
  }

  return {
    isValid: true,
    errors: [],
    parsed: { roomId, isApproved, page, limit, search },
  };
}

/**
 * Validate param id cho API duyệt cư dân
 */
export function validateUserIdParam(paramId: any): { isValid: boolean; userId?: number; error?: string } {
  if (paramId === undefined || paramId === null || paramId === '') {
    return { isValid: false, error: 'Mã định danh người dùng (id) là bắt buộc.' };
  }

  const id = parsePositiveInt(paramId);
  if (!id) {
    return { isValid: false, error: 'Mã định danh người dùng (id) phải là số nguyên dương.' };
  }

  return { isValid: true, userId: id };
}

/**
 * Validate input cho API gán hoặc gỡ phòng cư dân (PUT /api/apartments/residents/:id/room)
 * - roomId số nguyên dương: gán / chuyển căn hộ
 * - roomId === null: gỡ cư dân khỏi căn hộ (move-out)
 */
export function validateAssignRoomInput(body: any): {
  isValid: boolean;
  roomId?: number | null;
  error?: string;
} {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { isValid: false, error: 'Dữ liệu gán căn hộ không hợp lệ (yêu cầu JSON object).' };
  }

  const { roomId } = body;
  if (roomId === null) {
    return {
      isValid: true,
      roomId: null,
    };
  }

  if (roomId === undefined || roomId === '') {
    return { isValid: false, error: 'Mã căn hộ (roomId) là bắt buộc.' };
  }

  const parsedRoomId = parsePositiveInt(roomId);
  if (!parsedRoomId) {
    return { isValid: false, error: 'Mã căn hộ (roomId) phải là số nguyên dương hợp lệ.' };
  }

  return {
    isValid: true,
    roomId: parsedRoomId,
  };
}

/**
 * Validate input cập nhật thông tin tài khoản (PUT /api/admin/users/:id)
 */
export function validateUpdateAdminUserInput(body: any): ValidationResult<UpdateAdminUserInput> {
  const errors: string[] = [];

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { isValid: false, errors: ['Dữ liệu cập nhật tài khoản không hợp lệ (yêu cầu JSON object).'] };
  }

  const hasFullName = Object.prototype.hasOwnProperty.call(body, 'fullName');
  const hasPhone = Object.prototype.hasOwnProperty.call(body, 'phone');
  const hasEmail = Object.prototype.hasOwnProperty.call(body, 'email');

  if (!hasFullName && !hasPhone && !hasEmail) {
    return { isValid: false, errors: ['Cần cung cấp ít nhất họ tên, số điện thoại hoặc email để cập nhật.'] };
  }

  const parsed: UpdateAdminUserInput = {};

  if (hasFullName) {
    if (typeof body.fullName !== 'string' || !body.fullName.trim()) {
      errors.push('Họ và tên (fullName) không được để trống.');
    } else {
      const trimmedName = body.fullName.trim();
      if (trimmedName.length < 2 || trimmedName.length > 100) {
        errors.push('Họ và tên phải có độ dài từ 2 đến 100 ký tự.');
      } else {
        parsed.fullName = trimmedName;
      }
    }
  }

  if (hasPhone) {
    if (body.phone === null || body.phone === '') {
      parsed.phone = null;
    } else if (typeof body.phone !== 'string') {
      errors.push('Số điện thoại phải là chuỗi ký tự.');
    } else {
      const normalized = normalizePhone(body.phone);
      if (!normalized) {
        parsed.phone = null;
      } else if (!/^(0|\+)[0-9]{7,15}$/.test(normalized) && !/^[0-9]{8,15}$/.test(normalized)) {
        errors.push('Số điện thoại không hợp lệ (yêu cầu từ 8 đến 15 chữ số).');
      } else {
        parsed.phone = normalized;
      }
    }
  }

  if (hasEmail) {
    if (body.email === null || body.email === '') {
      parsed.email = null;
    } else if (typeof body.email !== 'string') {
      errors.push('Email phải là chuỗi ký tự.');
    } else {
      const trimmedEmail = body.email.trim().toLowerCase();
      if (!trimmedEmail) {
        parsed.email = null;
      } else if (trimmedEmail.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        errors.push('Định dạng email không hợp lệ.');
      } else {
        parsed.email = trimmedEmail;
      }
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
 * Validate mật khẩu đặt lại bởi ADMIN (POST /api/admin/users/:id/reset-password)
 */
export function validateAdminResetPasswordInput(body: any): ValidationResult<AdminResetPasswordInput> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { isValid: false, errors: ['Dữ liệu đặt lại mật khẩu không hợp lệ (yêu cầu JSON object).'] };
  }

  const strength = validatePasswordStrength(body.newPassword, 'Mật khẩu mới');
  if (!strength.isValid && strength.error) {
    return { isValid: false, errors: [strength.error] };
  }

  return {
    isValid: true,
    errors: [],
    parsed: { newPassword: String(body.newPassword) },
  };
}
