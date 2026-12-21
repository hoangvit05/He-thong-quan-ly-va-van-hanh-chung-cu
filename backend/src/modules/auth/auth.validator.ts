// =========================================================================
// TIỆN ÍCH KIỂM TRA HỢP LỆ VÀ XÁC THỰC DỮ LIỆU ĐẦU VÀO PHÂN HỆ AUTH
// =========================================================================

import { MAX_BCRYPT_PASSWORD_BYTES, normalizePhone, validatePasswordStrength } from '../../common/utils/security';
import { parsePositiveInt } from '../../common/utils/validation';

export interface ValidationResult<T = any> {
  isValid: boolean;
  errors: string[];
  parsed?: T;
}

export interface LoginParsedInput {
  identifier: string;
  password: string;
}

export interface RegisterParsedInput {
  username: string;
  password: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  roomId?: number;
  roomNumber?: string;
}

export interface UpdateOwnProfileInput {
  phone?: string | null;
  email?: string | null;
}

export interface ChangePasswordParsedInput {
  currentPassword: string;
  newPassword: string;
  confirmPassword?: string;
}

/**
 * Kiểm tra định dạng dữ liệu đầu vào cho yêu cầu đăng nhập (POST /api/auth/login)
 */
export function validateLoginInput(data: any): ValidationResult<LoginParsedInput> {
  const errors: string[] = [];

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { isValid: false, errors: ['Dữ liệu yêu cầu đăng nhập không đúng định dạng JSON.'] };
  }

  // Chấp nhận định danh theo identifier, username, email hoặc phone
  const rawIdentifier = data.identifier || data.username || data.email || data.phone;
  if (!rawIdentifier || typeof rawIdentifier !== 'string' || !rawIdentifier.trim()) {
    errors.push('Vui lòng cung cấp tên đăng nhập, email hoặc số điện thoại.');
  } else if (rawIdentifier.trim().length > 100) {
    errors.push('Tên đăng nhập / định danh không được vượt quá 100 ký tự.');
  }

  const rawPassword = data.password;
  if (!rawPassword || typeof rawPassword !== 'string') {
    errors.push('Vui lòng cung cấp mật khẩu.');
  } else if (Buffer.byteLength(rawPassword, 'utf8') > MAX_BCRYPT_PASSWORD_BYTES) {
    errors.push(`Mật khẩu không được vượt quá ${MAX_BCRYPT_PASSWORD_BYTES} byte UTF-8.`);
  }

  if (errors.length > 0) {
    return { isValid: false, errors };
  }

  return {
    isValid: true,
    errors: [],
    parsed: {
      identifier: String(rawIdentifier).trim(),
      password: String(rawPassword),
    },
  };
}

/**
 * Kiểm tra dữ liệu đầu vào và chính sách mật khẩu cho yêu cầu đổi mật khẩu (POST /api/auth/change-password)
 */
export function validateChangePasswordInput(data: any): ValidationResult<ChangePasswordParsedInput> {
  const errors: string[] = [];

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { isValid: false, errors: ['Dữ liệu yêu cầu đổi mật khẩu không đúng định dạng JSON.'] };
  }

  const currentPassword = data.currentPassword;
  if (!currentPassword || typeof currentPassword !== 'string') {
    errors.push('Vui lòng cung cấp mật khẩu hiện tại.');
  } else if (Buffer.byteLength(currentPassword, 'utf8') > MAX_BCRYPT_PASSWORD_BYTES) {
    errors.push(`Mật khẩu hiện tại không được vượt quá ${MAX_BCRYPT_PASSWORD_BYTES} byte UTF-8.`);
  }

  const newPassword = data.newPassword;
  if (!newPassword || typeof newPassword !== 'string') {
    errors.push('Vui lòng cung cấp mật khẩu mới.');
  } else {
    const strength = validatePasswordStrength(newPassword, 'Mật khẩu mới');
    if (!strength.isValid && strength.error) {
      errors.push(strength.error);
    }
  }

  // Kiểm tra xác nhận mật khẩu nếu client truyền lên
  if (data.confirmPassword !== undefined && data.confirmPassword !== null) {
    if (data.confirmPassword !== newPassword) {
      errors.push('Xác nhận mật khẩu mới không khớp.');
    }
  }

  // Không cho phép mật khẩu mới trùng mật khẩu hiện tại
  if (currentPassword && newPassword && currentPassword === newPassword) {
    errors.push('Mật khẩu mới không được trùng với mật khẩu hiện tại.');
  }

  if (errors.length > 0) {
    return { isValid: false, errors };
  }

  return {
    isValid: true,
    errors: [],
    parsed: {
      currentPassword: String(currentPassword),
      newPassword: String(newPassword),
      confirmPassword: data.confirmPassword ? String(data.confirmPassword) : undefined,
    },
  };
}

/**
 * Kiểm tra dữ liệu đầu vào cho API cư dân tự đăng ký (POST /api/auth/register)
 */
