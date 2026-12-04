import { type UserRole } from '../constants/index.ts';
import { db } from '../db.ts';

export interface UserRecord {
  id: string;
  tenant_id: string;
  email: string;
  full_name: string;
  role: UserRole;
  password_hash: string | null;
  status: string;
  department_label: string | null;
  patient_id: string | null;
  doctor_id: string | null;
}

export interface TenantRecord {
  id: string;
  name: string;
  city: string;
  timezone: string;
  currency: string;
  status?: string;
}

export const authRepository = {
  findActiveTenant(tenantId: string): TenantRecord | undefined {
    return db
      .prepare(`SELECT id, name, city, timezone, currency, status FROM tenants WHERE id = ? AND status = 'ACTIVE'`)
      .get(tenantId) as TenantRecord | undefined;
  },

  findUserByEmail(tenantId: string, email: string): UserRecord | undefined {
    return db
      .prepare(
        `SELECT id, tenant_id, email, full_name, role, password_hash, status, department_label, patient_id, doctor_id
         FROM users WHERE tenant_id = ? AND lower(email) = ?`
      )
      .get(tenantId, email.toLowerCase()) as UserRecord | undefined;
  },

  findUserIdByPatientId(tenantId: string, patientId: string): string | null {
    const row = db
      .prepare(`SELECT id FROM users WHERE tenant_id = ? AND patient_id = ?`)
      .get(tenantId, patientId) as { id: string } | undefined;
    return row?.id || null;
  },

  insertPatientUser(params: {
    patientId: string;
    tenantId: string;
    patientCode: string;
    fullName: string;
    phone: string;
    age: number;
    gender: string;
    userId: string;
    email: string;
    passwordHash: string;
    now: string;
  }): void {
    db.prepare(
      `INSERT INTO patients (id, tenant_id, patient_code, full_name, phone, age, gender, address, emergency_contact, allergies, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, '', '', 'None reported', ?)`
    ).run(
      params.patientId,
      params.tenantId,
      params.patientCode,
      params.fullName,
      params.phone,
      params.age,
      params.gender,
      params.now
    );

    db.prepare(
      `INSERT INTO users (id, tenant_id, email, full_name, role, password_hash, status, department_label, patient_id, doctor_id, created_at)
       VALUES (?, ?, ?, ?, 'PATIENT', ?, 'ACTIVE', 'Patient Portal', ?, NULL, ?)`
    ).run(
      params.userId,
      params.tenantId,
      params.email,
      params.fullName,
      params.passwordHash,
      params.patientId,
      params.now
    );
  },

  createPasswordReset(params: {
    id: string;
    tenantId: string;
    userId: string;
    tokenHash: string;
    expiresAt: string;
    createdAt: string;
  }): void {
    db.prepare(
      `INSERT INTO password_resets (id, tenant_id, user_id, token_hash, expires_at, used, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?)`
    ).run(params.id, params.tenantId, params.userId, params.tokenHash, params.expiresAt, params.createdAt);
  },

  findPasswordResetByTokenHash(tokenHash: string) {
    return db
      .prepare(`SELECT id, tenant_id, user_id, expires_at, used FROM password_resets WHERE token_hash = ?`)
      .get(tokenHash) as
      | { id: string; tenant_id: string; user_id: string; expires_at: string; used: number }
      | undefined;
  },

  consumePasswordReset(resetId: string): number {
    const res = db.prepare(`UPDATE password_resets SET used = 1 WHERE id = ? AND used = 0`).run(resetId);
    return Number(res.changes);
  },

  updateUserPassword(tenantId: string, userId: string, passwordHash: string): void {
    db.prepare(`UPDATE users SET password_hash = ? WHERE id = ? AND tenant_id = ?`).run(
      passwordHash,
      userId,
      tenantId
    );
  },

  getPatientProfile(tenantId: string, patientId: string) {
    return db
      .prepare(
        `SELECT id, patient_code, full_name, phone, age, gender, address, allergies
         FROM patients WHERE id = ? AND tenant_id = ?`
      )
      .get(patientId, tenantId);
  },
};
