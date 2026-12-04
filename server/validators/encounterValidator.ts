import { isValidIsoDate } from '../utils/dates.ts';
import { ValidationError } from '../utils/errors.ts';

export interface CleanMedication {
  medicine: string;
  dosage: string;
  duration: string;
}

export function validateSaveEncounterInput(body: unknown) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const appointmentId = typeof b.appointmentId === 'string' ? b.appointmentId.trim() : '';
  const diagnosis = typeof b.diagnosis === 'string' ? b.diagnosis.trim().slice(0, 500) : '';
  const clinicalNotes =
    typeof b.clinicalNotes === 'string' ? b.clinicalNotes.trim().slice(0, 4000) : '';
  const medicationsRaw = Array.isArray(b.medications) ? b.medications : [];
  const release = Boolean(b.release);
  const scheduleFollowUp = Boolean(b.scheduleFollowUp);
  const followUpDateRaw = typeof b.followUpDate === 'string' ? b.followUpDate.trim() : null;
  const amendmentReason =
    typeof b.amendmentReason === 'string' ? b.amendmentReason.trim().slice(0, 300) : '';

  if (!appointmentId) {
    throw new ValidationError('Appointment reference is required.');
  }
  if (release && !diagnosis) {
    throw new ValidationError('Primary diagnosis is required before releasing consultation.');
  }
  if (scheduleFollowUp && followUpDateRaw && !isValidIsoDate(followUpDateRaw)) {
    throw new ValidationError('Follow-up date must be a valid YYYY-MM-DD date.');
  }
  if (medicationsRaw.length > 30) {
    throw new ValidationError('Maximum 30 medication items are allowed per prescription.');
  }

  const medications: CleanMedication[] = medicationsRaw
    .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
    .filter((m) => typeof m.medicine === 'string' && m.medicine.trim().length > 0)
    .map((m) => ({
      medicine: String(m.medicine).trim().slice(0, 200),
      dosage: typeof m.dosage === 'string' ? m.dosage.trim().slice(0, 200) : '',
      duration: typeof m.duration === 'string' ? m.duration.trim().slice(0, 100) : '',
    }));

  return {
    appointmentId,
    diagnosis,
    clinicalNotes,
    medications,
    release,
    scheduleFollowUp,
    followUpDate: scheduleFollowUp ? followUpDateRaw : null,
    amendmentReason,
  };
}
