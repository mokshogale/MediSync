import type { Request, Response } from 'express';
import { encounterService } from '../services/encounterService.ts';
import { validateSaveEncounterInput } from '../validators/encounterValidator.ts';

export const encounterController = {
  getWorkspace(req: Request, res: Response): void {
    const appointmentId = typeof req.query.appointmentId === 'string' ? req.query.appointmentId : undefined;
    const patientId = typeof req.query.patientId === 'string' ? req.query.patientId : undefined;
    const result = encounterService.getWorkspace(req.auth!, { appointmentId, patientId }, req.correlationId);
    res.json(result);
  },

  saveEncounter(req: Request, res: Response): void {
    const input = validateSaveEncounterInput(req.body);
    const result = encounterService.saveEncounter(req.auth!, input, req.correlationId);
    res.json(result);
  },

  async downloadPrescriptionPdf(req: Request, res: Response): Promise<void> {
    const { rxNumber, buffer } = await encounterService.renderPrescriptionPdf(
      req.auth!,
      String(req.params.id),
      req.correlationId
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${rxNumber}.pdf"`);
    res.send(buffer);
  },

  getPatientPortal(req: Request, res: Response): void {
    const result = encounterService.getPatientPortal(req.auth!);
    res.json(result);
  },
};
