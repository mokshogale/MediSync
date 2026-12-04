import type { Request, Response } from 'express';
import { notificationService } from '../services/notificationService.ts';

export const notificationController = {
  list(req: Request, res: Response): void {
    const auth = req.auth!;
    const items = notificationService.listMine(auth.tenantId, auth.userId);
    res.json({ items });
  },

  markRead(req: Request, res: Response): void {
    const auth = req.auth!;
    const notificationId = String(req.params.id || '').trim();
    notificationService.markRead(auth.tenantId, auth.userId, notificationId);
    res.json({ ok: true });
  },
};
