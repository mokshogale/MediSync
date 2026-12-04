import { Router } from 'express';
import { appointmentController } from '../controllers/appointmentController.ts';
import { authenticate, requireRoles } from '../middlewares/auth.ts';
import { asyncHandler } from '../middlewares/errorHandler.ts';

export const doctorRouter = Router();

doctorRouter.get('/', authenticate, asyncHandler(appointmentController.listDoctors));
doctorRouter.patch(
  '/:id/availability',
  authenticate,
  requireRoles('DOCTOR', 'ADMIN'),
  asyncHandler(appointmentController.updateDoctorAvailability)
);
