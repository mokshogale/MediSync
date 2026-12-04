import { Router } from 'express';
import { billingController } from '../controllers/billingController.ts';
import { authenticate, requireRoles } from '../middlewares/auth.ts';
import { asyncHandler } from '../middlewares/errorHandler.ts';

export const billingRouter = Router();

billingRouter.get('/', authenticate, requireRoles('RECEPTIONIST', 'ADMIN', 'PATIENT'), asyncHandler(billingController.listBills));
billingRouter.post('/', authenticate, requireRoles('RECEPTIONIST', 'ADMIN'), asyncHandler(billingController.createBill));
billingRouter.post('/:id/payments', authenticate, requireRoles('RECEPTIONIST', 'ADMIN'), asyncHandler(billingController.recordPayment));
billingRouter.post('/:id/void', authenticate, requireRoles('RECEPTIONIST', 'ADMIN'), asyncHandler(billingController.voidBill));
billingRouter.get('/:id/receipt.pdf', authenticate, requireRoles('RECEPTIONIST', 'ADMIN', 'PATIENT'), asyncHandler(billingController.downloadReceiptPdf));
