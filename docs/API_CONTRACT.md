# MediSync — API Contract (`/api/v1`)

All authenticated endpoints require `Authorization: Bearer <token>`. Tenant context is always derived from the verified session.

## Health
- `GET /api/health` — Public. Returns `{ status: "ok", service: "medisync-api", db: "connected" }`.

## 1. Auth & Onboarding
- `POST /api/v1/auth/login` — Public (Rate limited). Req: `{ email, password, tenantId? }`. Res `200`: `{ token, expiresAt, user, tenant }`. Errors: `400 VALIDATION_ERROR`, `401 INVALID_CREDENTIALS`, `429 RATE_LIMITED`.
- `POST /api/v1/auth/demo-session` — Public when demo login enabled (Rate limited). Req: `{ email, tenantId? }`. Res `200`: `{ token, expiresAt, user, tenant }`. Errors: `403 FORBIDDEN`, `401 INVALID_CREDENTIALS`.
- `POST /api/v1/auth/register` — Public (Rate limited). Req: `{ fullName, email, phone, age?, gender?, password, tenantId? }`. Res `201`: `{ token, expiresAt, user, tenant }`. Errors: `400 VALIDATION_ERROR`, `409 DUPLICATE_EMAIL`.
- `POST /api/v1/auth/forgot-password` — Public (Rate limited). Req: `{ email, tenantId? }`. Res `200`: `{ message, previewResetToken? }`. Non-enumerating.
- `POST /api/v1/auth/reset-password` — Public (Rate limited). Req: `{ token, newPassword }`. Res `200`: `{ message }`. Errors: `400 VALIDATION_ERROR | INVALID_RESET_TOKEN`.
- `POST /api/v1/auth/logout` — Auth: Any role. Res `200`: `{ ok: true }`.
- `GET /api/v1/auth/me` — Auth: Any role. Res `200`: `{ user, tenant, patientProfile, unreadNotifications }`.
- `GET /api/v1/patient/profile` — Auth: `PATIENT` (own profile). Res `200`: `{ profile }`.
- `PATCH /api/v1/patient/profile` — Auth: `PATIENT` (own profile). Req: any of `{ fullName?, phone?, age?, gender?, address?, emergencyContact? }`. Protected identity, tenant, role, and allergy fields cannot be changed. Res `200`: `{ profile }`. Errors: `400 VALIDATION_ERROR`, `404 NOT_FOUND`.

## 2. Notifications
- `GET /api/v1/notifications` — Auth: Any role (own notifications). Res `200`: `{ items }`.
- `PATCH /api/v1/notifications/:id/read` — Auth: Any role (own notification). Res `200`: `{ ok: true }`. Errors: `404 NOT_FOUND`.

## 3. Admin, Staff, Departments, Reports & Audit
- `GET /api/v1/admin/dashboard?range=today|7d|month` — Auth: `ADMIN`. Res `200`: `{ range, kpis, doctorWorkload, exceptions }`.
- `GET /api/v1/admin/staff?q=&role=&page=&limit=` — Auth: `ADMIN`. Res `200`: `{ items, counts, pagination }`.
- `POST /api/v1/admin/staff` — Auth: `ADMIN`. Req: `{ fullName, email, role: "DOCTOR"|"RECEPTIONIST", departmentId?, roomNumber?, consultationFee? }`. Res `201`: `{ id, doctorId, email, fullName, role, status }`. Errors: `400`, `409 DUPLICATE_EMAIL`.
- `PATCH /api/v1/admin/staff/:id` — Auth: `ADMIN`. Req: `{ status?: "ACTIVE"|"DEACTIVATED", consultationFee?, roomNumber? }`. Res `200`: `{ ok: true }`. Errors: `400`, `404`.
- `GET /api/v1/admin/departments` — Auth: `ADMIN`, `RECEPTIONIST`, `PATIENT`. Res `200`: `{ departments, serviceFees }`.
- `POST /api/v1/admin/departments` — Auth: `ADMIN`. Req: `{ name, description?, baseFee, slotDurationMin?, bufferMin? }`. Res `201`: `{ id, name, baseFee }`.
- `PATCH /api/v1/admin/departments/:id` — Auth: `ADMIN`. Req: `{ baseFee, slotDurationMin?, bufferMin? }`. Res `200`: `{ ok: true }`.
- `GET /api/v1/admin/reports` — Auth: `ADMIN`. Res `200`: `{ monthlyRevenue, paidBillsCount, busiestDay, checkInAdoptionPct, noShowPct, appointmentsPerDoctor, generatedAt, timezone }`.
- `GET /api/v1/admin/audit-logs?q=&category=&page=&limit=` — Auth: `ADMIN`. Res `200`: `{ items, pagination }`.

