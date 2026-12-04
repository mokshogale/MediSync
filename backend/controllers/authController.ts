import type { Request, Response } from 'express';
import { authService } from '../services/authService.ts';
import {
  validateDemoSessionInput,
  validateForgotPasswordInput,
  validateLoginInput,
  validateRegisterInput,
  validateResetPasswordInput,
} from '../validators/authValidator.ts';

export const authController = {
  login(req: Request, res: Response): void {
    const input = validateLoginInput(req.body);
    const result = authService.login(input, req.correlationId);
    res.json(result);
  },

  demoSession(req: Request, res: Response): void {
    const input = validateDemoSessionInput(req.body);
    const result = authService.demoSession(input, req.correlationId);
    res.json(result);
  },

  register(req: Request, res: Response): void {
    const input = validateRegisterInput(req.body);
    const result = authService.registerPatient(input, req.correlationId);
    res.status(201).json(result);
  },

  forgotPassword(req: Request, res: Response): void {
    const input = validateForgotPasswordInput(req.body);
    const result = authService.forgotPassword(input, req.correlationId);
    res.json(result);
  },

  resetPassword(req: Request, res: Response): void {
    const input = validateResetPasswordInput(req.body);
    const result = authService.resetPassword(input, req.correlationId);
    res.json(result);
  },

  logout(req: Request, res: Response): void {
    authService.logout(req.auth!, req.correlationId);
    res.json({ ok: true });
  },

  me(req: Request, res: Response): void {
    const result = authService.me(req.auth!);
    res.json(result);
  },
};
