import { Router } from 'express';
import { config } from '../config/env.ts';
import { appointmentController } from '../controllers/appointmentController.ts';
import { authenticate, requireRoles } from '../middlewares/auth.ts';
import { asyncHandler } from '../middlewares/errorHandler.ts';
import { rateLimit } from '../middlewares/rateLimiter.ts';

export const appointmentRouter = Router();

appointmentRouter.get('/', authenticate, asyncHandler(appointmentController.listAppointments));
appointmentRouter.post(
  '/',
  authenticate,
  requireRoles('PATIENT', 'RECEPTIONIST', 'ADMIN', 'DOCTOR'),
  rateLimit('booking', config.rateLimitMaxBooking, 60_000),
  asyncHandler(appointmentController.createAppointment)
);
appointmentRouter.patch(
  '/:id/reschedule',
  authenticate,
  requireRoles('PATIENT', 'RECEPTIONIST', 'ADMIN'),
  rateLimit('reschedule', config.rateLimitMaxBooking, 60_000),
  asyncHandler(appointmentController.rescheduleAppointment)
);
appointmentRouter.patch(
  '/:id/cancel',
  authenticate,
  requireRoles('PATIENT', 'RECEPTIONIST', 'ADMIN', 'DOCTOR'),
  asyncHandler(appointmentController.cancelAppointment)
);
appointmentRouter.patch(
  '/:id/no-show',
  authenticate,
  requireRoles('RECEPTIONIST', 'ADMIN', 'DOCTOR'),
  asyncHandler(appointmentController.markNoShow)
);
