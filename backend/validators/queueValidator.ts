import { QUEUE_ALLOWED_STATUSES } from '../constants/index.ts';
import { ValidationError } from '../utils/errors.ts';

export function validateCheckInInput(body: unknown) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const appointmentId = typeof b.appointmentId === 'string' ? b.appointmentId.trim() : '';
  const patientId = typeof b.patientId === 'string' ? b.patientId.trim() : '';
  const doctorId = typeof b.doctorId === 'string' ? b.doctorId.trim() : '';
  const reason =
    typeof b.reason === 'string' && b.reason.trim()
      ? b.reason.trim().slice(0, 300)
      : 'Walk-in consultation';

  if (!appointmentId && (!patientId || !doctorId)) {
    throw new ValidationError('Either appointmentId or (patientId and doctorId) are required.');
  }

  return { appointmentId, patientId, doctorId, reason };
}

export function validateQueueStatusInput(body: unknown) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const status = typeof b.status === 'string' ? b.status.trim() : '';
  if (!QUEUE_ALLOWED_STATUSES.includes(status as (typeof QUEUE_ALLOWED_STATUSES)[number])) {
    throw new ValidationError('Invalid queue status.');
  }
  return { status: status as 'WAITING' | 'IN_CONSULTATION' | 'COMPLETED' };
}

export function validateQueuePriorityInput(body: unknown) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const emergencyPriority = b.emergencyPriority ? 1 : 0;
  const reason = typeof b.reason === 'string' ? b.reason.trim().slice(0, 300) : '';
  if (emergencyPriority === 1 && !reason) {
    throw new ValidationError('A clinical/operational reason is mandatory for emergency priority.');
  }
  return { emergencyPriority, reason };
}
