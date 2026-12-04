import { Router } from 'express';
import { patientController } from '../controllers/patientController.ts';
import { authenticate, requireRoles } from '../middlewares/auth.ts';
import { asyncHandler } from '../middlewares/errorHandler.ts';

export const patientRouter = Router();

patientRouter.get('/', authenticate, requireRoles('RECEPTIONIST', 'ADMIN', 'DOCTOR'), asyncHandler(patientController.list));
patientRouter.post('/', authenticate, requireRoles('RECEPTIONIST', 'ADMIN'), asyncHandler(patientController.create));
