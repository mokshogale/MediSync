import crypto from 'node:crypto';
import { config } from '../config/env.ts';
import { formatRoleLabel } from '../constants/index.ts';
import {
  type AuthContext,
  hashPassword,
  hashToken,
  issueSession,
  revokeAllUserSessions,
  revokeSession,
  verifyPassword,
} from '../middlewares/auth.ts';
import { logAudit, nextCounter, withTransaction } from '../repositories/auditRepository.ts';
import { authRepository } from '../repositories/authRepository.ts';
import { notificationRepository } from '../repositories/notificationRepository.ts';
import { nowIso } from '../utils/dates.ts';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
  ValidationError,
} from '../utils/errors.ts';

function sanitizeTenant(tenant: { id: string; name: string; city: string; timezone: string; currency: string }) {
  return {
    id: tenant.id,
    name: tenant.name,
    city: tenant.city,
    timezone: tenant.timezone,
    currency: tenant.currency,
  };
}

export const authService = {
  login(input: { email: string; password: string; tenantId: string }, correlationId?: string) {
    const tenant = authRepository.findActiveTenant(input.tenantId);
    const user = tenant ? authRepository.findUserByEmail(tenant.id, input.email) : undefined;

    if (!tenant || !user || user.status !== 'ACTIVE' || !verifyPassword(input.password, user.password_hash)) {
      logAudit({
        tenantId: input.tenantId,
        correlationId,
        category: 'Authentication',
        actorUserId: user?.id || null,
        actorName: input.email,
        actorRole: user?.role || null,
        action: 'auth.login_failure',
        targetType: 'user',
        targetId: user?.id || 'unknown',
        summary: 'Invalid credentials or inactive account',
        outcome: 'DENIED',
      });
      throw new UnauthorizedError('Invalid credentials or inactive account.', 'INVALID_CREDENTIALS');
    }

    const session = issueSession(user);
    logAudit({
      tenantId: user.tenant_id,
      correlationId,
      category: 'Authentication',
      actorUserId: user.id,
      actorName: `${user.full_name} (${formatRoleLabel(user.role)})`,
      actorRole: user.role,
      action: 'auth.login_success',
      targetType: 'user',
      targetId: user.id,
      summary: 'Signed in via password',
      outcome: 'SUCCESS',
    });

    return {
      token: session.token,
      expiresAt: session.expiresAt,
      user: {
        id: user.id,
        tenantId: user.tenant_id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        departmentLabel: user.department_label,
        patientId: user.patient_id,
        doctorId: user.doctor_id,
      },
      tenant: sanitizeTenant(tenant),
    };
  },

  demoSession(input: { email: string; tenantId: string }, correlationId?: string) {
    if (!config.demoLoginEnabled) {
      throw new ForbiddenError('Demo preview sign-in is disabled.');
    }

    const tenant = authRepository.findActiveTenant(input.tenantId);
    const user = tenant ? authRepository.findUserByEmail(tenant.id, input.email) : undefined;

    if (!tenant || !user || user.status !== 'ACTIVE') {
      throw new UnauthorizedError('Account is unavailable or deactivated.', 'INVALID_CREDENTIALS');
    }

    const session = issueSession(user);
    logAudit({
      tenantId: user.tenant_id,
      correlationId,
      category: 'Authentication',
      actorUserId: user.id,
      actorName: `${user.full_name} (${formatRoleLabel(user.role)})`,
      actorRole: user.role,
      action: 'auth.login_success',
      targetType: 'user',
      targetId: user.id,
      summary: 'Signed in via role preview',
      outcome: 'SUCCESS',
    });

    return {
      token: session.token,
      expiresAt: session.expiresAt,
      user: {
        id: user.id,
        tenantId: user.tenant_id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        departmentLabel: user.department_label,
        patientId: user.patient_id,
        doctorId: user.doctor_id,
      },
      tenant: sanitizeTenant(tenant),
    };
  },

  registerPatient(
    input: {
      fullName: string;
      email: string;
      phone: string;
      age: number;
      gender: string;
      password: string;
      tenantId: string;
    },
    correlationId?: string
  ) {
    const tenant = authRepository.findActiveTenant(input.tenantId);
    if (!tenant) {
      throw new ValidationError('Selected clinic facility is unavailable.');
    }

    const existing = authRepository.findUserByEmail(tenant.id, input.email);
    if (existing) {
      throw new ConflictError('An account with this email already exists.', 'DUPLICATE_EMAIL');
    }

    const passwordHash = hashPassword(input.password);
    const { patientId, userId } = withTransaction(() => {
      const seq = nextCounter(tenant.id, 'patient_code');
      const patientCode = `MS-2026-${String(seq).padStart(4, '0')}`;
      const pId = `pat_${crypto.randomUUID()}`;
      const uId = `usr_${crypto.randomUUID()}`;
      authRepository.insertPatientUser({
        patientId: pId,
        tenantId: tenant.id,
        patientCode,
        fullName: input.fullName,
        phone: input.phone,
        age: input.age,
        gender: input.gender,
        userId: uId,
        email: input.email,
        passwordHash,
        now: nowIso(),
      });
      return { patientId: pId, userId: uId };
    });

    const session = issueSession({ id: userId, tenant_id: tenant.id, role: 'PATIENT' });

    logAudit({
      tenantId: tenant.id,
      correlationId,
      category: 'Patient identity',
      actorUserId: userId,
      actorName: `${input.fullName} (Patient)`,
      actorRole: 'PATIENT',
      action: 'patient.self_register',
      targetType: 'patient',
      targetId: patientId,
      summary: 'Patient self-registered',
      outcome: 'SUCCESS',
    });

    return {
      token: session.token,
      expiresAt: session.expiresAt,
      user: {
        id: userId,
        tenantId: tenant.id,
        email: input.email,
        fullName: input.fullName,
        role: 'PATIENT' as const,
        departmentLabel: 'Patient Portal',
        patientId,
        doctorId: null,
      },
      tenant: sanitizeTenant(tenant),
    };
  },

  forgotPassword(input: { email: string; tenantId: string }, correlationId?: string) {
    const tenant = authRepository.findActiveTenant(input.tenantId);
    const user = tenant ? authRepository.findUserByEmail(tenant.id, input.email) : undefined;
    let previewResetToken: string | undefined;

    if (tenant && user && user.status === 'ACTIVE') {
      const rawToken = crypto.randomBytes(18).toString('base64url');
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + config.resetTokenTtlMs).toISOString();

      authRepository.createPasswordReset({
        id: `rst_${crypto.randomUUID()}`,
        tenantId: tenant.id,
        userId: user.id,
        tokenHash,
        expiresAt,
        createdAt: nowIso(),
      });

      logAudit({
        tenantId: tenant.id,
        correlationId,
        category: 'Authentication',
        actorUserId: user.id,
        actorName: `${user.full_name} (${formatRoleLabel(user.role)})`,
        actorRole: user.role,
        action: 'auth.reset_requested',
        targetType: 'user',
        targetId: user.id,
        summary: 'Single-use password reset token issued (15 min expiry)',
        outcome: 'SUCCESS',
      });

      if (config.demoLoginEnabled) {
        previewResetToken = rawToken;
      }
    }

    return {
      message: 'If your account is active, reset instructions have been sent.',
      ...(previewResetToken ? { previewResetToken } : {}),
    };
  },

  resetPassword(input: { token: string; newPassword: string }, correlationId?: string) {
    const tokenHash = hashToken(input.token);
    const resetRow = authRepository.findPasswordResetByTokenHash(tokenHash);

    if (!resetRow || resetRow.used === 1 || Date.parse(resetRow.expires_at) <= Date.now()) {
      throw new AppError('Reset token is invalid, expired, or already used.', 400, 'INVALID_RESET_TOKEN');
    }

    const passwordHash = hashPassword(input.newPassword);
    withTransaction(() => {
      const changes = authRepository.consumePasswordReset(resetRow.id);
      if (changes === 0) {
        throw new AppError('Reset token was already used.', 400, 'INVALID_RESET_TOKEN');
      }
      authRepository.updateUserPassword(resetRow.tenant_id, resetRow.user_id, passwordHash);
      revokeAllUserSessions(resetRow.user_id, resetRow.tenant_id);
    });

    logAudit({
      tenantId: resetRow.tenant_id,
      correlationId,
      category: 'Authentication',
      actorUserId: resetRow.user_id,
      actorName: resetRow.user_id,
      action: 'auth.reset_completed',
      targetType: 'user',
      targetId: resetRow.user_id,
      summary: 'Password updated via single-use reset token',
      outcome: 'SUCCESS',
    });

    return { message: 'Password updated. You can now sign in with your new password.' };
  },

  logout(auth: AuthContext, correlationId?: string) {
    revokeSession(auth.tokenHash);
    logAudit({
      tenantId: auth.tenantId,
      correlationId,
      category: 'Authentication',
      actorUserId: auth.userId,
      actorName: `${auth.fullName} (${formatRoleLabel(auth.role)})`,
      actorRole: auth.role,
      action: 'auth.logout',
      targetType: 'session',
      targetId: auth.userId,
      summary: 'User signed out and session invalidated',
      outcome: 'SUCCESS',
    });
  },

  me(auth: AuthContext) {
    const tenant = authRepository.findActiveTenant(auth.tenantId);
    const unreadNotifications = notificationRepository.countUnreadForUser(auth.tenantId, auth.userId);
    const patientProfile = auth.patientId
      ? authRepository.getPatientProfile(auth.tenantId, auth.patientId) || null
      : null;

    return {
      user: {
        id: auth.userId,
        tenantId: auth.tenantId,
        email: auth.email,
        fullName: auth.fullName,
        role: auth.role,
        patientId: auth.patientId,
        doctorId: auth.doctorId,
      },
      tenant: tenant ? sanitizeTenant(tenant) : null,
      patientProfile,
      unreadNotifications,
    };
  },
};
