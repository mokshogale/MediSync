# PROJECT MEMORY

## Current State
- **Backend status**: Modularized Express + TypeScript REST API (`/api/v1`) running on Node v24 + `node:sqlite` (`medisync.db`).
- **Current module**: Complete; backend modules are in `backend/` and the root entrypoint works.
- **Current phase**: Phase 1 — MVP Production Hardening.
- The public quick-role preview has been removed. The seeded admin password is provisioned once from the private `INITIAL_ADMIN_PASSWORD` environment variable.

## Completed
- `/docs` AI context system (14 files) created and synchronized.
- Core infrastructure: `backend/config/env.ts`, `backend/config/logger.ts` (with PII/secret redaction), `backend/constants/index.ts`, `backend/utils/errors.ts`, `backend/utils/dates.ts`, and `backend/middlewares/`.
- Modules implemented (`validators` -> `repositories` -> `services` -> `controllers` -> `routes`):
  - Auth & Onboarding (`/api/v1/auth/*`)
  - Notifications (`/api/v1/notifications/*`)
  - Admin Dashboard, Staff, Departments, Reconciled Reports & Audited Audit Logs (`/api/v1/admin/*`)
  - Doctor Discovery & Conflict-Safe Appointments (`/api/v1/doctors`, `/api/v1/appointments/*`)
  - Patient Registry & Duplicate Detection (`/api/v1/patients/*`)
  - Check-in, Daily Token Queue & Emergency Priority (`/api/v1/queue/*`)
  - Clinical Encounters, Versioned Prescriptions, Patient Portal & PDFs (`/api/v1/encounters/*`, `/api/v1/prescriptions/:id/pdf`, `/api/v1/patient/portal`)
  - Server-Calculated Billing, Manual Payments & Receipt PDFs (`/api/v1/bills/*`)
  - Patient self-service profile updates, audited appointment no-show transitions, and reasoned bill voids.
- Automated unit & integration tests in `tests/unit/` and `tests/integration/` (11/11 passing).

## In Progress
- Deploy auth hardening; set `INITIAL_ADMIN_PASSWORD` in the Render web service for first admin sign-in.

## Important Decisions
- `DEC-001`: Retained `node:sqlite` (`medisync.db`, WAL mode) behind `backend/repositories/` instead of MongoDB for zero-daemon local operation and atomic `BEGIN IMMEDIATE` transactions.
- `DEC-002`/`DEC-008`: Root `server.ts` remains the entrypoint; modules now live under `backend/` as requested, with scripts and Vite integration preserved.
- `DEC-003`: Error envelope returns `{ success: false, error, message, code, correlationId, errors? }` for compatibility with `src/lib/api.ts` (`parsed.error`) and standard REST clients.
- `DEC-006`: Superseded; no role-preview endpoint exists. Reset-token previews remain development/test only.
- `DEC-007`: 5-minute normalized `slot_buckets` (`YYYY-MM-DD|B:<minute>`) enforce duration overlap prevention at the SQLite unique index boundary.
- `DEC-009`: No public role preview; initial admin password is set once from a private environment variable, never a shared default.

## Important Constraints
- Preserve 100% compatibility with existing React frontend (`src/screens/*.tsx`, `src/lib/api.ts`).
- Tenant context is ALWAYS derived from `req.auth.tenantId` (never client payload) for authenticated routes.
- No online payment gateway processing in MVP (manual payment confirmation only).
- Never commit `.env` or log secrets/passwords/tokens/clinical notes.

## Known Issues
- Production rollout needs `INITIAL_ADMIN_PASSWORD` configured in Render until the seeded admin password hash is first set; remove the variable afterward.

## Next Actions
1. Deploy auth hardening and set `INITIAL_ADMIN_PASSWORD` in Render; sign in as `riya.sharma@arogyaclinic.in`.
2. Verify persistent storage, backups, TLS, and end-to-end frontend/API flows before real patient data.

## Important Files
- `server.ts` — Main HTTP + Vite/static entrypoint.
- `backend/app.ts` — `createApiApp()` factory with security, correlation, `/api/health`, `/api/v1`, error handlers.
- `backend/db.ts` — SQLite connection, schema, slot-bucket backfill, pilot seed data.
- `backend/routes.ts` — Composes all domain routers under `/api/v1`.
- `docs/API_CONTRACT.md` — Source of truth for REST endpoints and payloads.
