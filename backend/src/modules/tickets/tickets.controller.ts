// Phụ trách: Hiếu
// Chức năng: Router sự cố kỹ thuật (/api/tickets); re-export technicianTicketsRouter & resetTicketDebounce
import { Router } from 'express';
import { Role } from '@prisma/client';
import { extractUser, requireAuth, requireRoles } from '../../common/middleware/auth';
import { ticketCreateRateLimiter } from '../../common/middleware/rate-limit';
import {
  listTicketsHandler,
  getTicketDetailHandler,
  updateTicketStatusHandler,
  addTicketMaterialsHandler,
} from './tickets.handlers';
import { getMyTicketsHandler } from './handlers/tickets-read.handlers';
import { createTicketHandler, resetTicketDebounce } from './handlers/tickets-create.handler';
import { assignTicketHandler, rateTicketHandler } from './handlers/tickets-workflow.handlers';

export { technicianTicketsRouter } from './technician-tickets.routes';
export { resetTicketDebounce };

const router = Router();

// BẮT BUỘC: Toàn bộ các API phân hệ sự cố kỹ thuật đều phải qua xác thực danh tính
router.use(extractUser);
router.use(requireAuth);

router.get('/my-tickets', getMyTicketsHandler);
router.get('/', listTicketsHandler);
router.get('/:id', getTicketDetailHandler);
router.post('/', ticketCreateRateLimiter, createTicketHandler);
router.put('/:id/assign', requireRoles(Role.ADMIN, Role.BQL), assignTicketHandler);
router.put('/:id/status', updateTicketStatusHandler);
router.post('/:id/materials', addTicketMaterialsHandler);
router.post('/:id/rate', rateTicketHandler);

export default router;
