import { Router } from 'express';
import { Role } from '@prisma/client';
import { extractUser, requireRoles } from '../../common/middleware/auth';
import { sensitiveActionRateLimiter } from '../../common/middleware/rate-limit';
import { approveResidentHandler } from './resident-actions.handlers';
import {
  getAdminUsersSummaryHandler,
  listAdminUsersHandler,
} from './handlers/admin-users-read.handlers';
import {
  createStaffUserHandler,
  updateAdminUserHandler,
  resetAdminUserPasswordHandler,
  updateAdminUserStatusHandler,
} from './handlers/admin-users-write.handlers';

// =========================================================================
// ROUTER 1: ADMIN USERS ROUTER (/api/admin/users)
// Quản lý nhân sự nội bộ (Admin, BQL, Thợ kỹ thuật)
// =========================================================================
export const adminUsersRouter = Router();

adminUsersRouter.use(extractUser);

// 1. Thống kê tổng quan tài khoản (IT Admin)
adminUsersRouter.get('/summary', requireRoles(Role.ADMIN), getAdminUsersSummaryHandler);

// 2. Danh sách tài khoản nội bộ (Admin xem nhân sự; BQL xem danh sách Thợ kỹ thuật)
adminUsersRouter.get('/', requireRoles(Role.ADMIN, Role.BQL), listAdminUsersHandler);

// 3. Admin tạo tài khoản nhân viên BQL hoặc Thợ kỹ thuật mới
adminUsersRouter.post('/', requireRoles(Role.ADMIN), sensitiveActionRateLimiter, createStaffUserHandler);

// 4. Compatibility Alias cho thao tác duyệt tài khoản cư dân
adminUsersRouter.put('/:id/approve', requireRoles(Role.ADMIN, Role.BQL), approveResidentHandler);

// 5. Admin cập nhật thông tin cơ bản (họ tên, SĐT, email) của tài khoản
adminUsersRouter.put('/:id', requireRoles(Role.ADMIN), updateAdminUserHandler);

// 6. Admin đặt lại mật khẩu tạm và thu hồi phiên đăng nhập cũ
adminUsersRouter.post('/:id/reset-password', requireRoles(Role.ADMIN), sensitiveActionRateLimiter, resetAdminUserPasswordHandler);

// 7. Admin vô hiệu hóa hoặc kích hoạt lại tài khoản
adminUsersRouter.patch('/:id/status', requireRoles(Role.ADMIN), sensitiveActionRateLimiter, updateAdminUserStatusHandler);
