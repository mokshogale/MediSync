# MediSync

Full-stack, role-based Hospital Management System (HMS) for multi-tenant clinical operations (`ADMIN`, `DOCTOR`, `RECEPTIONIST`, `PATIENT`).

## Tech Stack
- **Backend**: Node.js v24, Express 4, SQLite (`node:sqlite` WAL mode), `pdfkit`
- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4
- **Testing**: `node:test` + `node:assert`

## Requirements
- Node.js >= 22.14 (tested on Node v24.11.0)
- npm

## Installation & Environment Setup
1. Install dependencies:
   `npm install`
2. Copy `.env.example` to `.env`. Set a private `INITIAL_ADMIN_PASSWORD` (8–128 characters) to provision the seeded admin account on first startup; in production also set `SESSION_SECRET` (at least 32 characters). Never commit `.env`.

## Running Locally
- Development server (Express API + Vite HMR):
  `npm run dev`
- Production build & start:
  `npm run build`
  `NODE_ENV=production npm start`

The initial admin signs in as `riya.sharma@arogyaclinic.in` using the password supplied through `INITIAL_ADMIN_PASSWORD`. The password is only applied if that account has no password hash and is never reset on later restarts.

## Testing & Verification
- Type check: `npm run lint`
- Unit & integration tests: `npm test`

## Documentation & API Contract
All persistent architecture, requirements, database, security, and API specifications live in [`/docs`](docs/CONTEXT.md):
- [Context](docs/CONTEXT.md)
- [API Contract](docs/API_CONTRACT.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Database](docs/DATABASE.md)
- [Security](docs/SECURITY.md)
- [Decisions](docs/DECISIONS.md)

## Project Structure
```text
server.ts                  # Application entrypoint
backend/
  app.ts                   # Express app factory, health check, error handling
  db.ts                    # SQLite schema & deterministic pilot seeding
  routes.ts                # /api/v1 router composition
  config/                  # env & structured logger with PII redaction
  constants/               # roles, allowed enums
  middlewares/             # auth, RBAC, security headers, CORS, rate limiter, errors
  validators/              # input validation per domain
  repositories/            # tenant-scoped SQLite persistence
  services/                # business rules, transactions, audit, notifications
  controllers/             # HTTP req/res mapping
  routes/                  # Express route definitions
  integrations/            # PDFKit prescription & receipt generators
tests/
  unit/                    # validator & time-bucket unit tests
  integration/             # end-to-end API, concurrency & isolation tests
docs/                      # persistent AI context & specs
src/                       # React frontend
```
