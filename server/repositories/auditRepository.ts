import crypto from 'node:crypto';
import { db } from '../db.ts';

export function nextCounter(tenantId: string, key: string): number {
  db.prepare(
    `INSERT INTO counters (tenant_id, counter_key, value) VALUES (?, ?, 1)
     ON CONFLICT(tenant_id, counter_key) DO UPDATE SET value = value + 1`
  ).run(tenantId, key);
  const row = db
    .prepare(`SELECT value FROM counters WHERE tenant_id = ? AND counter_key = ?`)
    .get(tenantId, key) as { value: number };
  return row.value;
}

export function withTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore if already rolled back
    }
    throw err;
  }
}

export interface AuditEventInput {
  tenantId: string;
  correlationId?: string;
  category: string;
  actorUserId?: string | null;
  actorName: string;
  actorRole?: string | null;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  reason?: string;
  outcome: 'SUCCESS' | 'DENIED' | 'CONFLICT';
  createdAt?: string;
}

export function logAudit(params: AuditEventInput): void {
  const id = `aud_${crypto.randomUUID()}`;
  const createdAt = params.createdAt || new Date().toISOString();
  db.prepare(
    `INSERT INTO audit_events
     (id, tenant_id, correlation_id, category, actor_user_id, actor_name, actor_role, action, target_type, target_id, summary, reason, outcome, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.tenantId,
    params.correlationId || '',
    params.category,
    params.actorUserId || null,
    params.actorName,
    params.actorRole || null,
    params.action,
    params.targetType,
    params.targetId,
    params.summary,
    params.reason || '',
    params.outcome,
    createdAt
  );
}
