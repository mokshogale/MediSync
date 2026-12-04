import type { Request, Response } from 'express';
import { billingService } from '../services/billingService.ts';
import {
  validateCreateBillInput,
  validateRecordPaymentInput,
  validateVoidBillInput,
} from '../validators/billingValidator.ts';

export const billingController = {
  listBills(req: Request, res: Response): void {
    const result = billingService.listBills(req.auth!, req.query as Record<string, unknown>);
    res.json(result);
  },

  createBill(req: Request, res: Response): void {
    const input = validateCreateBillInput(req.body);
    const result = billingService.createBill(req.auth!, input, req.correlationId);
    res.status(201).json(result);
  },

  recordPayment(req: Request, res: Response): void {
    const input = validateRecordPaymentInput(req.body);
    const result = billingService.recordPayment(
      req.auth!,
      String(req.params.id),
      input,
      req.correlationId
    );
    if (result.deduplicated) {
      res.json(result);
      return;
    }
    res.status(201).json({ payment: result.payment });
  },

  async downloadReceiptPdf(req: Request, res: Response): Promise<void> {
    const { filename, buffer } = await billingService.renderReceiptPdf(
      req.auth!,
      String(req.params.id),
      req.correlationId
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  },

  voidBill(req: Request, res: Response): void {
    const { reason } = validateVoidBillInput(req.body);
    const result = billingService.voidBill(
      req.auth!,
      String(req.params.id),
      reason,
      req.correlationId
    );
    res.json(result);
  },
};
