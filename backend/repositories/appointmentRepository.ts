import crypto from 'node:crypto';
import { type AuthContext } from '../middlewares/auth.ts';
import { db } from '../db.ts';

export interface AppointmentRow {
  id: string;
  tenant_id: string;
  apt_ref: string;
  patient_id: string;
  doctor_id: string;
  apt_date: string;
  slot_time: string;
  duration_min: number;
  visit_type: string;
  reason: string;
  status: string;
}

export const appointmentRepository = {
  listBookedSlotKeysForDate(tenantId: string, date: string) {
    return db
      .prepare(`SELECT doctor_id, slot_key FROM slot_buckets WHERE tenant_id = ? AND slot_key LIKE ?`)
      .all(tenantId, `${date}|%`) as Array<{ doctor_id: string; slot_key: string }>;
  },

  listScoped(auth: AuthContext, statusFilter?: string) {
    let sql = `
      SELECT a.*, p.full_name as patient_name, p.patient_code,
             d.full_name as doctor_name, d.department_name, d.room_number, d.consultation_fee,
             q.token_number, q.status as queue_status
      FROM appointments a
      JOIN patients p ON p.id = a.patient_id AND p.tenant_id = a.tenant_id
      JOIN doctors d ON d.id = a.doctor_id AND d.tenant_id = a.tenant_id
      LEFT JOIN queue_entries q ON q.appointment_id = a.id AND q.tenant_id = a.tenant_id AND q.status != 'CANCELLED'
      WHERE a.tenant_id = ?`;
    const params: string[] = [auth.tenantId];

    if (auth.role === 'PATIENT') {
      sql += ` AND a.patient_id = ?`;
      params.push(auth.patientId || '__none__');
    } else if (auth.role === 'DOCTOR' && auth.doctorId) {
      sql += ` AND a.doctor_id = ?`;
      params.push(auth.doctorId);
    }

    if (statusFilter) {
      sql += ` AND a.status = ?`;
      params.push(statusFilter);
    }

    sql += ` ORDER BY a.apt_date DESC, a.slot_time ASC`;
    return db.prepare(sql).all(...params);
  },

  findById(tenantId: string, appointmentId: string): AppointmentRow | undefined {
    return db
      .prepare(`SELECT * FROM appointments WHERE id = ? AND tenant_id = ?`)
      .get(appointmentId, tenantId) as AppointmentRow | undefined;
  },

  findByIdempotencyKey(tenantId: string, idempotencyKey: string) {
    return db
      .prepare(`SELECT id, apt_ref, status FROM appointments WHERE tenant_id = ? AND idempotency_key = ?`)
      .get(tenantId, idempotencyKey);
  },

  claimBuckets(tenantId: string, doctorId: string, bucketKeys: string[], appointmentId: string, now: string): void {
    const stmt = db.prepare(
      `INSERT INTO slot_buckets (id, tenant_id, doctor_id, slot_key, appointment_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    for (const key of bucketKeys) {
      stmt.run(`bkt_${crypto.randomUUID()}`, tenantId, doctorId, key, appointmentId, now);
    }
  },

  releaseBuckets(tenantId: string, appointmentId: string, exceptKeys: string[] = []): void {
    if (exceptKeys.length === 0) {
      db.prepare(`DELETE FROM slot_buckets WHERE tenant_id = ? AND appointment_id = ?`).run(
        tenantId,
        appointmentId
      );
      return;
    }
    const placeholders = exceptKeys.map(() => '?').join(',');
    db.prepare(
      `DELETE FROM slot_buckets WHERE tenant_id = ? AND appointment_id = ? AND slot_key NOT IN (${placeholders})`
    ).run(tenantId, appointmentId, ...exceptKeys);
  },

  insertAppointment(params: {
    id: string;
    tenantId: string;
    aptRef: string;
    patientId: string;
    doctorId: string;
    aptDate: string;
    slotTime: string;
    durationMin: number;
    visitType: string;
    reason: string;
    idempotencyKey: string | null;
    createdBy: string;
    now: string;
  }): void {
    db.prepare(
      `INSERT INTO appointments (id, tenant_id, apt_ref, patient_id, doctor_id, apt_date, slot_time, duration_min, visit_type, reason, status, idempotency_key, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BOOKED', ?, ?, ?, ?)`
    ).run(
      params.id,
      params.tenantId,
      params.aptRef,
      params.patientId,
      params.doctorId,
      params.aptDate,
      params.slotTime,
      params.durationMin,
      params.visitType,
      params.reason,
      params.idempotencyKey,
      params.createdBy,
      params.now,
      params.now
    );
  },

  updateSlot(tenantId: string, appointmentId: string, aptDate: string, slotTime: string, now: string): void {
    db.prepare(
      `UPDATE appointments SET apt_date = ?, slot_time = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`
    ).run(aptDate, slotTime, now, appointmentId, tenantId);
  },

  cancelAppointment(tenantId: string, appointmentId: string, now: string): void {
    db.prepare(`UPDATE appointments SET status = 'CANCELLED', updated_at = ? WHERE id = ? AND tenant_id = ?`).run(
      now,
      appointmentId,
      tenantId
    );
    db.prepare(`DELETE FROM slot_buckets WHERE tenant_id = ? AND appointment_id = ?`).run(tenantId, appointmentId);
    db.prepare(`UPDATE queue_entries SET status = 'CANCELLED', updated_at = ? WHERE tenant_id = ? AND appointment_id = ?`).run(
      now,
      tenantId,
      appointmentId
    );
  },

  markNoShow(tenantId: string, appointmentId: string, now: string): void {
    db.prepare(`UPDATE appointments SET status = 'NO_SHOW', updated_at = ? WHERE id = ? AND tenant_id = ?`).run(
      now,
      appointmentId,
      tenantId
    );
    db.prepare(`DELETE FROM slot_buckets WHERE tenant_id = ? AND appointment_id = ?`).run(tenantId, appointmentId);
    db.prepare(`UPDATE queue_entries SET status = 'CANCELLED', updated_at = ? WHERE tenant_id = ? AND appointment_id = ?`).run(
      now,
      tenantId,
      appointmentId
    );
  },
};
