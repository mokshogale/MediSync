# MediSync — Project Context

## Project Name
MediSync

## Project Purpose
Full-stack, role-based Hospital Management System (HMS) for small and mid-sized hospitals, polyclinics, and private clinics (pilot facility: Arogya Polyclinic & Diagnostics, Nashik). Coordinates patient registration, doctor discovery, conflict-safe appointment scheduling, check-in & token queues, consultation documentation, versioned prescriptions with PDFs, manual billing/receipts, operational reporting, and audit logging.

## Target Users
- **ADMIN**: Facility-level clinic administrator (staff lifecycle, departments/fees, operational dashboard, reports, audit logs).
- **DOCTOR**: Consulting clinician (daily queue, patient timeline, encounter notes/diagnosis, digital prescriptions & amendments, follow-ups).
- **RECEPTIONIST**: Front-desk operator (patient registry, walk-in/scheduled booking, check-in & tokens, emergency queue priority, manual billing & receipts).
- **PATIENT**: Self-service patient (doctor discovery, slot booking, reschedule/cancel, live token status, released prescriptions & billing receipts).

## Core Modules
1. Identity, Authentication & Session Management
2. Notifications (in-app centre)
3. Admin Operations, Staff, Departments, Fees, Reports & Audit Logs
4. Doctor Discovery & Conflict-Safe Appointment Scheduling
5. Patient Registry & Duplicate Detection
6. Check-in, Daily Token Queue & Emergency Priority
7. Clinical Encounters, Longitudinal Timeline, Versioned Prescriptions & PDFs
8. Server-Calculated Billing, Manual Payment Recording & Receipt PDFs

## Technology Stack
- **Runtime**: Node.js v24 (ESM + native TypeScript stripping / `tsx`)
- **Backend Framework**: Express.js 4 (`REST API` under `/api/v1`)
- **Frontend**: React 19 + TypeScript + Vite 8 + Tailwind CSS v4
- **Database**: SQLite via Node built-in `node:sqlite` (`DatabaseSync`, WAL mode) — see `DEC-001`
- **PDF Generation**: `pdfkit`
- **Testing**: Node native `node:test` + `node:assert`

## Backend Architecture
Tenant-aware modular monolith:
`Routes -> Middlewares (Auth, RBAC, Validation, Rate Limit) -> Controllers -> Services -> Repositories -> SQLite`

## Database
`medisync.db` (`node:sqlite`), tenant-scoped via `tenant_id` across all operational tables, with atomic `BEGIN IMMEDIATE` transactions and unique constraints (`slot_buckets`, `queue_entries`, `bills`, `patients`).

## Authentication Strategy
Password verification via `crypto.scryptSync` + per-user random salt (`timingSafeEqual`). Stateful HMAC-SHA256-hashed opaque Bearer session tokens persisted in `sessions` table with 12-hour TTL, explicit logout revocation, and bulk revocation on deactivation/password reset.

## Authorization Strategy
Server-side RBAC (`requireRoles`) + strict tenant isolation (`req.auth.tenantId` derived solely from verified session, never client body) + object-level ownership checks (e.g., patient isolated to own `patientId`, doctor isolated to own `doctorId` / assigned appointments).

## Important Integrations
- **PDFKit**: Synchronous in-process buffer generation for Prescription and Payment Receipt PDFs.
- **Email/SMS/Object Storage**: Deferred in MVP; in-app notifications and reset-token preview (dev/demo only) act as MVP fallback.

## Current Implementation Status
Refactoring existing monolithic prototype (`server/routes.ts`) into production-grade modular layers (`config`, `constants`, `middlewares`, `validators`, `repositories`, `services`, `controllers`, `routes`, `integrations`) with automated tests and persistent `/docs` context.

## Current Development Phase
Phase 1 — MVP Hardening & Modularization

## Important Constraints
- Maintain 100% API compatibility with existing React frontend (`src/screens/*.tsx`, `src/lib/api.ts`).
- No online payment gateway or external clinical modules (pharmacy/lab/radiology) in MVP.
- Never expose plaintext passwords, password hashes, session secrets, or cross-tenant/cross-patient data.
- Keep `node:sqlite` operational locally without requiring external DB services (documented in `DECISIONS.md`).
