import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';

export type UserRole = 'ADMIN' | 'DOCTOR' | 'RECEPTIONIST' | 'PATIENT';

export interface AuthContext {
  userId: string;
  tenantId: string;
  role: UserRole;
  fullName: string;
  email: string;
  patientId: string | null;
  doctorId: string | null;
  tokenHash: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
      correlationId?: string;
    }
  }
}

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function hashToken(rawToken: string): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(rawToken).digest('hex');
}

export function issueSession(user: {
  id: string;
  tenant_id: string;
  role: UserRole;
}): { token: string; expiresAt: string } {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const now = Date.now();
  const expiresAt = new Date(now + SESSION_TTL_MS).toISOString();

  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, tenant_id, role, expires_at, revoked, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?)`
  ).run(tokenHash, user.id, user.tenant_id, user.role, expiresAt, new Date(now).toISOString());

  return { token: rawToken, expiresAt };
}

export function revokeSession(tokenHash: string): void {
  db.prepare(`UPDATE sessions SET revoked = 1 WHERE token_hash = ?`).run(tokenHash);
}

export function revokeAllUserSessions(userId: string, tenantId: string): void {
  db.prepare(`UPDATE sessions SET revoked = 1 WHERE user_id = ? AND tenant_id = ?`).run(
    userId,
    tenantId
  );
}

export function correlationMiddleware(req: Request, res: Response, next: NextFunction): void {
  const corr = crypto.randomUUID();
  req.correlationId = corr;
  res.setHeader('X-Correlation-Id', corr);
  next();
}

export function authenticate(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required', code: 'UNAUTHORIZED' });
    return;
  }

  const rawToken = header.slice(7).trim();
  if (!rawToken) {
    res.status(401).json({ error: 'Authentication required', code: 'UNAUTHORIZED' });
    return;
  }

  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT s.token_hash, s.user_id, s.tenant_id, s.role, s.expires_at, s.revoked,
              u.full_name, u.email, u.status, u.patient_id, u.doctor_id
       FROM sessions s
       JOIN users u ON u.id = s.user_id AND u.tenant_id = s.tenant_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | {
        token_hash: string;
        user_id: string;
        tenant_id: string;
        role: UserRole;
        expires_at: string;
        revoked: number;
        full_name: string;
        email: string;
        status: string;
        patient_id: string | null;
        doctor_id: string | null;
      }
    | undefined;

  if (!row || row.revoked === 1 || row.status !== 'ACTIVE') {
    res.status(401).json({ error: 'Session expired or revoked. Please sign in again.', code: 'SESSION_INVALID' });
    return;
  }

  if (Date.parse(row.expires_at) <= Date.now()) {
    revokeSession(tokenHash);
    res.status(401).json({ error: 'Session expired. Please sign in again.', code: 'SESSION_EXPIRED' });
    return;
  }

  req.auth = {
    userId: row.user_id,
    tenantId: row.tenant_id,
    role: row.role,
    fullName: row.full_name,
    email: row.email,
    patientId: row.patient_id,
    doctorId: row.doctor_id,
    tokenHash: row.token_hash,
  };
  next();
}

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required', code: 'UNAUTHORIZED' });
      return;
    }
    if (!allowedRoles.includes(req.auth.role)) {
      logAudit({
        tenantId: req.auth.tenantId,
        correlationId: req.correlationId || '',
        category: 'Access control',
        actorUserId: req.auth.userId,
        actorName: `${req.auth.fullName} (${formatRoleLabel(req.auth.role)})`,
        actorRole: req.auth.role,
        action: 'permission.denied',
        targetType: 'route',
        targetId: req.path,
        summary: `Role ${req.auth.role} attempted restricted action`,
        reason: 'Insufficient role permissions',
        outcome: 'DENIED',
      });
      res.status(403).json({ error: 'You do not have permission to perform this action.', code: 'FORBIDDEN' });
      return;
    }
    next();
  };
}

export function formatRoleLabel(role: UserRole): string {
  switch (role) {
    case 'ADMIN':
      return 'Admin';
    case 'DOCTOR':
      return 'Doctor';
    case 'RECEPTIONIST':
      return 'Receptionist';
    case 'PATIENT':
      return 'Patient';
  }
}

export function logAudit(params: {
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
}): void {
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

// Simple sliding-window in-memory rate limiter for auth & reset endpoints (FR-AUTH-08)
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(keyPrefix: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    bucket.count += 1;
    if (bucket.count > maxRequests) {
      res.status(429).json({
        error: 'Too many attempts. Please wait a moment and try again.',
        code: 'RATE_LIMITED',
      });
      return;
    }
    next();
  };
}
