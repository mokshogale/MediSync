# MediSync — Security Specification

## Authentication & Credentials
- **Password Hashing**: `crypto.scryptSync` with 16-byte random salt per password and 64-byte derived key, verified via `crypto.timingSafeEqual`. Minimum password length: 8 characters.
- **Session Tokens**: 32-byte cryptographically random opaque tokens (`base64url`), stored only as `HMAC-SHA256(token, SESSION_SECRET)` in `sessions`. Raw tokens are never persisted in DB or logs.
- **Session Lifecycle**: 12-hour TTL, single-token revocation on `/auth/logout`, full-user revocation on staff deactivation or password reset.
- **Role Preview Removed**: There is no public demo-session endpoint or UI; all role workspaces require password authentication and server-side RBAC.
- **Initial Admin Provisioning**: `INITIAL_ADMIN_PASSWORD` is applied only when the seeded admin account has no password hash. It is never a shared default and never overwrites an existing password.
- **Reset Token Preview**: `previewResetToken` is available only outside production; production never returns password-reset tokens in API responses.

## Authorization & Tenant Isolation
- **Tenant Context**: Derived strictly from verified `sessions.tenant_id` joined with `users.tenant_id`. Client-supplied `tenantId` is ignored on all authenticated routes.
- **Role-Based Access Control (RBAC)**: Enforced via `requireRoles(...)` middleware on every protected endpoint. Unauthorized attempts emit a `permission.denied` audit event and return `403`.
- **Object-Level Authorization**:
  - `PATIENT` queries/actions strictly enforce `patient_id = req.auth.patientId`.
  - `DOCTOR` queries/actions strictly enforce `doctor_id = req.auth.doctorId`.
  - `RECEPTIONIST` has no access to clinical prescription PDFs (`403`).
  - `DOCTOR` has no access to bills or payment receipts (`403`).

## HTTP & Input Protections
- **Security Headers**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-XSS-Protection: 0`, `Permissions-Policy`, `Cache-Control: no-store` on `/api/*` responses, and `Strict-Transport-Security` in production.
- **CORS**: Configurable `CORS_ORIGIN` allowlist with safe same-origin default.
- **Body Size Limit**: `express.json({ limit: '1mb' })`.
- **SQL Injection Prevention**: 100% parameterized prepared statements (`db.prepare(...).get/all/run(...)`). Zero string interpolation of user input into SQL.
- **Rate Limiting**: Sliding/fixed-window limiter with periodic expired-bucket pruning on `/auth/login`, `/auth/register`, `/auth/forgot-password`, `/auth/reset-password`, and `/appointments` creation/reschedule.

## Data Exposure & Logging Rules
- **Never expose or log**: `password`, `password_hash`, `token`, `token_hash`, `SESSION_SECRET`, `GEMINI_API_KEY`, or full clinical note text in general application logs.
- **Error Responses**: Never return stack traces, SQL errors, or internal file paths in HTTP responses.
- **Audit Log Protection**: Audit events are append-only (`INSERT` only; no update/delete endpoints). Reading `/admin/audit-logs` itself emits an audit event.
