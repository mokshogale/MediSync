import { db } from '../db.ts';

export const queueRepository = {
  findPatientActiveEntry(tenantId: string, patientId: string, queueDate: string) {
    return db
      .prepare(
        `SELECT q.*, d.full_name as doctor_name, d.room_number, d.department_name,
                COALESCE(dept.slot_duration_min, 15) as slot_duration_min
         FROM queue_entries q
         JOIN doctors d ON d.id = q.doctor_id AND d.tenant_id = q.tenant_id
         LEFT JOIN departments dept ON dept.id = d.department_id AND dept.tenant_id = d.tenant_id
         WHERE q.tenant_id = ? AND q.patient_id = ? AND q.queue_date = ? AND q.status IN ('WAITING', 'IN_CONSULTATION')
         ORDER BY q.token_seq DESC LIMIT 1`
      )
      .get(tenantId, patientId, queueDate) as
      | {
          id: string;
          doctor_id: string;
          token_number: string;
          token_seq: number;
          status: string;
          emergency_priority: number;
          doctor_name: string;
          room_number: string;
          department_name: string;
          slot_duration_min: number;
        }
      | undefined;
  },

  countAhead(tenantId: string, doctorId: string, queueDate: string, emergencyPriority: number, tokenSeq: number): number {
    const row = db
      .prepare(
        `SELECT COUNT(*) as cnt FROM queue_entries
         WHERE tenant_id = ? AND doctor_id = ? AND queue_date = ? AND status = 'WAITING'
           AND (emergency_priority > ? OR (emergency_priority = ? AND token_seq < ?))`
      )
      .get(tenantId, doctorId, queueDate, emergencyPriority, emergencyPriority, tokenSeq) as { cnt: number };
    return row.cnt;
  },

  listStaffQueue(tenantId: string, queueDate: string, doctorIdFilter: string | null) {
    let sql = `
      SELECT q.*, p.full_name as patient_name, p.patient_code, p.age, p.gender, p.allergies,
             d.full_name as doctor_name, d.department_name, d.room_number,
             a.slot_time, a.visit_type, a.reason,
             rx.rx_number, rx.status as rx_status
      FROM queue_entries q
      JOIN patients p ON p.id = q.patient_id AND p.tenant_id = q.tenant_id
      JOIN doctors d ON d.id = q.doctor_id AND d.tenant_id = q.tenant_id
      JOIN appointments a ON a.id = q.appointment_id AND a.tenant_id = q.tenant_id
      LEFT JOIN encounters enc ON enc.appointment_id = a.id AND enc.tenant_id = a.tenant_id
      LEFT JOIN prescriptions rx ON rx.encounter_id = enc.id AND rx.tenant_id = enc.tenant_id
      WHERE q.tenant_id = ? AND q.queue_date = ? AND q.status != 'CANCELLED'`;
    const params: string[] = [tenantId, queueDate];

    if (doctorIdFilter) {
      sql += ` AND q.doctor_id = ?`;
      params.push(doctorIdFilter);
    }

    sql += ` ORDER BY
      CASE q.status WHEN 'IN_CONSULTATION' THEN 0 WHEN 'WAITING' THEN 1 ELSE 2 END ASC,
      q.emergency_priority DESC,
      q.token_seq ASC`;
    return db.prepare(sql).all(...params);
  },

  listBookedNotCheckedIn(tenantId: string, queueDate: string, doctorIdFilter: string | null) {
    let sql = `
      SELECT a.id as appointment_id, a.apt_ref, a.patient_id, a.doctor_id, a.slot_time, a.visit_type, a.status,
             p.full_name as patient_name, p.patient_code,
             d.full_name as doctor_name, d.department_name
      FROM appointments a
      JOIN patients p ON p.id = a.patient_id AND p.tenant_id = a.tenant_id
      JOIN doctors d ON d.id = a.doctor_id AND d.tenant_id = a.tenant_id
      WHERE a.tenant_id = ? AND a.apt_date = ? AND a.status = 'BOOKED'`;
    const params: string[] = [tenantId, queueDate];
    if (doctorIdFilter) {
      sql += ` AND a.doctor_id = ?`;
      params.push(doctorIdFilter);
    }
    return db.prepare(sql).all(...params);
  },

  getCurrentTokenCounter(tenantId: string, queueDate: string): number {
    const row = db
      .prepare(`SELECT value FROM counters WHERE tenant_id = ? AND counter_key = ?`)
      .get(tenantId, `queue_token:${queueDate}`) as { value: number } | undefined;
    return row?.value || 0;
  },

  findActiveByAppointment(tenantId: string, appointmentId: string) {
    return db
      .prepare(`SELECT * FROM queue_entries WHERE tenant_id = ? AND appointment_id = ? AND status != 'CANCELLED'`)
      .get(tenantId, appointmentId);
  },

  findById(tenantId: string, queueId: string) {
    return db
      .prepare(`SELECT * FROM queue_entries WHERE id = ? AND tenant_id = ?`)
      .get(queueId, tenantId) as
      | { id: string; token_number: string; appointment_id: string; doctor_id: string; status: string }
      | undefined;
  },

  insertQueueEntry(params: {
    id: string;
    tenantId: string;
    queueDate: string;
    tokenNumber: string;
    tokenSeq: number;
    appointmentId: string;
    patientId: string;
    doctorId: string;
    checkInTime: string;
    now: string;
  }): void {
    db.prepare(
      `INSERT INTO queue_entries (id, tenant_id, queue_date, token_number, token_seq, appointment_id, patient_id, doctor_id, check_in_time, status, emergency_priority, priority_reason, flagged_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'WAITING', 0, '', NULL, ?)`
    ).run(
      params.id,
      params.tenantId,
      params.queueDate,
      params.tokenNumber,
      params.tokenSeq,
      params.appointmentId,
      params.patientId,
      params.doctorId,
      params.checkInTime,
      params.now
    );
  },

  insertWalkInAppointment(params: {
    id: string;
    tenantId: string;
    aptRef: string;
    patientId: string;
    doctorId: string;
    aptDate: string;
    slotTime: string;
    reason: string;
    createdBy: string;
    now: string;
  }): void {
    db.prepare(
      `INSERT INTO appointments (id, tenant_id, apt_ref, patient_id, doctor_id, apt_date, slot_time, duration_min, visit_type, reason, status, idempotency_key, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 15, 'WALK_IN', ?, 'CHECKED_IN', NULL, ?, ?, ?)`
    ).run(
      params.id,
      params.tenantId,
      params.aptRef,
      params.patientId,
      params.doctorId,
      params.aptDate,
      params.slotTime,
      params.reason,
      params.createdBy,
      params.now,
      params.now
    );
  },

  markAppointmentCheckedIn(tenantId: string, appointmentId: string, now: string): void {
    db.prepare(`UPDATE appointments SET status = 'CHECKED_IN', updated_at = ? WHERE id = ? AND tenant_id = ?`).run(
      now,
      appointmentId,
      tenantId
    );
  },

  updateStatusWithAppointment(
    tenantId: string,
    queueId: string,
    appointmentId: string,
    queueStatus: string,
    aptStatus: string,
    now: string
  ): void {
    db.prepare(`UPDATE queue_entries SET status = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`).run(
      queueStatus,
      now,
      queueId,
      tenantId
    );
    db.prepare(`UPDATE appointments SET status = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`).run(
      aptStatus,
      now,
      appointmentId,
      tenantId
    );
  },

  updatePriority(
    tenantId: string,
    queueId: string,
    emergencyPriority: number,
    reason: string,
    flaggedBy: string,
    now: string
  ): void {
    db.prepare(
      `UPDATE queue_entries SET emergency_priority = ?, priority_reason = ?, flagged_by = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`
    ).run(emergencyPriority, reason, flaggedBy, now, queueId, tenantId);
  },
};
