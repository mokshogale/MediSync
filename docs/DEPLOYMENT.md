# MediSync — Deployment & Operations

## Environment Variables
See `.env.example`:
- `NODE_ENV`: `development` | `production` | `test`
- `PORT`: HTTP server port (default `3000`)
- `SESSION_SECRET`: Cryptographic secret for HMAC token hashing (required in `production`, >= 32 chars)
- `INITIAL_ADMIN_PASSWORD`: Private password (8–128 chars) provisioned once for the seeded admin account only when its password hash is empty. Set this in the deployment environment before first startup; never commit it. The admin email is `riya.sharma@arogyaclinic.in`.
- `MEDISYNC_DB_PATH`: SQLite file path (default `./medisync.db`)
- `CORS_ORIGIN`: Comma-separated allowed origins (optional; same-origin when omitted)
- `RATE_LIMIT_MAX_AUTH`: Max auth requests per minute per IP (default `20`)
- `RATE_LIMIT_MAX_BOOKING`: Max booking mutations per minute per IP (default `30`)
- `DEFAULT_FACILITY_DATE`: Optional demo reference date override (defaults to `'2026-12-03'` when running seeded pilot demo, or current IST date)
- `GEMINI_API_KEY` / `APP_URL`: Optional platform environment variables

## Commands
- `npm run dev` — Run Express + Vite dev middleware (`tsx server.ts`)
- `npm run build` — Build React production assets into `dist/` (`vite build`)
- `npm start` — Run production server (`NODE_ENV=production node server.ts`)
- `npm run lint` — TypeScript check (`tsc --noEmit`)
- `npm test` — Run unit & integration test suite (`node --test tests/**/*.test.ts`)

## Health Check & Observability
- `GET /api/health` verifies database connectivity (`SELECT 1`) and returns `{ status: 'ok', service: 'medisync-api', db: 'connected', uptimeSec }`.
- Every request receives `X-Correlation-Id` and emits structured JSON request completion logs with status, durationMs, method, path, and correlationId (never logging secrets, tokens, passwords, or clinical note content).

## Production Notes
- Ensure `medisync.db` resides on persistent storage with scheduled daily backups (`RPO <= 24h`, `RTO <= 8h`).
- Terminate HTTPS/TLS at reverse proxy/load balancer (`app.set('trust proxy', 1)`).
- Never commit `.env` files.
- Remove `INITIAL_ADMIN_PASSWORD` from the hosting environment after the initial password has been provisioned and persisted; it will not change an existing password hash.
