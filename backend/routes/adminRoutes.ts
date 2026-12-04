import { Router } from 'express';
import { adminController } from '../controllers/adminController.ts';
import { authenticate, requireRoles } from '../middlewares/auth.ts';
import { asyncHandler } from '../middlewares/errorHandler.ts';

export const adminRouter = Router();

adminRouter.get('/dashboard', authenticate, requireRoles('ADMIN'), asyncHandler(adminController.dashboard));
adminRouter.get('/staff', authenticate, requireRoles('ADMIN'), asyncHandler(adminController.listStaff));
adminRouter.post('/staff', authenticate, requireRoles('ADMIN'), asyncHandler(adminController.inviteStaff));
adminRouter.patch('/staff/:id', authenticate, requireRoles('ADMIN'), asyncHandler(adminController.updateStaff));
adminRouter.get('/departments', authenticate, requireRoles('ADMIN', 'RECEPTIONIST', 'PATIENT'), asyncHandler(adminController.listDepartments));
adminRouter.post('/departments', authenticate, requireRoles('ADMIN'), asyncHandler(adminController.createDepartment));
adminRouter.patch('/departments/:id', authenticate, requireRoles('ADMIN'), asyncHandler(adminController.updateDepartment));
adminRouter.get('/reports', authenticate, requireRoles('ADMIN'), asyncHandler(adminController.reports));
adminRouter.get('/audit-logs', authenticate, requireRoles('ADMIN'), asyncHandler(adminController.auditLogs));
