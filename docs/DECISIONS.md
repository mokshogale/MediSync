# MediSync — Architecture Decision Log

## DEC-001
- **Decision**: Retain `node:sqlite` (`DatabaseSync` on `medisync.db`) behind a Repository abstraction instead of migrating to MongoDB/Mongoose in this phase.
- **Why**: The existing workspace already implements the full schema, WAL mode, `BEGIN IMMEDIATE` transactions, unique constraints, and seed data in `node:sqlite`, while no MongoDB instance or Mongoose driver is installed. Isolating SQL inside `server/repositories/` keeps the service layer DB-agnostic for future MongoDB/PostgreSQL migration without breaking local execution or adding dependency bloat.
- **Alternatives considered**: Replacing `server/db.ts` with `mongoose` / `mongodb-memory-server`. Rejected because it violates existing-structure adaptation rules and requires external DB infrastructure.
- **Impact**: Repositories contain all SQLite queries; services operate on plain domain objects.
- **Date**: 2026-12-04

## DEC-002
- **Decision**: Original decision to preserve `server/` root layout; superseded by DEC-008 after the project owner requested a visible `backend/` folder.
- **Why**: `server.ts` remains at the project root because package scripts and Vite middleware use it as the runtime entrypoint.
- **Alternatives considered**: Moving the entrypoint too. Rejected to preserve existing scripts and runtime wiring.
- **Impact**: Backend modules moved to `backend/`; existing scripts continue targeting root `server.ts`.
- **Date**: 2026-12-04

## DEC-003
- **Decision**: Dual-key centralized error payload (`{ success: false, error, message, code, errors? }`).
- **Why**: The existing frontend `src/lib/api.ts` reads `parsed.error` and `parsed.code`, whereas standard backend error handling specifies `{ success: false, message, code, errors }`. Including both `error` and `message` with identical safe strings guarantees zero frontend regressions while adhering to the standard error envelope.
- **Alternatives considered**: Changing `src/lib/api.ts` to only read `message`. Rejected to preserve frontend compatibility.
- **Impact**: All error responses flow through `AppError` + `errorHandler` middleware.
- **Date**: 2026-12-04

## DEC-004
- **Decision**: Keep opaque HMAC-SHA256-hashed Bearer tokens stored in `sessions` table with `scrypt` password hashing.
- **Why**: Existing `src/lib/api.ts` stores the Bearer token strictly in JS memory (`memoryToken`) and never in `localStorage`/`sessionStorage`, and `sessions` table already supports immediate server-side revocation (`FR-AUTH-04`, `FR-ADM-02` deactivation revocation). `crypto.scryptSync` is a native, memory-hard KDF requiring no external native binary compilation on Windows.
- **Alternatives considered**: Stateless JWTs (harder to revoke immediately on staff deactivation without a blocklist) or `bcrypt` native package (unnecessary build dependency when Node's built-in `scrypt` is present).
- **Impact**: Instant session revocation on logout, password reset, and staff deactivation; `SESSION_SECRET` required in production.
- **Date**: 2026-12-04

## DEC-005
- **Decision**: Reconcile `/api/v1/admin/reports` strictly against persisted database records without hardcoded offset constants (`+ 68400` / `+ 113`).
- **Why**: PRD `FR-ADM-05` explicitly requires: *"Report totals reconcile with source data and display selected date range, timezone and generation timestamp."* Hardcoded synthetic offsets violate data integrity.
- **Alternatives considered**: Keeping the prototype's `+ 68400` offset. Rejected as a business-rule/PRD violation.
- **Impact**: Operational reports accurately reflect actual paid bills, busiest weekday derived from appointments, and real doctor counts.
- **Date**: 2026-12-04

## DEC-006
- **Decision**: Superseded by DEC-009; the demo-session endpoint and quick role preview have been removed.
- **Why**: A disabled-by-default demo endpoint still creates an unnecessary impersonation path that could be enabled accidentally.
- **Alternatives considered**: Keeping demo login gated by environment. Rejected in favor of removing the endpoint entirely.
- **Impact**: All environments require password authentication. Reset-token previews remain limited to development/test.
- **Date**: 2026-12-04

## DEC-007
- **Decision**: Support configurable multi-bucket slot reservation for duration + buffer (`slot_buckets`) while keeping backward-compatible 15-minute slot labels (`10:30 AM`, etc.).
- **Why**: PRD `FR-APT-08` and Architecture Section 8 require preventing overlapping appointments when department slot durations/buffers span multiple 5- or 15-minute intervals. Using 5-minute atomic bucket keys (`YYYY-MM-DD|HH:MM` 24h) alongside primary slot key ensures any overlapping duration+buffer fails atomically at the DB unique index.
- **Alternatives considered**: Keeping only exact start-time string keys. Rejected because 20-minute or 30-minute appointments could overlap adjacent 15-minute slots.
- **Impact**: `slot_buckets` stores normalized 5-minute time buckets covering `[start, start + durationMin + bufferMin)` and availability checks verify all required buckets are free.
- **Date**: 2026-12-04

## DEC-008
- **Decision**: Keep the application entrypoint as root `server.ts` and place backend modules in project-level `backend/`.
- **Why**: The project owner requested a clearly visible backend folder; moving the existing modules satisfies this while retaining the working frontend integration and Node scripts.
- **Alternatives considered**: Duplicating backend files under a new folder, rejected because it creates two sources of truth; moving the entrypoint too, rejected because existing scripts target root `server.ts`.
- **Impact**: Imports, tests, and docs now use `backend/`; lint, all 11 tests, production build, and production health check pass after the move.
- **Date**: 2026-12-04

## DEC-009
- **Decision**: Remove unauthenticated role preview and provision the seeded administrator password once through `INITIAL_ADMIN_PASSWORD`.
- **Why**: Public role switching can impersonate staff accounts. A production admin needs a real password without shipping a shared credential or weakening authentication.
- **Alternatives considered**: Keeping demo login enabled; hardcoding a default admin password. Both were rejected as unsafe.
- **Impact**: All role sign-ins require email/password; the seeded admin password is set only when its hash is empty. Admin routes remain protected by authentication and RBAC.
- **Date**: 2026-12-04