## 4. Doctor Discovery & Appointments
- `GET /api/v1/doctors?date=YYYY-MM-DD&department=&specialization=` — Auth: Any role. Res `200`: `{ date, doctors }`.
- `GET /api/v1/appointments?page=&limit=&status=` — Auth: Any role (scoped by patient/doctor for `PATIENT`/`DOCTOR`). Res `200`: `{ items, pagination }`.
- `POST /api/v1/appointments` — Auth: `PATIENT`, `RECEPTIONIST`, `ADMIN`, `DOCTOR` (Rate limited). Req: `{ patientId?, doctorId, aptDate, slotTime, visitType?, reason?, idempotencyKey? }`. Res `201` (or `200` deduplicated): `{ appointment, deduplicated? }`. Errors: `400`, `404`, `409 SLOT_CONFLICT`.
- `PATCH /api/v1/appointments/:id/reschedule` — Auth: `PATIENT` (own), `RECEPTIONIST`, `ADMIN` (Rate limited). Req: `{ aptDate, slotTime }`. Res `200`: `{ ok: true, apt_date, slot_time }`. Errors: `400`, `403`, `404`, `409 SLOT_CONFLICT`.
- `PATCH /api/v1/appointments/:id/cancel` — Auth: `PATIENT` (own), `DOCTOR` (own), `RECEPTIONIST`, `ADMIN`. Req: `{ reason? }`. Res `200`: `{ ok: true, idempotent? }`.
- `PATCH /api/v1/appointments/:id/no-show` — Auth: `DOCTOR` (own), `RECEPTIONIST`, `ADMIN`. Req: `{ reason? }`. Res `200`: `{ ok: true, idempotent? }`. Errors: `400 INVALID_STATUS`, `403 FORBIDDEN`, `404 NOT_FOUND`.

## 5. Patients
- `GET /api/v1/patients?q=&page=&limit=` — Auth: `RECEPTIONIST`, `ADMIN`, `DOCTOR`. Res `200`: `{ items, total, pagination }`.
- `POST /api/v1/patients` — Auth: `RECEPTIONIST`, `ADMIN`. Req: `{ fullName, phone, age, gender, address?, emergencyContact?, confirmDuplicate? }`. Res `201`: `{ patient }`. Errors: `400`, `409 POSSIBLE_DUPLICATE`.

## 6. Queue & Check-in
- `GET /api/v1/queue?doctorId=` — Auth: Any role (`PATIENT` receives `{ myEntry, aheadCount, approximateWaitMin }`; staff receive `{ items, bookedToday, nextTokenNumber }`).
- `POST /api/v1/queue/check-in` — Auth: `RECEPTIONIST`, `ADMIN`. Req: `{ appointmentId }` OR `{ patientId, doctorId, reason? }`. Res `201` (or `200` idempotent): `{ queueEntry, idempotent? }`.
- `PATCH /api/v1/queue/:id/status` — Auth: `DOCTOR` (own), `RECEPTIONIST`, `ADMIN`. Req: `{ status: "WAITING"|"IN_CONSULTATION"|"COMPLETED" }`. Res `200`: `{ ok: true }`.
- `PATCH /api/v1/queue/:id/priority` — Auth: `RECEPTIONIST`, `DOCTOR` (own), `ADMIN`. Req: `{ emergencyPriority: boolean, reason }`. Res `200`: `{ ok: true }`.

## 7. Encounters, Prescriptions & Patient Portal
- `GET /api/v1/encounters/workspace?appointmentId=&patientId=` — Auth: `DOCTOR`. Res `200`: `{ activeConsultation }`.
- `POST /api/v1/encounters/save` — Auth: `DOCTOR`. Req: `{ appointmentId, diagnosis, clinicalNotes, medications, release?, scheduleFollowUp?, followUpDate?, amendmentReason? }`. Res `200`: `{ ok: true, encounterId, prescription }`.
- `GET /api/v1/prescriptions/:id/pdf` — Auth: `DOCTOR`, `PATIENT` (own released/amended only). Res `200` `application/pdf`.
- `GET /api/v1/patient/portal` — Auth: `PATIENT`. Res `200`: `{ prescriptions, bills }`.

## 8. Billing & Manual Receipts
- `GET /api/v1/bills?page=&limit=` — Auth: `RECEPTIONIST`, `ADMIN`, `PATIENT` (own only). Res `200`: `{ items, pagination }`.
- `POST /api/v1/bills` — Auth: `RECEPTIONIST`, `ADMIN`. Req: `{ patientId, doctorId, lineItems: [{ label, code?, amount }], adjustment?, encounterId?, appointmentId? }`. Res `201`: `{ id, bill_number, total_amount }`.
- `POST /api/v1/bills/:id/payments` — Auth: `RECEPTIONIST`, `ADMIN`. Req: `{ amount?, method?, referenceNote?, idempotencyKey? }`. Res `201` (or `200` deduplicated): `{ payment, deduplicated? }`.
- `POST /api/v1/bills/:id/void` — Auth: `RECEPTIONIST`, `ADMIN`. Req: `{ reason }` (required). Res `200`: `{ ok: true, idempotent? }`. Errors: `400 VALIDATION_ERROR`, `404 NOT_FOUND`.
- `GET /api/v1/bills/:id/receipt.pdf` — Auth: `RECEPTIONIST`, `ADMIN`, `PATIENT` (own only). Res `200` `application/pdf`.
