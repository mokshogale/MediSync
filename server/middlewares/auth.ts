import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from '../config/env.ts';
import { formatRoleLabel, type UserRole } from '../constants/index.ts';
import { db } from '../db.ts';
import { logAudit } from '../repositories/auditRepository.ts';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.ts';

export type { UserRole };
export { formatRoleLabel, logAudit };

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
  return crypto.createHmac('sha256', config.sessionSecret).update(rawToken).digest('hex');
}

export function issueSession(user: {
  id: string;
  tenant_id: string;
  role: UserRole;
}): { token: string; expiresAt: string } {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const now = Date.now();
  const expiresAt = new Date(now + config.sessionTtlMs).toISOString();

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

export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    next(new UnauthorizedError('Authentication required', 'UNAUTHORIZED'));
    return;
  }

  const rawToken = header.slice(7).trim();
  if (!rawToken) {
    next(new UnauthorizedError('Authentication required', 'UNAUTHORIZED'));
    return;
  }

  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT s.token_hash, s.user_id, s.tenant_id, s.role, s.expires_at, s.revoked,
              u.full_name, u.email, u.status as user_status, u.patient_id, u.doctor_id,
              t.status as tenant_status
       FROM sessions s
       JOIN users u ON u.id = s.user_id AND u.tenant_id = s.tenant_id
       JOIN tenants t ON t.id = s.tenant_id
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
        user_status: string;
        patient_id: string | null;
        doctor_id: string | null;
        tenant_status: string;
      }
    | undefined;

  if (!row || row.revoked === 1 || row.user_status !== 'ACTIVE' || row.tenant_status !== 'ACTIVE') {
    next(new UnauthorizedError('Session expired or revoked. Please sign in again.', 'SESSION_INVALID'));
    return;
  }

  if (Date.parse(row.expires_at) <= Date.now()) {
    revokeSession(tokenHash);
    next(new UnauthorizedError('Session expired. Please sign in again.', 'SESSION_EXPIRED'));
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
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new UnauthorizedError('Authentication required', 'UNAUTHORIZED'));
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
      next(new ForbiddenError('You do not have permission to perform this action.', 'FORBIDDEN'));
      return;
    }
    next();
  };
}
