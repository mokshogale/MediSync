import { db } from '../db.ts';

export interface PatientRow {
  id: string;
  patient_code: string;
  full_name: string;
  phone: string;
  age: number;
  gender: string;
  address: string;
  emergency_contact: string;
  allergies: string;
  created_at: string;
}

export const patientRepository = {
  listByTenant(tenantId: string): PatientRow[] {
    return db
      .prepare(
        `SELECT id, patient_code, full_name, phone, age, gender, address, emergency_contact, allergies, created_at
         FROM patients WHERE tenant_id = ? ORDER BY patient_code DESC`
      )
      .all(tenantId) as unknown as PatientRow[];
  },

  findDuplicateByNormalizedPhone(tenantId: string, normalizedPhone: string) {
    const rows = db
      .prepare(`SELECT id, patient_code, full_name, phone FROM patients WHERE tenant_id = ?`)
      .all(tenantId) as Array<{ id: string; patient_code: string; full_name: string; phone: string }>;
    return rows.find((p) => p.phone.replace(/\D/g, '').slice(-10) === normalizedPhone);
  },

  insert(params: {
    id: string;
    tenantId: string;
    patientCode: string;
    fullName: string;
    phone: string;
    age: number;
    gender: string;
    address: string;
    emergencyContact: string;
    now: string;
  }): void {
    db.prepare(
      `INSERT INTO patients (id, tenant_id, patient_code, full_name, phone, age, gender, address, emergency_contact, allergies, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'None reported', ?)`
    ).run(
      params.id,
      params.tenantId,
      params.patientCode,
      params.fullName,
      params.phone,
      params.age,
      params.gender,
      params.address,
      params.emergencyContact,
      params.now
    );
  },

  findById(tenantId: string, patientId: string): PatientRow | undefined {
    return db
      .prepare(
        `SELECT id, patient_code, full_name, phone, age, gender, address, emergency_contact, allergies, created_at
         FROM patients WHERE id = ? AND tenant_id = ?`
      )
      .get(patientId, tenantId) as PatientRow | undefined;
  },

  updateEditableProfile(
    tenantId: string,
    patientId: string,
    userId: string,
    updates: {
      fullName?: string;
      phone?: string;
      age?: number;
      gender?: string;
      address?: string;
      emergencyContact?: string;
    }
  ): void {
    const fields: string[] = [];
    const values: Array<string | number> = [];

    if (updates.fullName !== undefined) {
      fields.push('full_name = ?');
      values.push(updates.fullName);
    }
    if (updates.phone !== undefined) {
      fields.push('phone = ?');
      values.push(updates.phone);
    }
    if (updates.age !== undefined) {
      fields.push('age = ?');
      values.push(updates.age);
    }
    if (updates.gender !== undefined) {
      fields.push('gender = ?');
      values.push(updates.gender);
    }
    if (updates.address !== undefined) {
      fields.push('address = ?');
      values.push(updates.address);
    }
    if (updates.emergencyContact !== undefined) {
      fields.push('emergency_contact = ?');
      values.push(updates.emergencyContact);
    }

    if (fields.length > 0) {
      db.prepare(`UPDATE patients SET ${fields.join(', ')} WHERE id = ? AND tenant_id = ?`).run(
        ...values,
        patientId,
        tenantId
      );
    }
    if (updates.fullName !== undefined) {
      db.prepare(`UPDATE users SET full_name = ? WHERE id = ? AND tenant_id = ?`).run(
        updates.fullName,
        userId,
        tenantId
      );
    }
  },
};
