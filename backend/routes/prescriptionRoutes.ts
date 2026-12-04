import { Router } from 'express';
import { encounterController } from '../controllers/encounterController.ts';
import { authenticate } from '../middlewares/auth.ts';
import { asyncHandler } from '../middlewares/errorHandler.ts';

export const prescriptionRouter = Router();

prescriptionRouter.get('/:id/pdf', authenticate, asyncHandler(encounterController.downloadPrescriptionPdf));
