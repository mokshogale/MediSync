import { Router } from 'express';
import { queueController } from '../controllers/queueController.ts';
import { authenticate, requireRoles } from '../middlewares/auth.ts';
import { asyncHandler } from '../middlewares/errorHandler.ts';

export const queueRouter = Router();

queueRouter.get('/', authenticate, asyncHandler(queueController.getQueue));
queueRouter.post('/check-in', authenticate, requireRoles('RECEPTIONIST', 'ADMIN'), asyncHandler(queueController.checkIn));
queueRouter.patch('/:id/status', authenticate, requireRoles('DOCTOR', 'RECEPTIONIST', 'ADMIN'), asyncHandler(queueController.updateStatus));
queueRouter.patch('/:id/priority', authenticate, requireRoles('RECEPTIONIST', 'DOCTOR', 'ADMIN'), asyncHandler(queueController.updatePriority));
