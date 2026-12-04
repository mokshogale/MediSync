# PROJECT MEMORY

## Current State
- **Backend status**: Modularized Express + TypeScript REST API (`/api/v1`) running on Node v24 + `node:sqlite` (`medisync.db`).
- **Current module**: Gap closure (patient self-service profile update, appointment no-show transition, bill void with audit, live server entrypoint verification).
- **Current phase**: Phase 1 — MVP Production Hardening.

## Completed
- `/docs` AI context system (14 files) created and synchronized.
- Core infrastructure: `server/config/env.ts`, `server/config/logger.ts` (with PII/secret redaction), `server/constants/index.ts`, `server/utils/errors.ts`, `server/utils/dates.ts`, `server/middlewares/security.ts`, `server/middlewares/errorHandler.ts`, `server/middlewares/rateLimiter.ts`, `server/middlewares/auth.ts`.
- Modules implemented (`validators` -> `repositories` -> `services` -> `controllers` -> `routes`):
  - Auth & Onboarding (`/api/v1/auth/*`)
  - Notifications (`/api/v1/notifications/*`)
  - Admin Dashboard, Staff, Departments, Reconciled Reports & Audited Audit Logs (`/api/v1/admin/*`)
  - Doctor Discovery & Conflict-Safe Appointments (`/api/v1/doctors`, `/api/v1/appointments/*`)
  - Patient Registry & Duplicate Detection (`/api/v1/patients/*`)
  - Check-in, Daily Token Queue & Emergency Priority (`/api/v1/queue/*`)
  - Clinical Encounters, Versioned Prescriptions, Patient Portal & PDFs (`/api/v1/encounters/*`, `/api/v1/prescriptions/:id/pdf`, `/api/v1/patient/portal`)
  - Server-Calculated Billing, Manual Payments & Receipt PDFs (`/api/v1/bills/*`)
- Automated unit & integration tests in `tests/unit/` and `tests/integration/` (10/10 passing).

## In Progress
- Completing remaining PRD P0/P1 backend capabilities (`PATCH /api/v1/patient/profile`, `PATCH /api/v1/appointments/:id/no-show`, `POST /api/v1/bills/:id/void`) and verifying live `server.ts` startup.

## Important Decisions
- `DEC-001`: Retained `node:sqlite` (`medisync.db`, WAL mode) behind `server/repositories/` instead of MongoDB for zero-daemon local operation and atomic `BEGIN IMMEDIATE` transactions.
- `DEC-002`: Kept `server.ts` + `server/` directory structure to preserve `package.json` scripts and Vite middleware integration.
- `DEC-003`: Error envelope returns `{ success: false, error, message, code, correlationId, errors? }` for compatibility with `src/lib/api.ts` (`parsed.error`) and standard REST clients.
- `DEC-006`: `/auth/demo-session` and `previewResetToken` fail closed in `NODE_ENV=production` unless `ENABLE_DEMO_LOGIN=true`.
- `DEC-007`: 5-minute normalized `slot_buckets` (`YYYY-MM-DD|B:<minute>`) enforce duration overlap prevention at the SQLite unique index boundary.

## Important Constraints
- Preserve 100% compatibility with existing React frontend (`src/screens/*.tsx`, `src/lib/api.ts`).
- Tenant context is ALWAYS derived from `req.auth.tenantId` (never client payload) for authenticated routes.
- No online payment gateway processing in MVP (manual payment confirmation only).
- Never commit `.env` or log secrets/passwords/tokens/clinical notes.

## Known Issues
- Verify `node server.ts` (`npm start`) compatibility with Node v24 native TS stripping (e.g. `enum` / `namespace` / `.ts` imports).

## Next Actions
1. Test `node server.ts` live boot + `/api/health`.
2. Implement `GET/PATCH /api/v1/patient/profile`, `PATCH /api/v1/appointments/:id/no-show`, `POST /api/v1/bills/:id/void`.
3. Add integration tests for the new endpoints and run `npm run lint`, `npm test`, `npm run build`.
4. Update `MEMORY.md`, `API_CONTRACT.md`, `REQUIREMENTS.md`, `TODO.md`, `CHANGELOG.md`.

## Important Files
- `server.ts` — Main HTTP + Vite/static entrypoint.
- `server/app.ts` — `createApiApp()` factory with security, correlation, `/api/health`, `/api/v1`, error handlers.
- `server/db.ts` — SQLite connection, schema, slot-bucket backfill, pilot seed data.
- `server/routes.ts` — Composes all domain routers under `/api/v1`.
- `docs/API_CONTRACT.md` — Source of truth for REST endpoints and payloads.
