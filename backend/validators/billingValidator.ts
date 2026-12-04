import { ALLOWED_PAYMENT_METHODS } from '../constants/index.ts';
import { ValidationError } from '../utils/errors.ts';

export interface CleanBillLineItem {
  label: string;
  code: string;
  amount: number;
}

export function validateCreateBillInput(body: unknown) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const patientId = typeof b.patientId === 'string' ? b.patientId.trim() : '';
  const doctorId = typeof b.doctorId === 'string' ? b.doctorId.trim() : '';
  const encounterId = typeof b.encounterId === 'string' && b.encounterId.trim() ? b.encounterId.trim() : null;
  const appointmentId = typeof b.appointmentId === 'string' && b.appointmentId.trim() ? b.appointmentId.trim() : null;
  const itemsRaw = Array.isArray(b.lineItems) ? b.lineItems : [];
  const adjustment = b.adjustment !== undefined ? Number(b.adjustment) : 0;

  if (!patientId || !doctorId || itemsRaw.length === 0) {
    throw new ValidationError('Patient, doctor, and at least one billable item are required.');
  }
  if (itemsRaw.length > 50) {
    throw new ValidationError('Maximum 50 line items are allowed per bill.');
  }
  if (!Number.isFinite(adjustment)) {
    throw new ValidationError('Adjustment must be a valid number.');
  }

  const lineItems: CleanBillLineItem[] = itemsRaw.map((raw) => {
    if (!raw || typeof raw !== 'object') {
      throw new ValidationError('Invalid billing line item.');
    }
    const item = raw as Record<string, unknown>;
    const amt = Number(item.amount);
    if (!Number.isFinite(amt) || amt < 0 || amt > 1_000_000) {
      throw new ValidationError('Line item amounts must be valid non-negative numbers.');
    }
    const label = typeof item.label === 'string' && item.label.trim() ? item.label.trim().slice(0, 200) : 'Service charge';
    const code = typeof item.code === 'string' && item.code.trim() ? item.code.trim().slice(0, 40) : 'SRV';
    return { label, code, amount: Math.round(amt) };
  });

  return { patientId, doctorId, encounterId, appointmentId, lineItems, adjustment: Math.round(adjustment) };
}

export function validateRecordPaymentInput(body: unknown) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const method =
    typeof b.method === 'string' && b.method.trim() ? b.method.trim() : 'Cash (at desk)';
  const referenceNote =
    typeof b.referenceNote === 'string' ? b.referenceNote.trim().slice(0, 200) : '';
  const idempotencyKey =
    typeof b.idempotencyKey === 'string' && b.idempotencyKey.trim()
      ? b.idempotencyKey.trim().slice(0, 128)
      : null;
  const amount = b.amount !== undefined ? Number(b.amount) : undefined;

  if (!(ALLOWED_PAYMENT_METHODS as readonly string[]).includes(method)) {
    throw new ValidationError('Unsupported manual payment method.');
  }
  if (amount !== undefined && (!Number.isFinite(amount) || amount <= 0)) {
    throw new ValidationError('Payment amount must be greater than ₹0.');
  }

  return { method, referenceNote, idempotencyKey, amount };
}

export function validateVoidBillInput(body: unknown) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const reason = typeof b.reason === 'string' ? b.reason.trim().slice(0, 300) : '';
  if (!reason) {
    throw new ValidationError('A reason is required to void a bill.');
  }
  return { reason };
}
