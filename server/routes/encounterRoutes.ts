import { Router } from 'express';
import { encounterController } from '../controllers/encounterController.ts';
import { authenticate, requireRoles } from '../middlewares/auth.ts';
import { asyncHandler } from '../middlewares/errorHandler.ts';

export const encounterRouter = Router();

encounterRouter.get('/workspace', authenticate, requireRoles('DOCTOR'), asyncHandler(encounterController.getWorkspace));
encounterRouter.post('/save', authenticate, requireRoles('DOCTOR'), asyncHandler(encounterController.saveEncounter));
