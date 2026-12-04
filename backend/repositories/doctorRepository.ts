import { db } from '../db.ts';

export interface DoctorRow {
  id: string;
  tenant_id: string;
  user_id: string | null;
  full_name: string;
  department_id: string;
  department_name: string;
  specialization: string;
  qualification: string;
  experience_years: number;
  room_number: string;
  consultation_fee: number;
  avatar_url: string;
  session_status: string;
  status: string;
  slots_json: string;
  slot_duration_min: number | null;
}

export const doctorRepository = {
  listActiveWithDepartment(tenantId: string): DoctorRow[] {
    return db
      .prepare(
        `SELECT d.id, d.tenant_id, d.user_id, d.full_name, d.department_id, d.department_name,
                d.specialization, d.qualification, d.experience_years, d.room_number,
                d.consultation_fee, d.avatar_url, d.session_status, d.status, d.slots_json,
                dept.slot_duration_min
         FROM doctors d
         LEFT JOIN departments dept ON dept.id = d.department_id AND dept.tenant_id = d.tenant_id
         WHERE d.tenant_id = ? AND d.status = 'ACTIVE'
         ORDER BY d.full_name ASC`
      )
      .all(tenantId) as unknown as DoctorRow[];
  },

  findById(tenantId: string, doctorId: string): DoctorRow | undefined {
    return db
      .prepare(
        `SELECT d.id, d.tenant_id, d.user_id, d.full_name, d.department_id, d.department_name,
                d.specialization, d.qualification, d.experience_years, d.room_number,
                d.consultation_fee, d.avatar_url, d.session_status, d.status, d.slots_json,
                dept.slot_duration_min
         FROM doctors d
         LEFT JOIN departments dept ON dept.id = d.department_id AND dept.tenant_id = d.tenant_id
         WHERE d.id = ? AND d.tenant_id = ?`
      )
      .get(doctorId, tenantId) as DoctorRow | undefined;
  },

  updateAvailability(
    tenantId: string,
    doctorId: string,
    fields: { sessionStatus?: 'IN_SESSION' | 'ON_BREAK' | 'ON_LEAVE'; slots?: string[] }
  ): void {
    if (fields.sessionStatus !== undefined) {
      db.prepare(`UPDATE doctors SET session_status = ? WHERE id = ? AND tenant_id = ?`).run(
        fields.sessionStatus,
        doctorId,
        tenantId
      );
    }
    if (fields.slots !== undefined) {
      db.prepare(`UPDATE doctors SET slots_json = ? WHERE id = ? AND tenant_id = ?`).run(
        JSON.stringify(fields.slots),
        doctorId,
        tenantId
      );
    }
  },
};
