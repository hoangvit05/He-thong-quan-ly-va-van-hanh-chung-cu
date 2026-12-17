// =========================================================================
// PHÂN HỆ QUẢN LÝ HÓA ĐƠN & THANH TOÁN VIETQR (INVOICES & VIETQR MODULE)
// Phụ trách: Hiếu
// Chức năng: Router khai báo endpoints hóa đơn & VietQR; nghiệp vụ tách về handlers/
// An toàn bảo mật: RBAC, Room Isolation, Anti-IDOR, Decimal Precision, Anti-Duplicate
// =========================================================================
import { Router } from 'express';
import { Role } from '@prisma/client';
import { extractUser, requireAuth, requireRoles } from '../../common/middleware/auth';
import {
  listInvoicesHandler,
  getMyInvoiceHandler,
  getInvoiceVietQrHandler,
} from './handlers/invoices-read.handlers';
import {
  createInvoiceHandler,
  updateInvoicePaymentHandler,
} from './handlers/invoices-write.handlers';

const router = Router();

// BẮT BUỘC: Toàn bộ API của phân hệ Hóa đơn & VietQR đều yêu cầu xác thực người dùng
router.use(extractUser);
router.use(requireAuth);

router.get('/', listInvoicesHandler);
router.post('/', requireRoles(Role.BQL), createInvoiceHandler);
router.get('/my-invoice', getMyInvoiceHandler);
router.get('/:id/vietqr', getInvoiceVietQrHandler);
router.put('/:id/status', requireRoles(Role.BQL), updateInvoicePaymentHandler);

export default router;
