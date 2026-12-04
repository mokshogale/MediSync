import type { Request, Response } from 'express';
import { appointmentService } from '../services/appointmentService.ts';
import {
  validateCancelInput,
  validateCreateAppointmentInput,
  validateDoctorAvailabilityInput,
  validateRescheduleInput,
} from '../validators/appointmentValidator.ts';

export const appointmentController = {
  listDoctors(req: Request, res: Response): void {
    const result = appointmentService.listDoctors(
      req.auth!.tenantId,
      req.query as Record<string, unknown>
    );
    res.json(result);
  },

  listAppointments(req: Request, res: Response): void {
    const result = appointmentService.listAppointments(
      req.auth!,
      req.query as Record<string, unknown>
    );
    res.json(result);
  },

  createAppointment(req: Request, res: Response): void {
    const auth = req.auth!;
    const input = validateCreateAppointmentInput(req.body, auth.role, auth.patientId);
    const result = appointmentService.bookAppointment(auth, input, req.correlationId);
    if (result.deduplicated) {
      res.json(result);
      return;
    }
    res.status(201).json({ appointment: result.appointment });
  },

  rescheduleAppointment(req: Request, res: Response): void {
    const input = validateRescheduleInput(req.body);
    const result = appointmentService.rescheduleAppointment(
      req.auth!,
      String(req.params.id),
      input,
      req.correlationId
    );
    res.json(result);
  },

  cancelAppointment(req: Request, res: Response): void {
    const { reason } = validateCancelInput(req.body);
    const result = appointmentService.cancelAppointment(
      req.auth!,
      String(req.params.id),
      reason,
      req.correlationId
    );
    res.json(result);
  },

  markNoShow(req: Request, res: Response): void {
    const { reason } = validateCancelInput(req.body);
    const result = appointmentService.markNoShow(
      req.auth!,
      String(req.params.id),
      reason,
      req.correlationId
    );
    res.json(result);
  },

  updateDoctorAvailability(req: Request, res: Response): void {
    const input = validateDoctorAvailabilityInput(req.body);
    const result = appointmentService.updateDoctorAvailability(
      req.auth!,
      String(req.params.id),
      input,
      req.correlationId
    );
    res.json(result);
  },
};
