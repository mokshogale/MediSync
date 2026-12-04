import { isValidIsoDate, parseSlotMinutes } from '../utils/dates.ts';
import { ValidationError } from '../utils/errors.ts';

export function validateCreateAppointmentInput(body: unknown, actorRole: string, actorPatientId: string | null) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const doctorId = typeof b.doctorId === 'string' ? b.doctorId.trim() : '';
  const aptDate = typeof b.aptDate === 'string' ? b.aptDate.trim() : '';
  const slotTime = typeof b.slotTime === 'string' ? b.slotTime.trim() : '';
  const visitType: 'SCHEDULED' | 'FOLLOW_UP' = b.visitType === 'FOLLOW_UP' ? 'FOLLOW_UP' : 'SCHEDULED';
  const reason = typeof b.reason === 'string' && b.reason.trim() ? b.reason.trim().slice(0, 300) : 'Consultation';
  const idempotencyKey =
    typeof b.idempotencyKey === 'string' && b.idempotencyKey.trim()
      ? b.idempotencyKey.trim().slice(0, 128)
      : null;

  const targetPatientId =
    actorRole === 'PATIENT'
      ? actorPatientId || ''
      : typeof b.patientId === 'string'
      ? b.patientId.trim()
      : '';

  if (!doctorId || !aptDate || !slotTime || !targetPatientId) {
    throw new ValidationError('Patient, doctor, date, and slot time are required.');
  }
  if (!isValidIsoDate(aptDate)) {
    throw new ValidationError('Appointment date must be a valid YYYY-MM-DD date.');
  }
  if (parseSlotMinutes(slotTime) === null) {
    throw new ValidationError('Slot time must be in HH:MM AM/PM format.');
  }

  return { doctorId, aptDate, slotTime, visitType, reason, idempotencyKey, targetPatientId };
}

export function validateRescheduleInput(body: unknown) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const aptDate = typeof b.aptDate === 'string' ? b.aptDate.trim() : '';
  const slotTime = typeof b.slotTime === 'string' ? b.slotTime.trim() : '';
  if (!aptDate || !slotTime) {
    throw new ValidationError('New date and slot time are required.');
  }
  if (!isValidIsoDate(aptDate)) {
    throw new ValidationError('Appointment date must be a valid YYYY-MM-DD date.');
  }
  if (parseSlotMinutes(slotTime) === null) {
    throw new ValidationError('Slot time must be in HH:MM AM/PM format.');
  }
  return { aptDate, slotTime };
}

export function validateCancelInput(body: unknown) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const reason =
    typeof b.reason === 'string' && b.reason.trim()
      ? b.reason.trim().slice(0, 300)
      : 'Cancelled by user';
  return { reason };
}

export function validateDoctorAvailabilityInput(body: unknown) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const sessionStatus =
    b.sessionStatus === 'IN_SESSION' || b.sessionStatus === 'ON_BREAK' || b.sessionStatus === 'ON_LEAVE'
      ? (b.sessionStatus as 'IN_SESSION' | 'ON_BREAK' | 'ON_LEAVE')
      : undefined;

  let slots: string[] | undefined;
  if (b.slots !== undefined) {
    if (!Array.isArray(b.slots) || b.slots.length > 48) {
      throw new ValidationError('Slots must be an array of at most 48 valid time strings.');
    }
    slots = b.slots.map((s) => {
      if (typeof s !== 'string' || parseSlotMinutes(s.trim()) === null) {
        throw new ValidationError(`Invalid slot time format: ${String(s)}`);
      }
      return s.trim();
    });
  }

  if (sessionStatus === undefined && slots === undefined) {
    throw new ValidationError('Provide sessionStatus or slots to update doctor availability.');
  }

  return { sessionStatus, slots };
}