export function validateRegisterInput(data: any): ValidationResult<RegisterParsedInput> {
  const errors: string[] = [];

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { isValid: false, errors: ['Dữ liệu đăng ký không đúng định dạng JSON.'] };
  }

  let username = '';
  if (!data.username || typeof data.username !== 'string' || !data.username.trim()) {
    errors.push('Tên đăng nhập (username) là bắt buộc.');
  } else {
    username = data.username.trim();
    if (username.length < 3 || username.length > 50) {
      errors.push('Tên đăng nhập phải có độ dài từ 3 đến 50 ký tự.');
    } else if (!/^[a-zA-Z0-9_]+$/.test(username)) {
      errors.push('Tên đăng nhập chỉ được chứa chữ cái không dấu, số và dấu gạch dưới (_).');
    } else if (/^\d{9,15}$/.test(username)) {
      errors.push('Tên đăng nhập không được chỉ gồm 9–15 chữ số giống số điện thoại.');
    }
  }

  const password = data.password;
  const pwdStrength = validatePasswordStrength(password, 'Mật khẩu');
  if (!pwdStrength.isValid && pwdStrength.error) {
    errors.push(pwdStrength.error);
  }

  if (data.confirmPassword !== undefined && data.confirmPassword !== null && data.confirmPassword !== password) {
    errors.push('Xác nhận mật khẩu không khớp.');
  }

  let fullName = '';
  if (!data.fullName || typeof data.fullName !== 'string' || !data.fullName.trim()) {
    errors.push('Họ và tên (fullName) là bắt buộc.');
  } else {
    fullName = data.fullName.trim();
    if (fullName.length < 2 || fullName.length > 100) {
      errors.push('Họ và tên phải có độ dài từ 2 đến 100 ký tự.');
    }
  }

  let phone: string | null = null;
  if (data.phone !== undefined && data.phone !== null && data.phone !== '') {
    if (typeof data.phone !== 'string') {
      errors.push('Số điện thoại phải là chuỗi ký tự.');
    } else {
      const normalized = normalizePhone(data.phone);
      if (!/^(0|\+)[0-9]{7,15}$/.test(normalized) && !/^[0-9]{8,15}$/.test(normalized)) {
        errors.push('Số điện thoại không hợp lệ (yêu cầu từ 8 đến 15 chữ số).');
      } else {
        phone = normalized;
      }
    }
  }

  let email: string | null = null;
  if (data.email !== undefined && data.email !== null && data.email !== '') {
    if (typeof data.email !== 'string') {
      errors.push('Email phải là chuỗi ký tự.');
    } else {
      const trimmedEmail = data.email.trim().toLowerCase();
      if (trimmedEmail.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        errors.push('Định dạng email không hợp lệ.');
      } else {
        email = trimmedEmail;
      }
    }
  }

  let roomId: number | undefined;
  if (data.roomId !== undefined && data.roomId !== null && data.roomId !== '') {
    const parsedRoomId = parsePositiveInt(data.roomId);
    if (!parsedRoomId) {
      errors.push('Mã căn hộ (roomId) phải là số nguyên dương hợp lệ.');
    } else {
      roomId = parsedRoomId;
    }
  }

  let roomNumber: string | undefined;
  if (data.roomNumber !== undefined && data.roomNumber !== null && data.roomNumber !== '') {
    if (typeof data.roomNumber !== 'string') {
      errors.push('Số căn hộ (roomNumber) phải là chuỗi ký tự.');
    } else {
      const trimmedRoom = data.roomNumber.trim();
      if (trimmedRoom.length > 50) {
        errors.push('Số căn hộ không được vượt quá 50 ký tự.');
      } else if (trimmedRoom.length > 0) {
        roomNumber = trimmedRoom;
      }
    }
  }

  if (errors.length > 0) {
    return { isValid: false, errors };
  }

  return {
    isValid: true,
    errors: [],
    parsed: {
      username,
      password: String(password),
      fullName,
      phone,
      email,
      roomId,
      roomNumber,
    },
  };
}

/**
 * Kiểm tra dữ liệu cập nhật thông tin liên hệ cá nhân (PUT /api/auth/me)
 */
export function validateUpdateOwnProfileInput(data: any): ValidationResult<UpdateOwnProfileInput> {
  const errors: string[] = [];

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { isValid: false, errors: ['Dữ liệu cập nhật hồ sơ không đúng định dạng JSON.'] };
  }

  const hasPhone = Object.prototype.hasOwnProperty.call(data, 'phone');
  const hasEmail = Object.prototype.hasOwnProperty.call(data, 'email');
  if (!hasPhone && !hasEmail) {
    return { isValid: false, errors: ['Vui lòng cung cấp ít nhất số điện thoại hoặc email để cập nhật.'] };
  }

  const parsed: UpdateOwnProfileInput = {};

  if (hasPhone) {
    if (data.phone === null || data.phone === '') {
      parsed.phone = null;
    } else if (typeof data.phone !== 'string') {
      errors.push('Số điện thoại phải là chuỗi ký tự.');
    } else {
      const normalized = normalizePhone(data.phone);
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
    if (data.email === null || data.email === '') {
      parsed.email = null;
    } else if (typeof data.email !== 'string') {
      errors.push('Email phải là chuỗi ký tự.');
    } else {
      const trimmedEmail = data.email.trim().toLowerCase();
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
