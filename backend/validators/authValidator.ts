import { config } from '../config/env.ts';
import { ValidationError } from '../utils/errors.ts';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateLoginInput(body: unknown) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
  const password = typeof b.password === 'string' ? b.password : '';
  const tenantId =
    typeof b.tenantId === 'string' && b.tenantId.trim()
      ? b.tenantId.trim()
      : config.defaultTenantId;

  if (!email || !password) {
    throw new ValidationError('Email and password are required.');
  }
  return { email, password, tenantId };
}

export function validateDemoSessionInput(body: unknown) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
  const tenantId =
    typeof b.tenantId === 'string' && b.tenantId.trim()
      ? b.tenantId.trim()
      : config.defaultTenantId;
  if (!email) {
    throw new ValidationError('Email is required.');
  }
  return { email, tenantId };
}

export function validateRegisterInput(body: unknown) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const fullName = typeof b.fullName === 'string' ? b.fullName.trim() : '';
  const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
  const phone = typeof b.phone === 'string' ? b.phone.trim() : '';
  const ageRaw = b.age !== undefined ? Number(b.age) : 30;
  const gender = typeof b.gender === 'string' && b.gender.trim() ? b.gender.trim() : 'Other';
  const password = typeof b.password === 'string' ? b.password : '';
  const tenantId =
    typeof b.tenantId === 'string' && b.tenantId.trim()
      ? b.tenantId.trim()
      : config.defaultTenantId;

  const digits = phone.replace(/\D/g, '');
  if (!fullName || fullName.length < 2 || !EMAIL_RE.test(email) || digits.length < 10 || password.length < 8) {
    throw new ValidationError(
      'Full name, valid email, 10-digit phone, and a password of at least 8 characters are required.'
    );
  }
  if (password.length > 128) {
    throw new ValidationError('Password cannot exceed 128 characters.');
  }
  const age = Number.isFinite(ageRaw) && ageRaw >= 0 && ageRaw <= 120 ? Math.floor(ageRaw) : 30;

  return { fullName, email, phone, age, gender, password, tenantId };
}

export function validateForgotPasswordInput(body: unknown) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
  const tenantId =
    typeof b.tenantId === 'string' && b.tenantId.trim()
      ? b.tenantId.trim()
      : config.defaultTenantId;
  if (!email || !EMAIL_RE.test(email)) {
    throw new ValidationError('Verified email address is required.');
  }
  return { email, tenantId };
}

export function validateResetPasswordInput(body: unknown) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const token = typeof b.token === 'string' ? b.token.trim() : '';
  const newPassword = typeof b.newPassword === 'string' ? b.newPassword : '';
  if (!token || newPassword.length < 8 || newPassword.length > 128) {
    throw new ValidationError(
      'Valid reset token and a new password of at least 8 characters are required.'
    );
  }
  return { token, newPassword };
}
