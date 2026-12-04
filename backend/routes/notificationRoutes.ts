import { Router } from 'express';
import { notificationController } from '../controllers/notificationController.ts';
import { authenticate } from '../middlewares/auth.ts';
import { asyncHandler } from '../middlewares/errorHandler.ts';

export const notificationRouter = Router();

notificationRouter.get('/', authenticate, asyncHandler(notificationController.list));
notificationRouter.patch('/:id/read', authenticate, asyncHandler(notificationController.markRead));
