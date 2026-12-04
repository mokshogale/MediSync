import { db } from '../db.ts';

export const encounterRepository = {
  findDoctorAppointment(tenantId: string, doctorId: string, appointmentId: string) {
    return db
      .prepare(`SELECT * FROM appointments WHERE id = ? AND tenant_id = ? AND doctor_id = ?`)
      .get(appointmentId, tenantId, doctorId) as
      | {
          id: string;
          apt_ref: string;
          patient_id: string;
          doctor_id: string;
          apt_date: string;
          slot_time: string;
          reason: string;
          status: string;
        }
      | undefined;
  },

  findLatestDoctorPatientAppointment(tenantId: string, doctorId: string, patientId: string) {
    return db
      .prepare(
        `SELECT * FROM appointments WHERE tenant_id = ? AND doctor_id = ? AND patient_id = ? AND status != 'CANCELLED'
         ORDER BY apt_date DESC, created_at DESC LIMIT 1`
      )
      .get(tenantId, doctorId, patientId) as
      | {
          id: string;
          apt_ref: string;
          patient_id: string;
          doctor_id: string;
          apt_date: string;
          slot_time: string;
          reason: string;
          status: string;
        }
      | undefined;
  },

  findActiveDoctorConsultation(tenantId: string, doctorId: string, today: string) {
    return db
      .prepare(
        `SELECT a.* FROM appointments a
         LEFT JOIN queue_entries q ON q.appointment_id = a.id AND q.tenant_id = a.tenant_id
         WHERE a.tenant_id = ? AND a.doctor_id = ? AND a.apt_date = ? AND a.status IN ('IN_CONSULTATION','CHECKED_IN')
         ORDER BY CASE a.status WHEN 'IN_CONSULTATION' THEN 0 ELSE 1 END, q.emergency_priority DESC, q.token_seq ASC
         LIMIT 1`
      )
      .get(tenantId, doctorId, today) as
      | {
          id: string;
          apt_ref: string;
          patient_id: string;
          doctor_id: string;
          apt_date: string;
          slot_time: string;
          reason: string;
          status: string;
        }
      | undefined;
  },

  getPatientSummary(tenantId: string, patientId: string) {
    return db
      .prepare(`SELECT id, patient_code, full_name, age, gender, allergies, phone FROM patients WHERE id = ? AND tenant_id = ?`)
      .get(patientId, tenantId);
  },

  getActiveQueueForAppointment(tenantId: string, appointmentId: string) {
    return db
      .prepare(`SELECT id, token_number, status FROM queue_entries WHERE appointment_id = ? AND tenant_id = ? AND status != 'CANCELLED'`)
      .get(appointmentId, tenantId);
  },

  findByAppointmentId(tenantId: string, appointmentId: string) {
    return db
      .prepare(`SELECT * FROM encounters WHERE appointment_id = ? AND tenant_id = ?`)
      .get(appointmentId, tenantId) as
      | {
          id: string;
          diagnosis: string;
          clinical_notes: string;
          outcome: string;
          follow_up_date: string | null;
          status: string;
        }
      | undefined;
  },

  findPrescriptionByEncounterId(tenantId: string, encounterId: string) {
    return db
      .prepare(`SELECT * FROM prescriptions WHERE encounter_id = ? AND tenant_id = ?`)
      .get(encounterId, tenantId) as
      | {
          id: string;
          rx_number: string;
          version: number;
          status: string;
          medications_json: string;
          amendment_reason: string;
          released_at: string | null;
        }
      | undefined;
  },

  listPrescriptionVersions(tenantId: string, prescriptionId: string) {
    return db
      .prepare(
        `SELECT version, medications_json, diagnosis_snapshot, amended_by, reason, created_at
         FROM prescription_versions WHERE prescription_id = ? AND tenant_id = ? ORDER BY version DESC`
      )
      .all(prescriptionId, tenantId);
  },

  listPatientTimeline(tenantId: string, patientId: string, excludeAppointmentId: string) {
    return db
      .prepare(
        `SELECT e.id, e.visit_date, e.diagnosis, e.clinical_notes, e.outcome, e.status,
                d.full_name as doctor_name, rx.rx_number, rx.status as rx_status
         FROM encounters e
         JOIN doctors d ON d.id = e.doctor_id AND d.tenant_id = e.tenant_id
         LEFT JOIN prescriptions rx ON rx.encounter_id = e.id AND rx.tenant_id = e.tenant_id
         WHERE e.tenant_id = ? AND e.patient_id = ? AND e.appointment_id != ?
         ORDER BY e.visit_date DESC`
      )
      .all(tenantId, patientId, excludeAppointmentId);
  },

  insertEncounter(params: {
    id: string;
    tenantId: string;
    appointmentId: string;
    patientId: string;
    doctorId: string;
    visitDate: string;
    diagnosis: string;
    clinicalNotes: string;
    outcome: string;
    followUpDate: string | null;
    status: string;
    now: string;
  }): void {
    db.prepare(
      `INSERT INTO encounters (id, tenant_id, appointment_id, patient_id, doctor_id, visit_date, diagnosis, clinical_notes, outcome, follow_up_date, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      params.id,
      params.tenantId,
      params.appointmentId,
      params.patientId,
      params.doctorId,
      params.visitDate,
      params.diagnosis,
      params.clinicalNotes,
      params.outcome,
      params.followUpDate,
      params.status,
      params.now,
      params.now
    );
  },

  updateEncounter(params: {
    id: string;
    tenantId: string;
    diagnosis: string;
    clinicalNotes: string;
    outcome: string;
    followUpDate: string | null;
    status: string;
    now: string;
  }): void {
    db.prepare(
      `UPDATE encounters SET diagnosis = ?, clinical_notes = ?, outcome = ?, follow_up_date = ?, status = ?, updated_at = ?
       WHERE id = ? AND tenant_id = ?`
    ).run(
      params.diagnosis,
      params.clinicalNotes,
      params.outcome,
      params.followUpDate,
      params.status,
      params.now,
      params.id,
      params.tenantId
    );
  },

  insertPrescription(params: {
    id: string;
    tenantId: string;
    rxNumber: string;
    encounterId: string;
    patientId: string;
    doctorId: string;
    status: string;
    medicationsJson: string;
    releasedAt: string | null;
    now: string;
  }): void {
    db.prepare(
      `INSERT INTO prescriptions (id, tenant_id, rx_number, encounter_id, patient_id, doctor_id, version, status, medications_json, amendment_reason, released_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, '', ?, ?)`
    ).run(
      params.id,
      params.tenantId,
      params.rxNumber,
      params.encounterId,
      params.patientId,
      params.doctorId,
      params.status,
      params.medicationsJson,
      params.releasedAt,
      params.now
    );
  },

  updatePrescriptionDraft(params: {
    id: string;
    tenantId: string;
    status: string;
    medicationsJson: string;
    releasedAt: string | null;
    now: string;
  }): void {
    db.prepare(
      `UPDATE prescriptions SET status = ?, medications_json = ?, released_at = ?, updated_at = ?
       WHERE id = ? AND tenant_id = ?`
    ).run(params.status, params.medicationsJson, params.releasedAt, params.now, params.id, params.tenantId);
  },

  amendPrescription(params: {
    id: string;
    tenantId: string;
    version: number;
    medicationsJson: string;
    reason: string;
    now: string;
  }): void {
    db.prepare(
      `UPDATE prescriptions SET version = ?, status = 'AMENDED', medications_json = ?, amendment_reason = ?, updated_at = ?
       WHERE id = ? AND tenant_id = ?`
    ).run(params.version, params.medicationsJson, params.reason, params.now, params.id, params.tenantId);
  },

  insertPrescriptionVersion(params: {
    id: string;
    prescriptionId: string;
    tenantId: string;
    version: number;
    medicationsJson: string;
    diagnosisSnapshot: string;
    amendedBy: string;
    reason: string;
    now: string;
  }): void {
    db.prepare(
      `INSERT INTO prescription_versions (id, prescription_id, tenant_id, version, medications_json, diagnosis_snapshot, amended_by, reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      params.id,
      params.prescriptionId,
      params.tenantId,
      params.version,
      params.medicationsJson,
      params.diagnosisSnapshot,
      params.amendedBy,
      params.reason,
      params.now
    );
  },

  completeAppointmentAndQueue(tenantId: string, appointmentId: string, now: string): void {
    db.prepare(`UPDATE appointments SET status = 'COMPLETED', updated_at = ? WHERE id = ? AND tenant_id = ?`).run(
      now,
      appointmentId,
      tenantId
    );
    db.prepare(`UPDATE queue_entries SET status = 'COMPLETED', updated_at = ? WHERE appointment_id = ? AND tenant_id = ?`).run(
      now,
      appointmentId,
      tenantId
    );
  },

  findBillByEncounter(tenantId: string, encounterId: string) {
    return db
      .prepare(`SELECT id FROM bills WHERE encounter_id = ? AND tenant_id = ?`)
      .get(encounterId, tenantId);
  },

  findPrescriptionForPdf(tenantId: string, rxId: string) {
    return db
      .prepare(
        `SELECT rx.*, e.diagnosis, e.clinical_notes, e.follow_up_date,
                p.patient_code, p.full_name as patient_name, p.age, p.gender, p.allergies,
                d.full_name as doctor_name, d.qualification, d.department_name,
                t.name as facility_name, t.city as facility_city
         FROM prescriptions rx
         JOIN encounters e ON e.id = rx.encounter_id AND e.tenant_id = rx.tenant_id
         JOIN patients p ON p.id = rx.patient_id AND p.tenant_id = rx.tenant_id
         JOIN doctors d ON d.id = rx.doctor_id AND d.tenant_id = rx.tenant_id
         JOIN tenants t ON t.id = rx.tenant_id
         WHERE rx.id = ? AND rx.tenant_id = ?`
      )
      .get(rxId, tenantId) as
      | {
          id: string;
          rx_number: string;
          patient_id: string;
          version: number;
          status: string;
          medications_json: string;
          released_at: string | null;
          diagnosis: string;
          clinical_notes: string;
          follow_up_date: string | null;
          patient_code: string;
          patient_name: string;
          age: number;
          gender: string;
          allergies: string;
          doctor_name: string;
          qualification: string;
          department_name: string;
          facility_name: string;
          facility_city: string;
        }
      | undefined;
  },

  listReleasedPrescriptionsForPatient(tenantId: string, patientId: string) {
    return db
      .prepare(
        `SELECT rx.id, rx.rx_number, rx.version, rx.status, rx.medications_json, rx.released_at,
                e.diagnosis, d.full_name as doctor_name, d.department_name
         FROM prescriptions rx
         JOIN encounters e ON e.id = rx.encounter_id AND e.tenant_id = rx.tenant_id
         JOIN doctors d ON d.id = rx.doctor_id AND d.tenant_id = rx.tenant_id
         WHERE rx.tenant_id = ? AND rx.patient_id = ? AND rx.status IN ('RELEASED', 'AMENDED')
         ORDER BY rx.released_at DESC`
      )
      .all(tenantId, patientId);
  },
};
