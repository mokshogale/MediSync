# MediSync — Input Validation Specification

All untrusted request bodies, query parameters, and route parameters are validated server-side before reaching Services.

## General Rules
- Strings are trimmed; empty required strings are rejected with `400 VALIDATION_ERROR` and field-level `errors[]`.
- Unknown or invalid enum values are rejected explicitly.
- Numeric identifiers/amounts are checked with `Number.isFinite(...)` and domain bounds.
- Bounded pagination: `limit` clamped between `1` and `100` (default `25` or `50`); `page` >= `1`.

## Domain Validation Rules
- **Auth**:
  - `email`: non-empty, valid email format (`^[^\s@]+@[^\s@]+\.[^\s@]+$`), lowercased, max 160 chars.
  - `password` / `newPassword`: string, min 8 chars, max 128 chars on registration/reset.
  - `phone` (register): valid 10-digit Indian/international mobile digits (`>= 10` digits).
  - `age`: finite number `0..120`.
- **Admin Staff & Departments**:
  - Staff invite `role`: strictly `'DOCTOR' | 'RECEPTIONIST'` (cannot create `'ADMIN'` or `'PATIENT'` via staff invite).
  - Staff update `status`: strictly `'ACTIVE' | 'DEACTIVATED'`; cannot alter `role` or `tenantId`.
  - `baseFee` / `consultationFee`: finite non-negative integer `>= 0` and `<= 100000`.
  - `slotDurationMin`: `5..120`; `bufferMin`: `0..60`.
- **Patients**:
  - `fullName`: required, 2..120 chars.
  - `phone`: required, >= 10 digits.
  - `age`: required finite number `0..120`.
  - `gender`: required non-empty (`Male`, `Female`, `Other`, etc.).
- **Appointments**:
  - `aptDate`: valid `YYYY-MM-DD` format.
  - `slotTime`: valid `HH:MM AM/PM` slot string present in active doctor's schedule (when booking scheduled slot).
  - `visitType`: `'SCHEDULED' | 'FOLLOW_UP'` (walk-ins created via `/queue/check-in`).
- **Queue**:
  - `status`: strictly `'WAITING' | 'IN_CONSULTATION' | 'COMPLETED'`.
  - `priority`: when `emergencyPriority === true`, `reason` is mandatory (non-empty, max 300 chars).
- **Encounters & Prescriptions**:
  - `diagnosis`: mandatory when `release === true` (max 500 chars).
  - `clinicalNotes`: max 4000 chars.
  - `medications`: array (max 30 items); each non-empty entry has `medicine` (<= 200), `dosage` (<= 200), `duration` (<= 100).
  - `amendmentReason`: mandatory when modifying a `RELEASED` or `AMENDED` prescription.
- **Billing & Payments**:
  - `lineItems`: non-empty array (max 50 items); each item has non-empty `label` and finite `amount >= 0`.
  - `adjustment`: optional finite number (discount/adjustment); `total_amount = max(0, subtotal + adjustment)`.
  - `payment.amount`: finite `> 0` and `<= bill.balance_due`.
  - `payment.method`: allowed manual methods (`Cash (at desk)`, `UPI / QR (confirmed at desk)`, `Card POS (at desk)`, `Bank Transfer`).
