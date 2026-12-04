import { config } from './config/env.ts';
import { db } from './db.ts';
import { hashPassword } from './middlewares/auth.ts';

const INITIAL_ADMIN_EMAIL = 'riya.sharma@arogyaclinic.in';

export function provisionInitialAdminPassword(
  password?: string,
  requirePassword = config.isProduction
): boolean {
  const admin = db
    .prepare(
      `SELECT id, password_hash
       FROM users
       WHERE tenant_id = ? AND email = ? AND role = 'ADMIN' AND status = 'ACTIVE'`
    )
    .get(config.defaultTenantId, INITIAL_ADMIN_EMAIL) as
    | { id: string; password_hash: string | null }
    | undefined;

  if (!admin) {
    throw new Error('The seeded initial administrator account was not found.');
  }

  if (admin.password_hash) {
    return false;
  }

  if (!password) {
    if (requirePassword) {
      throw new Error('Set INITIAL_ADMIN_PASSWORD to provision the initial administrator account.');
    }
    return false;
  }

  if (password.length < 8 || password.length > 128) {
    throw new Error('INITIAL_ADMIN_PASSWORD must be between 8 and 128 characters.');
  }

  const result = db
    .prepare(
      `UPDATE users SET password_hash = ?
       WHERE id = ? AND tenant_id = ? AND role = 'ADMIN' AND password_hash IS NULL`
    )
    .run(hashPassword(password), admin.id, config.defaultTenantId);

  return result.changes === 1;
}
