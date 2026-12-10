import { Router } from 'express';
import { extractUser, requireAuth } from '../../common/middleware/auth';
import {
  listTicketsHandler,
  getTicketDetailHandler,
  updateTicketStatusHandler,
  addTicketMaterialsHandler,
} from './tickets.handlers';

// Router chuyên biệt cho /api/technician/tickets (chỉ lộ diện đúng các endpoint thợ cần, giảm over-exposure)
export const technicianTicketsRouter = Router();
technicianTicketsRouter.use(extractUser);
technicianTicketsRouter.use(requireAuth);
technicianTicketsRouter.get('/', listTicketsHandler);
technicianTicketsRouter.get('/:id', getTicketDetailHandler);
technicianTicketsRouter.put('/:id/status', updateTicketStatusHandler);
technicianTicketsRouter.post('/:id/materials', addTicketMaterialsHandler);

