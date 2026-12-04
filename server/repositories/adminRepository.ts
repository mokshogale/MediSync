import { type UserRole } from '../constants/index.ts';
import { db } from '../db.ts';

export const adminRepository = {
  getAppointmentStats(tenantId: string, startDate: string, endDate: string) {
    return db
      .prepare(
        `SELECT
           COUNT(*) as total,
           COALESCE(SUM(CASE WHEN status IN ('CHECKED_IN','IN_CONSULTATION','COMPLETED') THEN 1 ELSE 0 END), 0) as checked_in,
           COALESCE(SUM(CASE WHEN visit_type = 'WALK_IN' THEN 1 ELSE 0 END), 0) as walk_ins,
           COALESCE(SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END), 0) as completed
         FROM appointments
         WHERE tenant_id = ? AND apt_date >= ? AND apt_date <= ?`
      )
      .get(tenantId, startDate, endDate) as {
      total: number;
      checked_in: number;
      walk_ins: number;
      completed: number;
    };
  },

  countReleasedPrescriptions(tenantId: string): number {
    const row = db
      .prepare(
        `SELECT COUNT(*) as cnt FROM prescriptions WHERE tenant_id = ? AND status IN ('RELEASED','AMENDED')`
      )
      .get(tenantId) as { cnt: number };
    return row.cnt;
  },

  getBillStats(tenantId: string, startDate: string, endDate: string) {
    return db
      .prepare(
        `SELECT
           COALESCE(SUM(paid_amount), 0) as collected,
           COALESCE(SUM(balance_due), 0) as pending,
           COALESCE(SUM(CASE WHEN balance_due > 0 AND status != 'VOID' THEN 1 ELSE 0 END), 0) as pending_count
         FROM bills
         WHERE tenant_id = ? AND status != 'VOID' AND date(created_at) >= ? AND date(created_at) <= ?`
      )
      .get(tenantId, startDate, endDate) as {
      collected: number;
      pending: number;
      pending_count: number;
    };
  },

  getDoctorWorkload(tenantId: string, today: string) {
    return db
      .prepare(
        `SELECT d.id, d.full_name, d.department_name, d.session_status, d.status,
                (SELECT COUNT(*) FROM queue_entries q WHERE q.tenant_id = d.tenant_id AND q.doctor_id = d.id AND q.queue_date = ? AND q.status = 'COMPLETED') as completed_q,
                (SELECT COUNT(*) FROM appointments a WHERE a.tenant_id = d.tenant_id AND a.doctor_id = d.id AND a.apt_date = ? AND a.status != 'CANCELLED') as total_q
         FROM doctors d
         WHERE d.tenant_id = ? AND d.status = 'ACTIVE'`
      )
      .all(today, today, tenantId) as Array<{
      id: string;
      full_name: string;
      department_name: string;
      session_status: string;
      status: string;
      completed_q: number;
      total_q: number;
    }>;
  },

  countSlotConflicts(tenantId: string): number {
    const row = db
      .prepare(`SELECT COUNT(*) as cnt FROM audit_events WHERE tenant_id = ? AND outcome = 'CONFLICT'`)
      .get(tenantId) as { cnt: number };
    return row.cnt;
  },

  getRecentExceptions(tenantId: string, limit = 4) {
    return db
      .prepare(
        `SELECT id, category, actor_name, action, target_id, summary, reason, created_at
         FROM audit_events
         WHERE tenant_id = ? AND action IN ('queue.priority_flag', 'prescription.amend', 'staff.deactivate', 'auth.login_failure')
         ORDER BY created_at DESC LIMIT ?`
      )
      .all(tenantId, limit);
  },

  listStaff(tenantId: string) {
    return db
      .prepare(
        `SELECT u.id, u.email, u.full_name, u.role, u.status, u.department_label, u.doctor_id, u.created_at,
                d.department_name, d.room_number, d.consultation_fee, d.avatar_url, d.specialization
         FROM users u
         LEFT JOIN doctors d ON d.id = u.doctor_id AND d.tenant_id = u.tenant_id
         WHERE u.tenant_id = ? AND u.role IN ('DOCTOR', 'RECEPTIONIST', 'ADMIN')
         ORDER BY u.role ASC, u.full_name ASC`
      )
      .all(tenantId) as Array<{
      id: string;
      email: string;
      full_name: string;
      role: UserRole;
      status: string;
      department_label: string | null;
      doctor_id: string | null;
      created_at: string;
      department_name: string | null;
      room_number: string | null;
      consultation_fee: number | null;
      avatar_url: string | null;
      specialization: string | null;
    }>;
  },

  findUserByEmail(tenantId: string, email: string) {
    return db
      .prepare(`SELECT id FROM users WHERE tenant_id = ? AND lower(email) = ?`)
      .get(tenantId, email.toLowerCase()) as { id: string } | undefined;
  },

  findStaffById(tenantId: string, userId: string) {
    return db
      .prepare(`SELECT id, full_name, role, status, doctor_id FROM users WHERE id = ? AND tenant_id = ?`)
      .get(userId, tenantId) as
      | { id: string; full_name: string; role: UserRole; status: string; doctor_id: string | null }
      | undefined;
  },

  findDepartmentById(tenantId: string, deptId: string) {
    return db
      .prepare(`SELECT id, name, base_fee FROM departments WHERE id = ? AND tenant_id = ?`)
      .get(deptId, tenantId) as { id: string; name: string; base_fee: number } | undefined;
  },

  createStaffUser(params: {
    userId: string;
    tenantId: string;
    email: string;
    fullName: string;
    role: 'DOCTOR' | 'RECEPTIONIST';
    deptLabel: string;
    doctorId: string | null;
    now: string;
    departmentId: string;
    departmentName: string;
    roomNumber: string;
    consultationFee: number;
  }): void {
    db.prepare(
      `INSERT INTO users (id, tenant_id, email, full_name, role, password_hash, status, department_label, patient_id, doctor_id, created_at)
       VALUES (?, ?, ?, ?, ?, NULL, 'ACTIVE', ?, NULL, ?, ?)`
    ).run(
      params.userId,
      params.tenantId,
      params.email,
      params.fullName,
      params.role,
      params.deptLabel,
      params.doctorId,
      params.now
    );

    if (params.role === 'DOCTOR' && params.doctorId) {
      db.prepare(
        `INSERT INTO doctors (id, tenant_id, user_id, full_name, email, department_id, department_name, specialization, qualification, experience_years, room_number, consultation_fee, avatar_url, session_status, status, slots_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'MBBS, MD', 6, ?, ?, '', 'IN_SESSION', 'ACTIVE', ?)`
      ).run(
        params.doctorId,
        params.tenantId,
        params.userId,
        params.fullName,
        params.email,
        params.departmentId,
        params.departmentName,
        params.departmentName,
        params.roomNumber,
        params.consultationFee,
        JSON.stringify(['10:00 AM', '10:30 AM', '11:00 AM', '11:30 AM', '04:00 PM', '04:30 PM'])
      );
    }
  },

  updateStaffStatus(tenantId: string, userId: string, doctorId: string | null, status: 'ACTIVE' | 'DEACTIVATED'): void {
    db.prepare(`UPDATE users SET status = ? WHERE id = ? AND tenant_id = ?`).run(status, userId, tenantId);
    if (doctorId) {
      db.prepare(`UPDATE doctors SET status = ? WHERE id = ? AND tenant_id = ?`).run(
        status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE',
        doctorId,
        tenantId
      );
    }
  },

  updateDoctorProfile(tenantId: string, doctorId: string, fields: { consultationFee?: number; roomNumber?: string }): void {
    if (fields.consultationFee !== undefined) {
      db.prepare(`UPDATE doctors SET consultation_fee = ? WHERE id = ? AND tenant_id = ?`).run(
        fields.consultationFee,
        doctorId,
        tenantId
      );
    }
    if (fields.roomNumber !== undefined) {
      db.prepare(`UPDATE doctors SET room_number = ? WHERE id = ? AND tenant_id = ?`).run(
        fields.roomNumber,
        doctorId,
        tenantId
      );
    }
  },

  listDepartments(tenantId: string) {
    return db
      .prepare(
        `SELECT d.*,
                (SELECT COUNT(*) FROM doctors doc WHERE doc.tenant_id = d.tenant_id AND doc.department_id = d.id AND doc.status = 'ACTIVE') as doctor_count
         FROM departments d WHERE d.tenant_id = ? ORDER BY d.name ASC`
      )
      .all(tenantId);
  },

  listServiceFees(tenantId: string) {
    return db
      .prepare(`SELECT * FROM service_fees WHERE tenant_id = ? ORDER BY code ASC`)
      .all(tenantId);
  },

  createDepartment(params: {
    id: string;
    tenantId: string;
    name: string;
    description: string;
    baseFee: number;
    slotDurationMin: number;
    bufferMin: number;
    now: string;
  }): void {
    db.prepare(
      `INSERT INTO departments (id, tenant_id, name, description, base_fee, slot_duration_min, buffer_min, status, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`
    ).run(
      params.id,
      params.tenantId,
      params.name,
      params.description,
      params.baseFee,
      params.slotDurationMin,
      params.bufferMin,
      params.now
    );
  },

  updateDepartment(params: {
    id: string;
    tenantId: string;
    baseFee: number;
    slotDurationMin: number;
    bufferMin: number;
    now: string;
  }): void {
    db.prepare(
      `UPDATE departments SET base_fee = ?, slot_duration_min = ?, buffer_min = ?, updated_at = ?
       WHERE id = ? AND tenant_id = ?`
    ).run(params.baseFee, params.slotDurationMin, params.bufferMin, params.now, params.id, params.tenantId);

    db.prepare(`UPDATE doctors SET consultation_fee = ? WHERE department_id = ? AND tenant_id = ?`).run(
      params.baseFee,
      params.id,
      params.tenantId
    );
  },

  getRevenueSummary(tenantId: string) {
    return db
      .prepare(
        `SELECT COALESCE(SUM(paid_amount), 0) as total_paid, COUNT(*) as bill_count
         FROM bills WHERE tenant_id = ? AND status IN ('PAID', 'PARTIALLY_PAID')`
      )
      .get(tenantId) as { total_paid: number; bill_count: number };
  },

  getAppointmentsPerDoctor(tenantId: string) {
    return db
      .prepare(
        `SELECT d.full_name, d.department_name, COUNT(a.id) as apt_count
         FROM doctors d
         LEFT JOIN appointments a ON a.doctor_id = d.id AND a.tenant_id = d.tenant_id AND a.status != 'CANCELLED'
         WHERE d.tenant_id = ?
         GROUP BY d.id ORDER BY apt_count DESC`
      )
      .all(tenantId);
  },

  getAdoptionSummary(tenantId: string) {
    return db
      .prepare(
        `SELECT
           COUNT(*) as total,
           COALESCE(SUM(CASE WHEN status IN ('CHECKED_IN','IN_CONSULTATION','COMPLETED') THEN 1 ELSE 0 END), 0) as checked_in,
           COALESCE(SUM(CASE WHEN status = 'NO_SHOW' THEN 1 ELSE 0 END), 0) as no_shows
         FROM appointments WHERE tenant_id = ?`
      )
      .get(tenantId) as { total: number; checked_in: number; no_shows: number };
  },

  getAppointmentDates(tenantId: string): Array<{ apt_date: string }> {
    return db
      .prepare(`SELECT apt_date FROM appointments WHERE tenant_id = ? AND status != 'CANCELLED'`)
      .all(tenantId) as Array<{ apt_date: string }>;
  },

  listAuditLogs(tenantId: string, limit = 200) {
    return db
      .prepare(
        `SELECT id, correlation_id, category, actor_name, actor_role, action, target_type, target_id, summary, reason, outcome, created_at
         FROM audit_events WHERE tenant_id = ?
         ORDER BY created_at DESC LIMIT ?`
      )
      .all(tenantId, limit) as Array<{
      id: string;
      correlation_id: string;
      category: string;
      actor_name: string;
      actor_role: string | null;
      action: string;
      target_type: string;
      target_id: string;
      summary: string;
      reason: string;
      outcome: string;
      created_at: string;
    }>;
  },
};
