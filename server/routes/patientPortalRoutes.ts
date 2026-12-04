import { Router } from 'express';
import { encounterController } from '../controllers/encounterController.ts';
import { patientController } from '../controllers/patientController.ts';
import { authenticate, requireRoles } from '../middlewares/auth.ts';
import { asyncHandler } from '../middlewares/errorHandler.ts';

export const patientPortalRouter = Router();

patientPortalRouter.get('/portal', authenticate, requireRoles('PATIENT'), asyncHandler(encounterController.getPatientPortal));
patientPortalRouter.get('/profile', authenticate, requireRoles('PATIENT'), asyncHandler(patientController.getOwnProfile));
patientPortalRouter.patch('/profile', authenticate, requireRoles('PATIENT'), asyncHandler(patientController.updateOwnProfile));
