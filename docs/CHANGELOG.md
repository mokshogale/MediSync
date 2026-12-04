# MediSync — Changelog

## [2026-12-04]
### Security
- Removed the public quick-role preview from the sign-in screen and API; all workspaces now require password authentication and existing RBAC.
- Added one-time initial admin password provisioning via `INITIAL_ADMIN_PASSWORD`; it only sets an empty password hash and never overwrites an existing credential.

### Changed
- Verified production startup and `/api/health` with an isolated SQLite database; the endpoint returned HTTP 200 with `db: connected`.
- Removed the Vite build warning caused by legacy `__dirname` usage in `vite.config.ts`; asset copying and aliases now use `import.meta.dirname`.
- Moved backend modules from `server/` to the visible project-level `backend/` directory while preserving the root `server.ts` entrypoint and runtime scripts.
- Revalidated lint, all 11 tests, production build, and production `/api/health` after the move.

### Added
- Closed patient profile update, appointment no-show, and bill void coverage; added integration coverage for protected profile fields and idempotent transitions.
- Verified production-mode server health (`HTTP 200`, database connected) using an isolated SQLite database.

### Added
- Created persistent `/docs` AI context system (`CONTEXT.md`, `REQUIREMENTS.md`, `ARCHITECTURE.md`, `API_CONTRACT.md`, `DATABASE.md`, `DECISIONS.md`, `BUSINESS_RULES.md`, `SECURITY.md`, `ERROR_HANDLING.md`, `VALIDATION.md`, `TESTING.md`, `DEPLOYMENT.md`, `CHANGELOG.md`, `TODO.md`).
- Modularized backend architecture under `server/` (`config/`, `constants/`, `db/`, `middlewares/`, `validators/`, `repositories/`, `services/`, `controllers/`, `routes/`, `integrations/`).
- Added centralized `AppError` + `errorHandler` + `notFoundHandler`, structured correlation logger, security headers & CORS middleware, and bounded rate limiter.
- Added unit and integration test suite under `tests/`.

### Changed
- Replaced monolithic `server/routes.ts` inline SQL/logic with layered routes, controllers, services, and tenant-scoped repositories while preserving 100% frontend API compatibility.
- Updated `slot_buckets` reservation to support duration + buffer overlap prevention at the database boundary.
- Reconciled `/api/v1/admin/reports` strictly with persisted database records (removed hardcoded mock revenue/count offsets).
- Audited `/api/v1/admin/audit-logs` read access per PRD Section 18.1.
- Made demo login & reset-token preview fail-closed in `NODE_ENV=production`.

### Fixed
- Fixed unhandled synchronous exception in `POST /api/v1/bills` when line-item amounts were negative/invalid.
- Added missing tenant ownership validation for `patientId` and `doctorId` in `POST /api/v1/bills` and walk-in `POST /api/v1/queue/check-in`.
- Added doctor/schedule validation on appointment booking and rescheduling.
