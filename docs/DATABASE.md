# MediSync — Database Design (`node:sqlite`)

All tables live in `medisync.db` (`PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;`). Every tenant-owned table carries `tenant_id`.

## Entities & Key Indexes
1. **`tenants`**: `id (PK)`, `name`, `city`, `timezone`, `currency`, `status`, `created_at`
2. **`counters`**: `(tenant_id, counter_key) PK`, `value` — Atomic sequence generator for `patient_code`, `apt_ref`, `rx_num`, `bill_num`, `receipt_num`, `queue_token:<date>`.
3. **`users`**: `id (PK)`, `tenant_id`, `email`, `full_name`, `role ('ADMIN'|'DOCTOR'|'RECEPTIONIST'|'PATIENT')`, `password_hash`, `status ('ACTIVE'|'DEACTIVATED')`, `department_label`, `patient_id`, `doctor_id`, `created_at`.
   - Unique index: `idx_users_tenant_email (tenant_id, email)`
4. **`sessions`**: `token_hash (PK)`, `user_id`, `tenant_id`, `role`, `expires_at`, `revoked`, `created_at`.
   - Index: `idx_sessions_user (tenant_id, user_id)`
5. **`password_resets`**: `id (PK)`, `tenant_id`, `user_id`, `token_hash`, `expires_at`, `used`, `created_at`.
   - Index: `idx_password_resets_token (token_hash)`
6. **`departments`**: `id (PK)`, `tenant_id`, `name`, `description`, `base_fee`, `slot_duration_min`, `buffer_min`, `status`, `updated_at`.
7. **`service_fees`**: `id (PK)`, `tenant_id`, `code`, `name`, `effective_from`, `fee`, `status`, `updated_at`.
   - Unique index: `idx_service_fees_tenant_code (tenant_id, code)`
8. **`doctors`**: `id (PK)`, `tenant_id`, `user_id`, `full_name`, `email`, `department_id`, `department_name`, `specialization`, `qualification`, `experience_years`, `room_number`, `consultation_fee`, `avatar_url`, `session_status`, `status`, `slots_json`.
   - Index: `idx_doctors_tenant_status (tenant_id, status)`
9. **`patients`**: `id (PK)`, `tenant_id`, `patient_code`, `full_name`, `phone`, `age`, `gender`, `address`, `emergency_contact`, `allergies`, `created_at`.
   - Unique index: `idx_patients_tenant_code (tenant_id, patient_code)`
10. **`appointments`**: `id (PK)`, `tenant_id`, `apt_ref`, `patient_id`, `doctor_id`, `apt_date`, `slot_time`, `duration_min`, `visit_type`, `reason`, `status`, `idempotency_key`, `created_by`, `created_at`, `updated_at`.
    - Unique partial index: `idx_apt_idempotency (tenant_id, idempotency_key) WHERE idempotency_key IS NOT NULL`
    - Index: `idx_apt_tenant_date (tenant_id, apt_date, doctor_id)`
11. **`slot_buckets`**: `id (PK)`, `tenant_id`, `doctor_id`, `slot_key`, `appointment_id`, `created_at`.
    - Unique index: `idx_slot_buckets_unique (tenant_id, doctor_id, slot_key)` — Enforces zero double-booking at DB level.
12. **`queue_entries`**: `id (PK)`, `tenant_id`, `queue_date`, `token_number`, `token_seq`, `appointment_id`, `patient_id`, `doctor_id`, `check_in_time`, `status`, `emergency_priority`, `priority_reason`, `flagged_by`, `updated_at`.
    - Unique index: `idx_queue_daily_token (tenant_id, queue_date, token_number)`
    - Unique partial index: `idx_queue_active_apt (tenant_id, appointment_id) WHERE status != 'CANCELLED'`
13. **`encounters`**: `id (PK)`, `tenant_id`, `appointment_id`, `patient_id`, `doctor_id`, `visit_date`, `diagnosis`, `clinical_notes`, `outcome`, `follow_up_date`, `status`, `created_at`, `updated_at`.
14. **`prescriptions`** & **`prescription_versions`**: Immutable amendment history preserving every released version with `amended_by`, `reason`, `diagnosis_snapshot`, `medications_json`.
15. **`bills`** & **`payments`**:
    - Unique index: `idx_bills_tenant_num (tenant_id, bill_number)`
    - Unique partial index: `idx_payments_idemp (tenant_id, idempotency_key) WHERE idempotency_key IS NOT NULL`
16. **`audit_events`**: Append-only audit log with `correlation_id`, `category`, `actor_user_id`, `actor_role`, `action`, `target_type`, `target_id`, `summary`, `reason`, `outcome`, `created_at`.
17. **`notifications`**: User-scoped notifications (`tenant_id`, `user_id`, `event_type`, `title`, `message`, `is_read`, `created_at`).

## Soft Deletion & Audit Strategy
- Staff and departments use status deactivation (`DEACTIVATED` / `INACTIVE`) rather than hard deletion so historical encounters, bills, and audit attribution remain intact.
- Prescriptions and clinical encounters preserve prior released versions in `prescription_versions`.
- `audit_events` and `payments` are append-only.
