import crypto from 'node:crypto';
import { db } from '../db.ts';
import { nowIso } from '../utils/dates.ts';

export interface NotificationRow {
  id: string;
  event_type: string;
  title: string;
  message: string;
  is_read: number;
  created_at: string;
}

export const notificationRepository = {
  listForUser(tenantId: string, userId: string, limit = 25): NotificationRow[] {
    return db
      .prepare(
        `SELECT id, event_type, title, message, is_read, created_at
         FROM notifications
         WHERE tenant_id = ? AND user_id = ?
         ORDER BY created_at DESC
         LIMIT ?`
      )
      .all(tenantId, userId, limit) as unknown as NotificationRow[];
  },

  countUnreadForUser(tenantId: string, userId: string): number {
    const row = db
      .prepare(`SELECT COUNT(*) as cnt FROM notifications WHERE tenant_id = ? AND user_id = ? AND is_read = 0`)
      .get(tenantId, userId) as { cnt: number };
    return row.cnt;
  },

  markAsRead(tenantId: string, userId: string, notificationId: string): number {
    const res = db
      .prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND tenant_id = ? AND user_id = ?`)
      .run(notificationId, tenantId, userId);
    return Number(res.changes);
  },

  create(
    tenantId: string,
    userId: string,
    eventType: string,
    title: string,
    message: string
  ): void {
    db.prepare(
      `INSERT INTO notifications (id, tenant_id, user_id, event_type, title, message, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(`not_${crypto.randomUUID()}`, tenantId, userId, eventType, title, message, nowIso());
  },
};
