import type { Request, Response } from 'express';
import { queueService } from '../services/queueService.ts';
import {
  validateCheckInInput,
  validateQueuePriorityInput,
  validateQueueStatusInput,
} from '../validators/queueValidator.ts';

export const queueController = {
  getQueue(req: Request, res: Response): void {
    const doctorId = typeof req.query.doctorId === 'string' ? req.query.doctorId : undefined;
    const result = queueService.getQueue(req.auth!, doctorId);
    res.json(result);
  },

  checkIn(req: Request, res: Response): void {
    const input = validateCheckInInput(req.body);
    const result = queueService.checkIn(req.auth!, input, req.correlationId);
    if (result.idempotent) {
      res.json(result);
      return;
    }
    res.status(201).json({ queueEntry: result.queueEntry });
  },

  updateStatus(req: Request, res: Response): void {
    const { status } = validateQueueStatusInput(req.body);
    queueService.updateStatus(req.auth!, String(req.params.id), status, req.correlationId);
    res.json({ ok: true });
  },

  updatePriority(req: Request, res: Response): void {
    const input = validateQueuePriorityInput(req.body);
    queueService.updatePriority(req.auth!, String(req.params.id), input, req.correlationId);
    res.json({ ok: true });
  },
};
