import crypto from 'node:crypto';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { computeSlotBucketKeys } from './utils/dates.ts';

const resolveDbPath = (customPath?: string): string =>
  customPath || process.env.MEDISYNC_DB_PATH || path.resolve(process.cwd(), 'medisync.db');

export let db = new DatabaseSync(resolveDbPath());
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function reopenDatabase(customPath?: string): DatabaseSync {
  try {
    db.close();
  } catch {
    // ignore if already closed
  }
  db = new DatabaseSync(resolveDbPath(customPath));
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  return db;
}

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tenants (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      currency TEXT NOT NULL DEFAULT 'INR',
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS counters (
      tenant_id TEXT NOT NULL,
      counter_key TEXT NOT NULL,
      value INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (tenant_id, counter_key)
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      email TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('ADMIN','DOCTOR','RECEPTIONIST','PATIENT')),
      password_hash TEXT,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','DEACTIVATED')),
      department_label TEXT,
      patient_id TEXT,
      doctor_id TEXT,
      created_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_tenant_email ON users(tenant_id, email);

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      tenant_id TEXT NOT NULL,
      role TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(tenant_id, user_id);

    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_password_resets_token ON password_resets(token_hash);

    CREATE TABLE IF NOT EXISTS departments (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      base_fee INTEGER NOT NULL,
      slot_duration_min INTEGER NOT NULL DEFAULT 15,
      buffer_min INTEGER NOT NULL DEFAULT 5,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','INACTIVE')),
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS service_fees (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      effective_from TEXT NOT NULL,
      fee INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      updated_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_service_fees_tenant_code ON service_fees(tenant_id, code);

    CREATE TABLE IF NOT EXISTS doctors (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      user_id TEXT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      department_id TEXT NOT NULL,
      department_name TEXT NOT NULL,
      specialization TEXT NOT NULL,
      qualification TEXT NOT NULL,
      experience_years INTEGER NOT NULL DEFAULT 5,
      room_number TEXT NOT NULL,
      consultation_fee INTEGER NOT NULL,
      avatar_url TEXT NOT NULL DEFAULT '',
      session_status TEXT NOT NULL DEFAULT 'IN_SESSION' CHECK(session_status IN ('IN_SESSION','ON_BREAK','ON_LEAVE')),
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','INACTIVE')),
      slots_json TEXT NOT NULL DEFAULT '[]'
    );
    CREATE INDEX IF NOT EXISTS idx_doctors_tenant_status ON doctors(tenant_id, status);

    CREATE TABLE IF NOT EXISTS patients (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      patient_code TEXT NOT NULL,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      age INTEGER NOT NULL,
      gender TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      emergency_contact TEXT NOT NULL DEFAULT '',
      allergies TEXT NOT NULL DEFAULT 'None reported',
      created_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_patients_tenant_code ON patients(tenant_id, patient_code);

    CREATE TABLE IF NOT EXISTS appointments (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      apt_ref TEXT NOT NULL,
      patient_id TEXT NOT NULL,
      doctor_id TEXT NOT NULL,
      apt_date TEXT NOT NULL,
      slot_time TEXT NOT NULL,
      duration_min INTEGER NOT NULL DEFAULT 15,
      visit_type TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK(visit_type IN ('SCHEDULED','WALK_IN','FOLLOW_UP')),
      reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'BOOKED' CHECK(status IN ('BOOKED','CHECKED_IN','IN_CONSULTATION','COMPLETED','CANCELLED','NO_SHOW')),
      idempotency_key TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_apt_idempotency ON appointments(tenant_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_apt_tenant_date ON appointments(tenant_id, apt_date, doctor_id);

    CREATE TABLE IF NOT EXISTS slot_buckets (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      doctor_id TEXT NOT NULL,
      slot_key TEXT NOT NULL,
      appointment_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_slot_buckets_unique ON slot_buckets(tenant_id, doctor_id, slot_key);

    CREATE TABLE IF NOT EXISTS queue_entries (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      queue_date TEXT NOT NULL,
      token_number TEXT NOT NULL,
      token_seq INTEGER NOT NULL,
      appointment_id TEXT NOT NULL,
      patient_id TEXT NOT NULL,
      doctor_id TEXT NOT NULL,
      check_in_time TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'WAITING' CHECK(status IN ('WAITING','IN_CONSULTATION','COMPLETED','CANCELLED')),
      emergency_priority INTEGER NOT NULL DEFAULT 0,
      priority_reason TEXT NOT NULL DEFAULT '',
      flagged_by TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_queue_daily_token ON queue_entries(tenant_id, queue_date, token_number);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_queue_active_apt ON queue_entries(tenant_id, appointment_id) WHERE status != 'CANCELLED';

    CREATE TABLE IF NOT EXISTS encounters (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      appointment_id TEXT NOT NULL,
      patient_id TEXT NOT NULL,
      doctor_id TEXT NOT NULL,
      visit_date TEXT NOT NULL,
      diagnosis TEXT NOT NULL DEFAULT '',
      clinical_notes TEXT NOT NULL DEFAULT '',
      outcome TEXT NOT NULL DEFAULT 'PRESCRIPTION_ISSUED',
      follow_up_date TEXT,
      status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','COMPLETED')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS prescriptions (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      rx_number TEXT NOT NULL,
      encounter_id TEXT NOT NULL,
      patient_id TEXT NOT NULL,
      doctor_id TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','RELEASED','AMENDED')),
      medications_json TEXT NOT NULL DEFAULT '[]',
      amendment_reason TEXT NOT NULL DEFAULT '',
      released_at TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS prescription_versions (
      id TEXT PRIMARY KEY,
      prescription_id TEXT NOT NULL,
      tenant_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      medications_json TEXT NOT NULL,
      diagnosis_snapshot TEXT NOT NULL DEFAULT '',
      amended_by TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bills (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      bill_number TEXT NOT NULL,
      encounter_id TEXT,
      appointment_id TEXT,
      patient_id TEXT NOT NULL,
      doctor_id TEXT NOT NULL,
      line_items_json TEXT NOT NULL DEFAULT '[]',
      subtotal INTEGER NOT NULL DEFAULT 0,
      adjustment INTEGER NOT NULL DEFAULT 0,
      total_amount INTEGER NOT NULL DEFAULT 0,
      paid_amount INTEGER NOT NULL DEFAULT 0,
      balance_due INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'UNPAID' CHECK(status IN ('UNPAID','PARTIALLY_PAID','PAID','VOID')),
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_bills_tenant_num ON bills(tenant_id, bill_number);

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      receipt_number TEXT NOT NULL,
      bill_id TEXT NOT NULL,
      amount INTEGER NOT NULL,
      method TEXT NOT NULL,
      reference_note TEXT NOT NULL DEFAULT '',
      recorded_by TEXT NOT NULL,
      recorded_by_name TEXT NOT NULL,
      idempotency_key TEXT,
      created_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_idemp ON payments(tenant_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

    CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      correlation_id TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL,
      actor_user_id TEXT,
      actor_name TEXT NOT NULL,
      actor_role TEXT,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      summary TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      outcome TEXT NOT NULL CHECK(outcome IN ('SUCCESS','DENIED','CONFLICT')),
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_tenant_created ON audit_events(tenant_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(tenant_id, user_id, created_at DESC);
  `);

  backfillNormalizedSlotBuckets();
}

/**
 * Ensures any legacy slot_buckets rows using `YYYY-MM-DD|10:00 AM` also have normalized
 * 5-minute `YYYY-MM-DD|B:<minute>` buckets so duration-overlap checks are consistent.
 */
function backfillNormalizedSlotBuckets(): void {
  const activeApts = db
    .prepare(
      `SELECT id, tenant_id, doctor_id, apt_date, slot_time, duration_min
       FROM appointments
       WHERE status NOT IN ('CANCELLED', 'NO_SHOW') AND visit_type != 'WALK_IN'`
    )
    .all() as Array<{
    id: string;
    tenant_id: string;
    doctor_id: string;
    apt_date: string;
    slot_time: string;
    duration_min: number;
  }>;

  const insertBucket = db.prepare(
    `INSERT OR IGNORE INTO slot_buckets (id, tenant_id, doctor_id, slot_key, appointment_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  );

  for (const apt of activeApts) {
    const keys = computeSlotBucketKeys(apt.apt_date, apt.slot_time, apt.duration_min);
    const now = new Date().toISOString();
    for (const key of keys) {
      insertBucket.run(`bkt_${crypto.randomUUID()}`, apt.tenant_id, apt.doctor_id, key, apt.id, now);
    }
  }
}

export function seedDatabase(): void {
  const existing = db.prepare(`SELECT COUNT(*) as cnt FROM tenants`).get() as { cnt: number };
  if (existing.cnt > 0) return;

  const tenantId = 'arogya-nashik';
  const today = '2026-12-03';
  const nowIso = '2026-12-03T10:42:00+05:30';

  const insertTenant = db.prepare(
    `INSERT INTO tenants (id, name, city, timezone, currency, status, created_at) VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?)`
  );
  insertTenant.run(tenantId, 'Arogya Polyclinic & Diagnostics', 'Nashik', 'Asia/Kolkata', 'INR', nowIso);
  insertTenant.run('sahyadri-pune', 'Sahyadri Care Clinic', 'Pune', 'Asia/Kolkata', 'INR', nowIso);

  // Counters
  const insertCounter = db.prepare(`INSERT INTO counters (tenant_id, counter_key, value) VALUES (?, ?, ?)`);
  insertCounter.run(tenantId, 'patient_code', 419);
  insertCounter.run(tenantId, `queue_token:${today}`, 16);
  insertCounter.run(tenantId, 'apt_ref', 9041);
  insertCounter.run(tenantId, 'rx_num', 1043);
  insertCounter.run(tenantId, 'bill_num', 891);
  insertCounter.run(tenantId, 'receipt_num', 890);

  // Departments
  const insertDept = db.prepare(
    `INSERT INTO departments (id, tenant_id, name, description, base_fee, slot_duration_min, buffer_min, status, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`
  );
  insertDept.run('dept_gen_med', tenantId, 'General Medicine', 'Primary care, fever, chronic care', 500, 15, 5, nowIso);
  insertDept.run('dept_peds', tenantId, 'Pediatrics', 'Child health, immunisation', 600, 20, 5, nowIso);
  insertDept.run('dept_ortho', tenantId, 'Orthopedics', 'Joint care, fracture follow-up', 700, 20, 5, nowIso);

  // Service fees
  const insertFee = db.prepare(
    `INSERT INTO service_fees (id, tenant_id, code, name, effective_from, fee, status, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`
  );
  insertFee.run('fee_reg', tenantId, 'SRV-REG-01', 'New patient registration', '2026-11-01', 100, nowIso);
  insertFee.run('fee_fup', tenantId, 'SRV-FUP-07', 'Follow-up visit (within 7 days)', '2026-11-01', 250, nowIso);
  insertFee.run('fee_ecg', tenantId, 'SRV-ECG-01', '12-lead ECG screening', '2026-11-15', 350, nowIso);

  // Doctors
  const arjunAvatar =
    'https://lh3.googleusercontent.com/aida/ALJJyrCpDEoiBDiUNSq7HBzQJjs3oPTa83vLYqor_L37Kfcg5xUFIZoAj9XuLgsM0_rP8pe1fjA1TrJaeMQbTcyMNE45yGsAhMnGBLLTmmBuelanLeqmUyD3zNGGSl9R1reBO1PZKDe4ZyVwfTlUzjrUkYat-PneOlLQxFShKWDHRT7DV5xAQ1BJLZceKmOcuJt6F4_glUHIu_ZV5kMfTjg0FPKmNoTVRBxKDo-whwImGSYWo6zT6Ivx';
  const kavitaAvatar =
    'https://lh3.googleusercontent.com/aida/ALJJyrAcLIgZt29HZNMvq_VDGbQYWKNTB1VQN7KNgBc883eWruSvyarkO7D7R_MIXS_oj9iT6IXuar24kFXJJVn05UN0LWRnzjFljgEzRbW9A6oIOZ7pGvM9y1Amx5_5QwKaU-rSzqjS3vnEpFx8P9WuG2QHIlKyDgcwNj9r7nNl0TdNSa9BsiHKRlkdQ93gAMUYFbZy0HKHAPly55GoXrAQSNnJon4ClO586RaHfsQ-JCIkSa5fS1u8fw';
  const rohanAvatar =
    'https://lh3.googleusercontent.com/aida/ALJJyrCnUxzCB_sJUJ-hCmPjKCHFbhcxeYNC9w1Kz0ZwESEOnSQ0XR1Bzu_4ulnvPAlLnB9G1Lk2Qn_VX99bEX_5n073GmYfvCMrYTrMHecnpzbnOxHr_MWVLH1jS9UaFoLQM5K-QFKpt_c63gaSWrnqN__rcecqisZO1IazkPYHD2LoA87xRG085yctxhkuRaBqySfObyDN_JDmmS5jYfwaGw6MqjWzaElfK4jX4zwJcqKQSxxEq3g';

  const insertDoc = db.prepare(
    `INSERT INTO doctors (id, tenant_id, user_id, full_name, email, department_id, department_name, specialization, qualification, experience_years, room_number, consultation_fee, avatar_url, session_status, status, slots_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`
  );
  insertDoc.run(
    'doc_arjun',
    tenantId,
    'usr_arjun',
    'Dr. Arjun Mehta',
    'arjun.mehta@arogyaclinic.in',
    'dept_gen_med',
    'General Medicine',
    'General Medicine',
    'MD',
    14,
    'Room 204',
    500,
    arjunAvatar,
    'IN_SESSION',
    JSON.stringify(['09:30 AM', '10:00 AM', '10:30 AM', '10:45 AM', '11:30 AM', '12:00 PM', '12:30 PM', '05:00 PM'])
  );
  insertDoc.run(
    'doc_kavita',
    tenantId,
    'usr_kavita',
    'Dr. Kavita Deshmukh',
    'kavita.d@arogyaclinic.in',
    'dept_peds',
    'Pediatrics',
    'Pediatrics',
    'DCH',
    11,
    'Room 108',
    600,
    kavitaAvatar,
    'IN_SESSION',
    JSON.stringify(['10:30 AM', '11:15 AM', '11:45 AM', '04:15 PM', '04:45 PM', '05:15 PM'])
  );
  insertDoc.run(
    'doc_rohan',
    tenantId,
    'usr_rohan',
    'Dr. Rohan Joshi',
    'rohan.joshi@arogyaclinic.in',
    'dept_ortho',
    'Orthopedics',
    'Orthopedics',
    'MS Ortho',
    9,
    'Room 210',
    700,
    rohanAvatar,
    'ON_BREAK',
    JSON.stringify(['11:00 AM', '02:30 PM', '03:00 PM', '03:30 PM', '04:00 PM'])
  );

  // Patients
  const insertPatient = db.prepare(
    `INSERT INTO patients (id, tenant_id, patient_code, full_name, phone, age, gender, address, emergency_contact, allergies, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertPatient.run('pat_sameer', tenantId, 'MS-2026-0412', 'Sameer Kulkarni', '+91 98230 44120', 31, 'Male', 'College Road, Nashik', '+91 98230 44121', 'None reported', '2026-08-02T09:15:00+05:30');
  insertPatient.run('pat_ananya', tenantId, 'MS-2026-0415', 'Ananya Verma', '+91 97654 11890', 28, 'Female', 'Gangapur Road, Nashik', '+91 97654 11891', 'Penicillin', '2026-08-02T10:00:00+05:30');
  insertPatient.run('pat_rajeshwar', tenantId, 'MS-2026-0398', 'Rajeshwar Rao', '+91 94221 78302', 58, 'Male', 'Indira Nagar, Nashik', '+91 94221 78300', 'Sulfa drugs', '2026-09-12T11:20:00+05:30');
  insertPatient.run('pat_meera', tenantId, 'MS-2026-0419', 'Meera Nair', '+91 98902 55314', 6, 'Female', 'Canada Corner, Nashik', '+91 98902 55310', 'None reported', '2026-10-05T14:00:00+05:30');
  insertPatient.run('pat_suresh', tenantId, 'MS-2026-0381', 'Suresh Jadhav', '+91 98220 31405', 45, 'Male', 'Panchavati, Nashik', '', 'None reported', '2026-07-19T09:00:00+05:30');

  // Second tenant isolated patient (to prove strict tenant isolation)
  insertPatient.run('pat_pune_1', 'sahyadri-pune', 'SY-2026-0001', 'Aarav Deshpande', '+91 98111 00001', 40, 'Male', 'Kothrud, Pune', '', 'None', nowIso);

  // Seeded accounts receive passwords only through the configured initial-admin bootstrap or user onboarding.
  const insertUser = db.prepare(
    `INSERT INTO users (id, tenant_id, email, full_name, role, password_hash, status, department_label, patient_id, doctor_id, created_at)
     VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)`
  );
  insertUser.run('usr_riya', tenantId, 'riya.sharma@arogyaclinic.in', 'Riya Sharma', 'ADMIN', 'ACTIVE', 'Clinic Admin', null, null, nowIso);
  insertUser.run('usr_arjun', tenantId, 'arjun.mehta@arogyaclinic.in', 'Dr. Arjun Mehta', 'DOCTOR', 'ACTIVE', 'General Medicine • Room 204', null, 'doc_arjun', nowIso);
  insertUser.run('usr_kavita', tenantId, 'kavita.d@arogyaclinic.in', 'Dr. Kavita Deshmukh', 'DOCTOR', 'ACTIVE', 'Pediatrics • Room 108', null, 'doc_kavita', nowIso);
  insertUser.run('usr_rohan', tenantId, 'rohan.joshi@arogyaclinic.in', 'Dr. Rohan Joshi', 'DOCTOR', 'ACTIVE', 'Orthopedics • Room 210', null, 'doc_rohan', nowIso);
  insertUser.run('usr_neha', tenantId, 'neha.patil@arogyaclinic.in', 'Neha Patil', 'RECEPTIONIST', 'ACTIVE', 'Front Desk & Billing', null, null, nowIso);
  insertUser.run('usr_vikram', tenantId, 'vikram.k@arogyaclinic.in', 'Vikram Kulkarni', 'RECEPTIONIST', 'DEACTIVATED', 'Evening Shift', null, null, nowIso);
  insertUser.run('usr_sameer', tenantId, 'sameer.kulkarni@example.in', 'Sameer Kulkarni', 'PATIENT', 'ACTIVE', 'Patient Portal', 'pat_sameer', null, nowIso);
  insertUser.run('usr_ananya', tenantId, 'ananya.verma@example.in', 'Ananya Verma', 'PATIENT', 'ACTIVE', 'Patient Portal', 'pat_ananya', null, nowIso);
  insertUser.run('usr_pune_admin', 'sahyadri-pune', 'admin@sahyadriclinic.in', 'Meenakshi Rao', 'ADMIN', 'ACTIVE', 'Facility Admin', null, null, nowIso);

  // Appointments & Slot Buckets
  const insertApt = db.prepare(
    `INSERT INTO appointments (id, tenant_id, apt_ref, patient_id, doctor_id, apt_date, slot_time, duration_min, visit_type, reason, status, idempotency_key, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`
  );
  const insertBucket = db.prepare(
    `INSERT OR IGNORE INTO slot_buckets (id, tenant_id, doctor_id, slot_key, appointment_id, created_at) VALUES (?, ?, ?, ?, ?, ?)`
  );
  const claimSeedBuckets = (docId: string, aptDate: string, slotTime: string, dur: number, aptId: string) => {
    for (const key of computeSlotBucketKeys(aptDate, slotTime, dur)) {
      insertBucket.run(`bkt_${crypto.randomUUID()}`, tenantId, docId, key, aptId, nowIso);
    }
  };

  insertApt.run('apt_hist_1', tenantId, 'APT-8102', 'pat_ananya', 'doc_arjun', '2026-11-14', '10:00 AM', 15, 'SCHEDULED', 'Viral URI', 'COMPLETED', 'usr_neha', '2026-11-14T09:45:00+05:30', '2026-11-14T10:20:00+05:30');
  insertApt.run('apt_hist_2', tenantId, 'APT-6410', 'pat_ananya', 'doc_arjun', '2026-08-02', '10:30 AM', 15, 'SCHEDULED', 'Annual health check', 'COMPLETED', 'usr_neha', '2026-08-02T10:00:00+05:30', '2026-08-02T10:50:00+05:30');
  insertApt.run('apt_hist_3', tenantId, 'APT-8311', 'pat_sameer', 'doc_arjun', '2026-11-18', '11:00 AM', 15, 'SCHEDULED', 'Seasonal allergic rhinitis', 'COMPLETED', 'usr_sameer', '2026-11-18T10:30:00+05:30', '2026-11-18T11:25:00+05:30');

  insertApt.run('apt_suresh', tenantId, 'APT-9038', 'pat_suresh', 'doc_arjun', today, '10:00 AM', 15, 'SCHEDULED', 'Routine BP review', 'COMPLETED', 'usr_neha', '2026-12-03T09:30:00+05:30', '2026-12-03T10:20:00+05:30');
  claimSeedBuckets('doc_arjun', today, '10:00 AM', 15, 'apt_suresh');

  insertApt.run('apt_ananya', tenantId, 'APT-9039', 'pat_ananya', 'doc_arjun', today, '10:30 AM', 15, 'FOLLOW_UP', 'Follow-up: Persistent cough & fever', 'IN_CONSULTATION', 'usr_neha', '2026-12-03T10:15:00+05:30', '2026-12-03T10:32:00+05:30');
  claimSeedBuckets('doc_arjun', today, '10:30 AM', 15, 'apt_ananya');

  insertApt.run('apt_sameer', tenantId, 'APT-9040', 'pat_sameer', 'doc_arjun', today, '10:45 AM', 15, 'SCHEDULED', 'General consultation', 'CHECKED_IN', 'usr_sameer', '2026-12-03T09:00:00+05:30', '2026-12-03T10:36:00+05:30');
  claimSeedBuckets('doc_arjun', today, '10:45 AM', 15, 'apt_sameer');

  insertApt.run('apt_rajeshwar', tenantId, 'APT-9041', 'pat_rajeshwar', 'doc_arjun', today, 'Walk-in 10:40 AM', 15, 'WALK_IN', 'Acute chest discomfort', 'CHECKED_IN', 'usr_neha', '2026-12-03T10:40:00+05:30', '2026-12-03T10:42:00+05:30');

  insertApt.run('apt_meera', tenantId, 'APT-9042', 'pat_meera', 'doc_kavita', today, '11:15 AM', 20, 'SCHEDULED', 'Paediatric review', 'BOOKED', 'usr_neha', '2026-12-03T09:10:00+05:30', '2026-12-03T09:10:00+05:30');
  claimSeedBuckets('doc_kavita', today, '11:15 AM', 20, 'apt_meera');

  insertApt.run('apt_sameer_future', tenantId, 'APT-9055', 'pat_sameer', 'doc_rohan', '2026-12-10', '11:00 AM', 20, 'SCHEDULED', 'Knee pain assessment', 'BOOKED', 'usr_sameer', '2026-12-02T16:00:00+05:30', '2026-12-02T16:00:00+05:30');
  claimSeedBuckets('doc_rohan', '2026-12-10', '11:00 AM', 20, 'apt_sameer_future');

  // Queue entries for 2026-12-03
  const insertQueue = db.prepare(
    `INSERT INTO queue_entries (id, tenant_id, queue_date, token_number, token_seq, appointment_id, patient_id, doctor_id, check_in_time, status, emergency_priority, priority_reason, flagged_by, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertQueue.run('q_012', tenantId, today, 'T-012', 12, 'apt_suresh', 'pat_suresh', 'doc_arjun', '10:05 AM', 'COMPLETED', 0, '', null, '2026-12-03T10:20:00+05:30');
  insertQueue.run('q_013', tenantId, today, 'T-013', 13, 'apt_ananya', 'pat_ananya', 'doc_arjun', '10:25 AM', 'IN_CONSULTATION', 0, '', null, '2026-12-03T10:32:00+05:30');
  insertQueue.run('q_014', tenantId, today, 'T-014', 14, 'apt_sameer', 'pat_sameer', 'doc_arjun', '10:36 AM', 'WAITING', 0, '', null, '2026-12-03T10:36:00+05:30');
  insertQueue.run('q_015', tenantId, today, 'T-015', 15, 'apt_rajeshwar', 'pat_rajeshwar', 'doc_arjun', '10:40 AM', 'WAITING', 1, 'Acute chest discomfort', 'Neha Patil', '2026-12-03T10:42:00+05:30');

  // Encounters
  const insertEncounter = db.prepare(
    `INSERT INTO encounters (id, tenant_id, appointment_id, patient_id, doctor_id, visit_date, diagnosis, clinical_notes, outcome, follow_up_date, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertEncounter.run(
    'enc_hist_1',
    tenantId,
    'apt_hist_1',
    'pat_ananya',
    'doc_arjun',
    '2026-11-14',
    'Viral URI',
    'Mild fever 100.4°F, dry cough. Advised hydration and Paracetamol 500mg SOS.',
    'PRESCRIPTION_ISSUED',
    null,
    'COMPLETED',
    '2026-11-14T10:05:00+05:30',
    '2026-11-14T10:20:00+05:30'
  );
  insertEncounter.run(
    'enc_hist_2',
    tenantId,
    'apt_hist_2',
    'pat_ananya',
    'doc_arjun',
    '2026-08-02',
    'Annual health check',
    'BP 118/76 mmHg. Routine blood panel within normal limits.',
    'NO_PRESCRIPTION_REQUIRED',
    null,
    'COMPLETED',
    '2026-08-02T10:30:00+05:30',
    '2026-08-02T10:50:00+05:30'
  );
  insertEncounter.run(
    'enc_sameer_hist',
    tenantId,
    'apt_hist_3',
    'pat_sameer',
    'doc_arjun',
    '2026-11-18',
    'Seasonal allergic rhinitis',
    'Sneezing and clear nasal discharge x 4 days. Afebrile.',
    'PRESCRIPTION_ISSUED',
    null,
    'COMPLETED',
    '2026-11-18T11:00:00+05:30',
    '2026-11-18T11:25:00+05:30'
  );
  insertEncounter.run(
    'enc_suresh',
    tenantId,
    'apt_suresh',
    'pat_suresh',
    'doc_arjun',
    today,
    'Essential hypertension — controlled',
    'BP 126/80 mmHg. Continue regular antihypertensive therapy.',
    'PRESCRIPTION_ISSUED',
    null,
    'COMPLETED',
    '2026-12-03T10:05:00+05:30',
    '2026-12-03T10:20:00+05:30'
  );
  insertEncounter.run(
    'enc_ananya',
    tenantId,
    'apt_ananya',
    'pat_ananya',
    'doc_arjun',
    today,
    'Acute bronchitis, post-viral',
    'Persistent dry cough for 5 days, afebrile today (98.4°F). Chest clear on auscultation, SpO2 99% on room air.',
    'PRESCRIPTION_ISSUED',
    '2026-12-10',
    'DRAFT',
    '2026-12-03T10:32:00+05:30',
    '2026-12-03T10:35:00+05:30'
  );

  // Prescriptions
  const insertRx = db.prepare(
    `INSERT INTO prescriptions (id, tenant_id, rx_number, encounter_id, patient_id, doctor_id, version, status, medications_json, amendment_reason, released_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertRxVer = db.prepare(
    `INSERT INTO prescription_versions (id, prescription_id, tenant_id, version, medications_json, diagnosis_snapshot, amended_by, reason, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const sameerMeds = JSON.stringify([
    { medicine: 'Tab. Cetirizine 10 mg', dosage: '0-0-1 at night', duration: '7 days' },
    { medicine: 'Fluticasone nasal spray', dosage: '1 spray each nostril OD', duration: '14 days' },
  ]);
  insertRx.run('rx_0988', tenantId, 'RX-2026-0988', 'enc_sameer_hist', 'pat_sameer', 'doc_arjun', 1, 'RELEASED', sameerMeds, '', '2026-11-18T11:25:00+05:30', '2026-11-18T11:25:00+05:30');
  insertRxVer.run('rxv_0988_1', 'rx_0988', tenantId, 1, sameerMeds, 'Seasonal allergic rhinitis', 'Dr. Arjun Mehta', 'Initial release', '2026-11-18T11:25:00+05:30');

  const sureshMedsV1 = JSON.stringify([{ medicine: 'Tab. Amlodipine 5 mg', dosage: '1-0-0 morning', duration: '15 days' }]);
  const sureshMedsV2 = JSON.stringify([{ medicine: 'Tab. Amlodipine 5 mg', dosage: '1-0-0 morning', duration: '30 days' }]);
  insertRx.run('rx_1041', tenantId, 'RX-1041', 'enc_suresh', 'pat_suresh', 'doc_arjun', 2, 'AMENDED', sureshMedsV2, 'Dosage duration updated', '2026-12-03T10:18:00+05:30', '2026-12-03T10:18:00+05:30');
  insertRxVer.run('rxv_1041_1', 'rx_1041', tenantId, 1, sureshMedsV1, 'Essential hypertension — controlled', 'Dr. Arjun Mehta', 'Initial release', '2026-12-03T10:15:00+05:30');
  insertRxVer.run('rxv_1041_2', 'rx_1041', tenantId, 2, sureshMedsV2, 'Essential hypertension — controlled', 'Dr. Arjun Mehta', 'Dosage duration updated', '2026-12-03T10:18:00+05:30');

  const ananyaDraftMeds = JSON.stringify([
    { medicine: 'Tab. Azithromycin 500 mg', dosage: '1-0-0 after food', duration: '3 days' },
    { medicine: 'Syp. Dextromethorphan 10ml', dosage: '0-0-1 at bedtime', duration: '5 days' },
  ]);
  insertRx.run('rx_1043', tenantId, 'RX-1043', 'enc_ananya', 'pat_ananya', 'doc_arjun', 1, 'DRAFT', ananyaDraftMeds, '', null, '2026-12-03T10:35:00+05:30');

  // Bills & Payments
  const insertBill = db.prepare(
    `INSERT INTO bills (id, tenant_id, bill_number, encounter_id, appointment_id, patient_id, doctor_id, line_items_json, subtotal, adjustment, total_amount, paid_amount, balance_due, status, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertBill.run(
    'bill_0891',
    tenantId,
    'BILL-2026-0891',
    'enc_ananya',
    'apt_ananya',
    'pat_ananya',
    'doc_arjun',
    JSON.stringify([
      { label: 'General Medicine consultation', code: 'CONSULT-GEN', amount: 500 },
      { label: '12-lead ECG screening (SRV-ECG-01)', code: 'SRV-ECG-01', amount: 350 },
    ]),
    850,
    0,
    850,
    0,
    850,
    'UNPAID',
    'usr_neha',
    '2026-12-03T10:35:00+05:30',
    '2026-12-03T10:35:00+05:30'
  );
  insertBill.run(
    'bill_0890',
    tenantId,
    'BILL-2026-0890',
    null,
    'apt_sameer',
    'pat_sameer',
    'doc_arjun',
    JSON.stringify([{ label: 'General Medicine consultation', code: 'CONSULT-GEN', amount: 500 }]),
    500,
    0,
    500,
    500,
    0,
    'PAID',
    'usr_neha',
    '2026-12-03T10:36:00+05:30',
    '2026-12-03T10:37:00+05:30'
  );

  db.prepare(
    `INSERT INTO payments (id, tenant_id, receipt_number, bill_id, amount, method, reference_note, recorded_by, recorded_by_name, idempotency_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`
  ).run('pay_0890', tenantId, 'RCP-2026-0890', 'bill_0890', 500, 'Cash (at desk)', 'Desk receipt', 'usr_neha', 'Neha Patil', '2026-12-03T10:37:00+05:30');

  // Audit Events
  const insertAudit = db.prepare(
    `INSERT INTO audit_events (id, tenant_id, correlation_id, category, actor_user_id, actor_name, actor_role, action, target_type, target_id, summary, reason, outcome, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertAudit.run('aud_1', tenantId, 'corr-001', 'Queue & scheduling', 'usr_neha', 'Neha Patil (Receptionist)', 'RECEPTIONIST', 'queue.priority_flag', 'queue_entry', 'T-015', 'Token #T-015', 'Reason: Acute chest discomfort', 'SUCCESS', '2026-12-03T10:42:00+05:30');
  insertAudit.run('aud_2', tenantId, 'corr-002', 'Clinical', 'usr_arjun', 'Dr. Arjun Mehta (Doctor)', 'DOCTOR', 'prescription.amend', 'prescription', 'RX-1041', 'RX-1041 (v1 → v2)', 'Dosage duration updated', 'SUCCESS', '2026-12-03T10:18:00+05:30');
  insertAudit.run('aud_3', tenantId, 'corr-003', 'Authentication', null, 'Unknown (IP 103.24.xx.12)', null, 'auth.login_failure', 'user', 'unknown', 'Invalid credentials • Rate limit counter 2/5', 'Invalid credentials', 'DENIED', '2026-12-03T09:51:00+05:30');
  insertAudit.run('aud_4', tenantId, 'corr-004', 'Access control', 'usr_riya', 'Riya Sharma (Admin)', 'ADMIN', 'staff.deactivate', 'user', 'usr_vikram', 'Vikram Kulkarni • Session revoked', 'Offboarding', 'SUCCESS', '2026-12-02T18:15:00+05:30');

  // Notifications
  const insertNotif = db.prepare(
    `INSERT INTO notifications (id, tenant_id, user_id, event_type, title, message, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
  );
  insertNotif.run('not_1', tenantId, 'usr_sameer', 'queue_update', 'Queue Token #T-014 Active', 'You are checked in for Dr. Arjun Mehta (Room 204). 1 patient ahead.', '2026-12-03T10:36:00+05:30');
  insertNotif.run('not_2', tenantId, 'usr_arjun', 'emergency_flag', 'Emergency Priority Flagged: #T-015', 'Rajeshwar Rao flagged by Neha Patil — Acute chest discomfort.', '2026-12-03T10:42:00+05:30');
}
