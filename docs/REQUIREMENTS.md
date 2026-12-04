# MediSync — Backend Requirements

Derived from `public/assets/aistudio/MediSync_Product_Requirements_Document_cf1c53b1.pdf` and aligned with existing frontend contracts.

## Authentication & Onboarding
- **REQ-001** (FR-AUTH-01, FR-AUTH-02) | Priority: P0 | Status: Implemented (Hardening)
  - Users sign in via email/password (`scrypt` salted hash verification). Invalid credentials return generic 401 without account enumeration.
- **REQ-002** (FR-AUTH-03) | Priority: P0 | Status: Implemented (Hardening)
  - Server-side RBAC and tenant/object-level authorization on every protected route (401 unauthenticated, 403 unauthorized).
- **REQ-003** (FR-AUTH-04, FR-AUTH-05) | Priority: P0 | Status: Implemented (Hardening)
  - Logout invalidates active session; single-use, 15-min expiring password reset tokens revoke all prior sessions on completion.
- **REQ-004** (FR-AUTH-06, FR-AUTH-08) | Priority: P0 | Status: Implemented (Hardening)
  - Audit login success/failure/reset/logout events; rate-limit auth, reset, and booking endpoints.
- **REQ-005** (FR-AUTH-07) | Priority: P0 | Status: Implemented (Hardening)
  - Admin invites, activates, and deactivates staff; deactivation revokes active sessions immediately while preserving historical attribution.
- **REQ-006** (FR-AUTH-09) | Priority: P1 | Status: Implemented (Hardening)
  - Patient self-registration creates Patient + User atomically with unique Patient ID and duplicate email check.

## User Profile & Patient Identity
- **REQ-007** (FR-USER-02, FR-USER-03, FR-USER-04) | Priority: P0/P1 | Status: Implemented (Hardening)
  - Atomic unique `MS-YYYY-NNNN` Patient ID per tenant, paginated search by name/phone/Patient ID, and duplicate phone detection (`409 POSSIBLE_DUPLICATE`) unless confirmed.
- **REQ-008** (FR-USER-05) | Priority: P0 | Status: Implemented
  - Patients can read and update permitted fields on their own profile; protected identity, tenant, role, and allergy fields are rejected and updates are audited.

## Doctor Discovery & Appointment Scheduling
- **REQ-009** (FR-DISC-01, FR-DISC-02) | Priority: P0 | Status: Implemented (Hardening)
  - Browse active doctors by department/specialization with real-time slot availability excluding claimed buckets and `ON_LEAVE` doctors.
- **REQ-010** (FR-APT-01, FR-APT-02, FR-APT-03, FR-APT-08) | Priority: P0 | Status: Hardening
  - Receptionist/Doctor/Patient booking with database-level unique `slot_buckets` claim, multi-bucket overlap support for duration+buffer, `409 SLOT_CONFLICT`, and idempotency key deduplication.
- **REQ-011** (FR-APT-04, FR-APT-05, FR-APT-06, FR-APT-07, FR-APT-09) | Priority: P0 | Status: Implemented (Hardening)
  - Atomic reschedule (claim new slot before releasing old), idempotent cancellation and no-show transitions, slot/queue cleanup, audit, notifications, and role-scoped access.

## Check-In & Queue Management
- **REQ-012** (FR-QUEUE-01, FR-QUEUE-02, FR-QUEUE-03, FR-QUEUE-04, FR-QUEUE-05, FR-QUEUE-06) | Priority: P0/P1 | Status: Implemented (Hardening)
  - Idempotent appointment check-in and walk-in check-in, atomic daily `T-NNN` token generation, doctor/receptionist queue views, patient live token + approximate wait estimate, status transitions, and mandatory-reason emergency priority flagging.

## Consultation, Clinical Records & Prescriptions
- **REQ-013** (FR-CLIN-01, FR-CLIN-02, FR-CLIN-03, FR-CLIN-05, FR-CLIN-06, FR-CLIN-07, FR-CLIN-08) | Priority: P0/P1 | Status: Hardening
  - Doctor workspace with patient timeline, draft/release encounter save, immutable prescription version snapshots on amendment (mandatory reason), follow-up appointment scheduling option, and strict patient isolation.
- **REQ-014** (FR-CLIN-04) | Priority: P0 | Status: Implemented (Hardening)
  - Downloadable PDF for released/amended prescriptions, restricted to assigned/tenant doctors and owning patient only.

## Billing & Manual Receipts
- **REQ-015** (FR-BILL-01, FR-BILL-02, FR-BILL-03, FR-BILL-04, FR-BILL-06) | Priority: P0 | Status: Implemented (Hardening)
  - Server-side subtotal/balance calculation, manual payment recording with idempotency key and atomic receipt number, reasoned bill void with audit, printable PDF receipts, strict role isolation (no doctor billing access), and zero online payment processing.

## Notifications, Admin & Audit
- **REQ-016** (FR-NOT-01, FR-NOT-02) | Priority: P1 | Status: Implemented (Hardening)
  - User-scoped in-app notification centre for booking and prescription release events.
- **REQ-017** (FR-ADM-01, FR-ADM-02, FR-ADM-03, FR-ADM-04, FR-ADM-05) | Priority: P0/P1 | Status: Hardening
  - Admin operational dashboard, staff/department/fee management, reconciled operational reports (removing hardcoded mock offsets), and paginated tamper-evident audit logs (with audit-read logging).
