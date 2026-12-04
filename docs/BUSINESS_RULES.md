# MediSync — Business Rules

All rules below are enforced server-side in Services and Database Constraints.

## Authentication & Staff Lifecycle
- **BR-001**: Only `ACTIVE` users within an `ACTIVE` tenant may authenticate or retain an active session.
- **BR-002**: Staff deactivation (`DEACTIVATED`) immediately revokes all active sessions for that user while retaining historical audit, encounter, prescription, and billing attribution.
- **BR-003**: Admins cannot deactivate their own active account, and staff roles cannot be self-escalated (`POST /admin/staff` only invites `DOCTOR` or `RECEPTIONIST`; `PATCH /admin/staff/:id` cannot alter `role` or `tenant_id`).
- **BR-004**: Password reset tokens are single-use, expire after 15 minutes, and revoke all existing sessions for that user upon reset completion.

## Patient Identity & Access Isolation
- **BR-005**: Every patient receives an immutable, tenant-unique Patient ID (`MS-YYYY-NNNN`) generated atomically.
- **BR-006**: Patient registration checks normalized 10-digit phone numbers within the tenant for potential duplicates and returns `409 POSSIBLE_DUPLICATE` unless explicitly confirmed (`confirmDuplicate: true`).
- **BR-007**: Patients can view and modify only their own appointments, released prescriptions, bills, and notifications (`patient_id === req.auth.patientId`). Cross-patient access attempts return `403` and are audit-logged.

## Scheduling & Conflict Prevention
- **BR-008**: Inactive doctors or doctors with `session_status === 'ON_LEAVE'` cannot be booked.
- **BR-009**: Two active appointments for the same doctor and overlapping time window cannot commit concurrently. Conflict prevention is enforced at the database unique-index boundary (`slot_buckets(tenant_id, doctor_id, slot_key)`), returning `409 SLOT_CONFLICT`.
- **BR-010**: Rescheduling claims the new slot buckets atomically *before* releasing the old buckets; if the new slot conflicts, the original appointment remains untouched. Only `BOOKED` appointments can be rescheduled.
- **BR-011**: Appointment cancellation is idempotent; cancelling releases `slot_buckets` and cancels any active `queue_entries` row. `COMPLETED` appointments cannot be cancelled.

## Queue & Emergency Priority
- **BR-012**: Checking in an already checked-in appointment is idempotent and returns the existing active queue entry without allocating a second token.
- **BR-013**: Queue tokens (`T-NNN`) are unique per `(tenant_id, queue_date, token_number)` and generated atomically.
- **BR-014**: Flagging emergency priority (`emergencyPriority: true`) requires a non-empty clinical/operational `reason` and is audit-logged with actor and reason.

## Clinical Encounters & Prescriptions
- **BR-015**: Only the assigned doctor may view the consultation workspace or save/release encounters for an appointment.
- **BR-016**: Releasing a consultation requires a non-empty primary `diagnosis`.
- **BR-017**: Patients cannot access `DRAFT` prescriptions; only `RELEASED` or `AMENDED` prescriptions are visible and downloadable.
- **BR-018**: Modifying an already `RELEASED` or `AMENDED` prescription requires a mandatory `amendmentReason`, increments `version`, and appends an immutable snapshot to `prescription_versions`.
- **BR-019**: Releasing a consultation marks the appointment and queue entry `COMPLETED`, auto-generates an `UNPAID` consultation bill if none exists yet, and (if `scheduleFollowUp` is requested with a valid slot/date) can link follow-up metadata.

## Billing & Manual Payments
- **BR-020**: Bill line-item amounts must be non-negative finite numbers; `subtotal`, `total_amount`, and `balance_due` are always calculated server-side.
- **BR-021**: Patients and doctors referenced in a bill must belong to the authenticated tenant.
- **BR-022**: Doctors have no access to billing or receipt endpoints (`403 FORBIDDEN`).
- **BR-023**: MediSync MVP records manual payments only (Cash, UPI/QR confirmed at desk, Card POS at desk, Bank Transfer) — no online payment gateway transaction is ever initiated.
- **BR-024**: Payment amount must be `> 0` and `<= balance_due`. `VOID` bills cannot accept payments. Duplicate submissions with the same `idempotencyKey` return the existing payment/receipt without double-charging.
