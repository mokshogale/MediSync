# MediSync — Backend Architecture

Derived from `public/assets/aistudio/MediSync_Multi_Tenant_SaaS_Architecture_6cbced56.pdf` and adapted to the existing Express + SQLite workspace.

## System Topology
```text
React Frontend (Vite / Static Dist)
        │ HTTPS / JSON + Bearer Token
        ▼
Express Application (root `server.ts` entrypoint)
  ├── Security Headers & CORS Middleware
  ├── Correlation ID & Structured Request Logger
  ├── Rate Limiters (Auth, Reset, Booking)
  ├── /api/health (DB Readiness Check)
  └── /api/v1 (API Router)
        ├── Authentication & Tenant Context Middleware
        ├── Role Authorization Middleware (RBAC)
        ├── Validation Layer (Validators)
        ├── Controllers (HTTP Mapping)
        ├── Services (Business Rules, Transactions, Audit, Notifications)
        ├── Repositories (Tenant-Scoped SQLite Persistence)
        └── Integrations (PDFKit Document Renderer)
```

## Layer Responsibilities
- **Routes (`backend/routes/`)**: HTTP verb + path + auth/role/rate-limit middleware + controller handler. Zero business logic or SQL.
- **Middlewares (`backend/middlewares/`)**: Correlation ID, security headers, CORS, rate limiting, token authentication (`req.auth`), RBAC (`requireRoles`), input validation, 404 & centralized error handler.
- **Validators (`backend/validators/`)**: Pure functions validating/sanitizing body/query/params and throwing structured `ValidationError` (`400`) with field-level `errors[]`.
- **Controllers (`backend/controllers/`)**: Parse validated inputs, invoke service methods with `req.auth` + `correlationId`, set status codes (`200`, `201`, `400`, `401`, `403`, `404`, `409`, `429`, `500`), return consistent JSON.
- **Services (`backend/services/`)**: Enforce business rules, object-level ownership, state transitions, atomic `BEGIN IMMEDIATE` transactions, audit logging, and notification dispatch.
- **Repositories (`backend/repositories/`)**: Encapsulate all `node:sqlite` SQL queries. Every tenant-owned query requires explicit `tenantId` parameter.
- **Integrations (`backend/integrations/`)**: `pdf.ts` (`PDFKit` prescription and payment receipt buffer generators).

## Core Data Flows

### Conflict-Safe Appointment Booking
```text
Client (POST /api/v1/appointments)
  -> RateLimit + Authenticate + RequireRoles
  -> Validator (patientId, doctorId, aptDate, slotTime, durationMin)
  -> AppointmentService:
       1. Check idempotencyKey (return existing if matched)
       2. Verify active doctor (not ON_LEAVE) and patient within tenantId
       3. Compute required time buckets (slot_duration_min + buffer_min)
       4. BEGIN IMMEDIATE transaction:
            - Insert all slot_buckets rows (UNIQUE(tenant_id, doctor_id, slot_key))
            - Insert appointment row
          COMMIT (or ROLLBACK -> log CONFLICT audit -> HTTP 409)
       5. Audit log + In-app notification
```

### Multi-Tenant & Object-Level Isolation
- `tenantId` is **never** trusted from request bodies/queries for authenticated endpoints; it is resolved exclusively from `sessions` + `users` via `req.auth.tenantId`.
- Every repository method takes `tenantId` as its first argument.
- Patients can only read/modify records where `patient_id === req.auth.patientId`.
- Doctors can only read/modify encounters/queues/appointments where `doctor_id === req.auth.doctorId`.
