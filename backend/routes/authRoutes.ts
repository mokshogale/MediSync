import { Router } from 'express';
import { config } from '../config/env.ts';
import { authController } from '../controllers/authController.ts';
import { authenticate } from '../middlewares/auth.ts';
import { asyncHandler } from '../middlewares/errorHandler.ts';
import { rateLimit } from '../middlewares/rateLimiter.ts';

export const authRouter = Router();

authRouter.post('/login', rateLimit('login', config.rateLimitMaxAuth, 60_000), asyncHandler(authController.login));
authRouter.post('/demo-session', rateLimit('demo', 30, 60_000), asyncHandler(authController.demoSession));
authRouter.post('/register', rateLimit('register', 10, 60_000), asyncHandler(authController.register));
authRouter.post('/forgot-password', rateLimit('reset', 10, 60_000), asyncHandler(authController.forgotPassword));
authRouter.post('/reset-password', rateLimit('reset_confirm', 10, 60_000), asyncHandler(authController.resetPassword));
authRouter.post('/logout', authenticate, asyncHandler(authController.logout));
authRouter.get('/me', authenticate, asyncHandler(authController.me));
