// =========================================================================
// PHÂN HỆ XÁC THỰC & QUẢN LÝ PHIÊN ĐĂNG NHẬP (AUTHENTICATION MODULE)
// Chức năng: Router khai báo endpoints Auth; nghiệp vụ tách về handlers/
// =========================================================================

import { Router } from 'express';
import { extractUser, requireAuth } from '../../common/middleware/auth';
import {
  changePasswordRateLimiter,
  getActiveLockoutStoreSize,
  getFailureCounterStoreSize,
  loginIpRateLimiter,
  registerIpRateLimiter,
  resetAllRateLimiters,
} from '../../common/middleware/rate-limit';
import {
  loginHandler,
  registerResidentHandler,
  logoutHandler,
  demoSessionsHandler,
} from './handlers/auth-session.handlers';
import {
  changePasswordHandler,
  getMeHandler,
  updateMeHandler,
} from './handlers/auth-profile.handlers';

export function resetLoginAttempts(): void {
  resetAllRateLimiters();
}

export function getLoginAttemptStoreSize(): number {
  return getFailureCounterStoreSize() + getActiveLockoutStoreSize();
}

const router = Router();

// Trích xuất thông tin người dùng từ JWT Token nếu có gửi kèm Header Authorization
router.use(extractUser);

router.post('/login', loginIpRateLimiter, loginHandler);
router.post('/demo-sessions', loginIpRateLimiter, demoSessionsHandler);
router.post('/register', registerIpRateLimiter, registerResidentHandler);
router.post('/logout', requireAuth, logoutHandler);
router.post('/change-password', requireAuth, changePasswordRateLimiter, changePasswordHandler);
router.get('/me', requireAuth, getMeHandler);
router.put('/me', requireAuth, updateMeHandler);

export default router;
