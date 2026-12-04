# MediSync — Testing Strategy

## Test Runner & Isolation
- Uses Node.js v24 built-in `node:test` and `node:assert/strict` (zero extra test framework dependencies).
- Integration tests run against an isolated temporary SQLite database (`MEDISYNC_DB_PATH` in temp dir per test suite) and start the Express app via `createApp()` on an ephemeral port (`0`), ensuring `medisync.db` in the repo is never mutated by automated tests.

## Priority Coverage Matrix (Aligned with PRD Appendix A)
1. **Authentication & Session Lifecycle**:
   - Password registration (`201`), duplicate email (`409`), login (`200`), wrong password (`401` non-enumerating).
   - Logout revokes session (`401` on subsequent call); password reset single-use token revokes prior sessions; expired/reused reset tokens rejected (`400`).
   - Deactivated staff immediately loses session access (`401`).
   - Rate limiting triggers `429 RATE_LIMITED`.
2. **Authorization, RBAC & Tenant/Object Isolation**:
   - Unauthenticated access returns `401`.
   - Cross-role violations (Patient calling `/admin/*` or `/bills` POST, Doctor calling `/bills`, Receptionist calling `/prescriptions/:id/pdf` or `/encounters/workspace`) return `403`.
   - Cross-patient isolation (`AT-06`): Patient A cannot view/cancel/reschedule Patient B's appointment, prescription PDF, or receipt PDF.
   - Cross-tenant isolation: Users in `sahyadri-pune` cannot access or bill patients/doctors in `arogya-nashik`.
3. **Appointment Conflict Prevention & Lifecycle**:
   - Concurrent `Promise.all` booking for same `(doctor, date, slot)` (`AT-05`): exactly 1 succeeds (`201`), other receives `409 SLOT_CONFLICT`.
   - Multi-bucket overlap prevention when department duration+buffer spans overlapping times.
   - Idempotency key deduplication returns existing appointment without duplicate booking.
   - Reschedule atomic rollback on conflict leaves original booking intact; idempotent cancellation releases buckets.
4. **Patient Registry, Queue & Idempotency**:
   - Duplicate phone check returns `409 POSSIBLE_DUPLICATE`; `confirmDuplicate: true` allows intentional creation with unique `MS-YYYY-NNNN`.
   - Double check-in (`AT-07`) is idempotent and yields a single active queue token.
   - Emergency priority without reason rejected (`400`).
5. **Consultation, Prescription Versioning & Billing**:
   - Release requires diagnosis; amending released prescription without reason fails (`400`), with reason increments version and preserves history (`AT-10`).
   - Negative bill line item returns clean `400 VALIDATION_ERROR` (never unhandled 500).
   - Payment idempotency key prevents double payment (`AT-12`); overpayment rejected (`400`).
   - Prescription & receipt PDF endpoints return valid `%PDF-` binary buffers.
