import type { Request, Response } from 'express';
import { patientService } from '../services/patientService.ts';
import {
  validateCreatePatientInput,
  validateUpdateOwnPatientProfileInput,
} from '../validators/patientValidator.ts';

export const patientController = {
  list(req: Request, res: Response): void {
    const result = patientService.searchPatients(
      req.auth!.tenantId,
      req.query as Record<string, unknown>
    );
    res.json(result);
  },

  create(req: Request, res: Response): void {
    const input = validateCreatePatientInput(req.body);
    const result = patientService.registerPatient(req.auth!, input, req.correlationId);
    res.status(201).json(result);
  },

  getOwnProfile(req: Request, res: Response): void {
    const result = patientService.getOwnProfile(req.auth!);
    res.json(result);
  },

  updateOwnProfile(req: Request, res: Response): void {
    const updates = validateUpdateOwnPatientProfileInput(req.body);
    const result = patientService.updateOwnProfile(req.auth!, updates, req.correlationId);
    res.json(result);
  },
};
