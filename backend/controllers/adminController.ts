import type { Request, Response } from 'express';
import { adminService } from '../services/adminService.ts';
import {
  validateCreateDepartmentInput,
  validateDashboardRange,
  validateInviteStaffInput,
  validateUpdateDepartmentInput,
  validateUpdateStaffInput,
} from '../validators/adminValidator.ts';

export const adminController = {
  dashboard(req: Request, res: Response): void {
    const range = validateDashboardRange(req.query as Record<string, unknown>);
    const result = adminService.getDashboard(req.auth!.tenantId, range);
    res.json(result);
  },

  listStaff(req: Request, res: Response): void {
    const result = adminService.listStaff(req.auth!.tenantId, req.query as Record<string, unknown>);
    res.json(result);
  },

  inviteStaff(req: Request, res: Response): void {
    const input = validateInviteStaffInput(req.body);
    const result = adminService.inviteStaff(req.auth!, input, req.correlationId);
    res.status(201).json(result);
  },

  updateStaff(req: Request, res: Response): void {
    const input = validateUpdateStaffInput(req.body);
    adminService.updateStaff(req.auth!, String(req.params.id), input, req.correlationId);
    res.json({ ok: true });
  },

  listDepartments(req: Request, res: Response): void {
    const result = adminService.listDepartments(req.auth!.tenantId);
    res.json(result);
  },

  createDepartment(req: Request, res: Response): void {
    const input = validateCreateDepartmentInput(req.body);
    const result = adminService.createDepartment(req.auth!, input, req.correlationId);
    res.status(201).json(result);
  },

  updateDepartment(req: Request, res: Response): void {
    const input = validateUpdateDepartmentInput(req.body);
    adminService.updateDepartment(req.auth!, String(req.params.id), input, req.correlationId);
    res.json({ ok: true });
  },

  reports(req: Request, res: Response): void {
    const result = adminService.getReports(req.auth!.tenantId);
    res.json(result);
  },

  auditLogs(req: Request, res: Response): void {
    const result = adminService.getAuditLogs(
      req.auth!,
      req.query as Record<string, unknown>,
      req.correlationId
    );
    res.json(result);
  },
};
