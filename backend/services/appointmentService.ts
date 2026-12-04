import crypto from 'node:crypto';
import { config } from '../config/env.ts';
import { formatRoleLabel } from '../constants/index.ts';
import { type AuthContext } from '../middlewares/auth.ts';
import { appointmentRepository } from '../repositories/appointmentRepository.ts';
import { logAudit, nextCounter, withTransaction } from '../repositories/auditRepository.ts';
import { authRepository } from '../repositories/authRepository.ts';
import { doctorRepository } from '../repositories/doctorRepository.ts';
import { notificationService } from '../services/notificationService.ts';
import { computeSlotBucketKeys, nowIso, parsePagination } from '../utils/dates.ts';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../utils/errors.ts';

function isSlotAvailableForDoctor(
  takenSet: Set<string>,
  doctorId: string,
  aptDate: string,
  slotTime: string,
  durationMin: number
): boolean {
  if (takenSet.has(`${doctorId}::${aptDate}|${slotTime}`)) return false;
  const keys = computeSlotBucketKeys(aptDate, slotTime, durationMin);
  return keys.every((k) => !takenSet.has(`${doctorId}::${k}`));
}

export const appointmentService = {
  listDoctors(tenantId: string, query: Record<string, unknown>) {
    const date =
      typeof query.date === 'string' && query.date.trim()
        ? query.date.trim()
        : config.defaultFacilityDate;
    const department = typeof query.department === 'string' ? query.department : 'All';
    const specialization = typeof query.specialization === 'string' ? query.specialization : 'All';

    const docs = doctorRepository.listActiveWithDepartment(tenantId);
    const bookedBuckets = appointmentRepository.listBookedSlotKeysForDate(tenantId, date);
    const takenSet = new Set(bookedBuckets.map((b) => `${b.doctor_id}::${b.slot_key}`));

    const doctors = docs
      .filter((d) => {
        if (department !== 'All' && department !== 'All departments' && d.department_name !== department) {
          return false;
        }
        if (specialization !== 'All' && d.specialization !== specialization) {
          return false;
        }
        return true;
      })
      .map((d) => {
        const allSlots: string[] = JSON.parse(d.slots_json || '[]');
        const durationMin = d.slot_duration_min || 15;
        const availableSlots =
          d.session_status === 'ON_LEAVE'
            ? []
            : allSlots.filter((s) => isSlotAvailableForDoctor(takenSet, d.id, date, s, durationMin));
        const availSet = new Set(availableSlots);
        return {
          id: d.id,
          fullName: d.full_name,
          departmentId: d.department_id,
          departmentName: d.department_name,
          specialization: d.specialization,
          qualification: d.qualification,
          experienceYears: d.experience_years,
          roomNumber: d.room_number,
          consultationFee: d.consultation_fee,
          avatarUrl: d.avatar_url,
          sessionStatus: d.session_status,
          slots: allSlots.map((s) => ({
            time: s,
            available: availSet.has(s),
          })),
          availableSlots,
        };
      });

    return { date, doctors };
  },

  listAppointments(auth: AuthContext, query: Record<string, unknown>) {
    const statusFilter =
      typeof query.status === 'string' && query.status.trim() ? query.status.trim().toUpperCase() : undefined;
    const { page, limit, offset } = parsePagination(query, 100, 200);
    const allItems = appointmentRepository.listScoped(auth, statusFilter);
    return {
      items: allItems.slice(offset, offset + limit),
      pagination: {
        page,
        limit,
        total: allItems.length,
        totalPages: Math.max(1, Math.ceil(allItems.length / limit)),
      },
    };
  },

  bookAppointment(
    auth: AuthContext,
    input: {
      doctorId: string;
      aptDate: string;
      slotTime: string;
      visitType: 'SCHEDULED' | 'FOLLOW_UP';
      reason: string;
      idempotencyKey: string | null;
      targetPatientId: string;
    },
    correlationId?: string
  ) {
    if (input.idempotencyKey) {
      const existing = appointmentRepository.findByIdempotencyKey(auth.tenantId, input.idempotencyKey);
      if (existing) {
        return { appointment: existing, deduplicated: true };
      }
    }

    const doctor = doctorRepository.findById(auth.tenantId, input.doctorId);
    if (!doctor || doctor.status !== 'ACTIVE' || doctor.session_status === 'ON_LEAVE') {
      throw new AppError('Selected doctor is unavailable for booking.', 400, 'DOCTOR_UNAVAILABLE');
    }

    const configuredSlots: string[] = JSON.parse(doctor.slots_json || '[]');
    if (configuredSlots.length > 0 && !configuredSlots.includes(input.slotTime)) {
      throw new ValidationError(`Selected time slot ${input.slotTime} is not in doctor's published schedule.`);
    }

    const patient = authRepository.getPatientProfile(auth.tenantId, input.targetPatientId);
    if (!patient) {
      throw new NotFoundError('Patient record not found.');
    }

    const durationMin = doctor.slot_duration_min || 15;
    const bucketKeys = computeSlotBucketKeys(input.aptDate, input.slotTime, durationMin);
    const aptId = `apt_${crypto.randomUUID()}`;
    const now = nowIso();
    let aptRef = '';

    try {
      withTransaction(() => {
        const seq = nextCounter(auth.tenantId, 'apt_ref');
        aptRef = `APT-${seq}`;
        appointmentRepository.claimBuckets(auth.tenantId, input.doctorId, bucketKeys, aptId, now);
        appointmentRepository.insertAppointment({
          id: aptId,
          tenantId: auth.tenantId,
          aptRef,
          patientId: input.targetPatientId,
          doctorId: input.doctorId,
          aptDate: input.aptDate,
          slotTime: input.slotTime,
          durationMin,
          visitType: input.visitType,
          reason: input.reason,
          idempotencyKey: input.idempotencyKey,
          createdBy: auth.userId,
          now,
        });
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('UNIQUE') || msg.includes('constraint')) {
        logAudit({
          tenantId: auth.tenantId,
          correlationId,
          category: 'Queue & scheduling',
          actorUserId: auth.userId,
          actorName: `${auth.fullName} (${formatRoleLabel(auth.role)})`,
          actorRole: auth.role,
          action: 'appointment.booking_conflict',
          targetType: 'slot_bucket',
          targetId: `${input.doctorId}:${input.aptDate}|${input.slotTime}`,
          summary: `Concurrent booking conflict prevented for ${doctor.full_name} at ${input.slotTime}`,
          outcome: 'CONFLICT',
        });
        throw new ConflictError(
          `Slot ${input.slotTime} on ${input.aptDate} was just booked by another user. Please choose another available slot.`,
          'SLOT_CONFLICT'
        );
      }
      throw err;
    }

    logAudit({
      tenantId: auth.tenantId,
      correlationId,
      category: 'Queue & scheduling',
      actorUserId: auth.userId,
      actorName: `${auth.fullName} (${formatRoleLabel(auth.role)})`,
      actorRole: auth.role,
      action: 'appointment.booked',
      targetType: 'appointment',
      targetId: aptRef,
      summary: `Booked ${aptRef} with ${doctor.full_name} on ${input.aptDate} at ${input.slotTime}`,
      outcome: 'SUCCESS',
    });

    const patientUserId = authRepository.findUserIdByPatientId(auth.tenantId, input.targetPatientId);
    notificationService.notifyUser(
      auth.tenantId,
      patientUserId,
      'appointment_booked',
      `Appointment Confirmed (${aptRef})`,
      `${doctor.full_name} on ${input.aptDate} at ${input.slotTime}.`
    );

    return {
      deduplicated: false,
      appointment: {
        id: aptId,
        apt_ref: aptRef,
        patient_id: input.targetPatientId,
        doctor_id: input.doctorId,
        doctor_name: doctor.full_name,
        apt_date: input.aptDate,
        slot_time: input.slotTime,
        status: 'BOOKED',
      },
    };
  },

  rescheduleAppointment(
    auth: AuthContext,
    aptId: string,
    input: { aptDate: string; slotTime: string },
    correlationId?: string
  ) {
    const apt = appointmentRepository.findById(auth.tenantId, aptId);
    if (!apt) {
      throw new NotFoundError('Appointment not found.');
    }
    if (auth.role === 'PATIENT' && apt.patient_id !== auth.patientId) {
      throw new ForbiddenError('You can only reschedule your own appointments.');
    }
    if (apt.status !== 'BOOKED') {
      throw new AppError('Only booked future appointments can be rescheduled.', 400, 'INVALID_STATUS');
    }

    const doctor = doctorRepository.findById(auth.tenantId, apt.doctor_id);
    if (!doctor || doctor.status !== 'ACTIVE' || doctor.session_status === 'ON_LEAVE') {
      throw new AppError('Selected doctor is unavailable for rescheduling.', 400, 'DOCTOR_UNAVAILABLE');
    }
    const configuredSlots: string[] = JSON.parse(doctor.slots_json || '[]');
    if (configuredSlots.length > 0 && !configuredSlots.includes(input.slotTime)) {
      throw new ValidationError(`Selected time slot ${input.slotTime} is not in doctor's published schedule.`);
    }

    const durationMin = apt.duration_min || doctor.slot_duration_min || 15;
    const newKeys = computeSlotBucketKeys(input.aptDate, input.slotTime, durationMin);
    const now = nowIso();

    try {
      withTransaction(() => {
        // If rescheduling to identical slot keys, no bucket rewrite needed
        if (apt.apt_date !== input.aptDate || apt.slot_time !== input.slotTime) {
          appointmentRepository.releaseBuckets(auth.tenantId, apt.id);
          appointmentRepository.claimBuckets(auth.tenantId, apt.doctor_id, newKeys, apt.id, now);
        }
        appointmentRepository.updateSlot(auth.tenantId, apt.id, input.aptDate, input.slotTime, now);
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('UNIQUE') || msg.includes('constraint')) {
        throw new ConflictError(
          `Slot ${input.slotTime} on ${input.aptDate} is unavailable. Original appointment remains unchanged.`,
          'SLOT_CONFLICT'
        );
      }
      throw err;
    }

    logAudit({
      tenantId: auth.tenantId,
      correlationId,
      category: 'Queue & scheduling',
      actorUserId: auth.userId,
      actorName: `${auth.fullName} (${formatRoleLabel(auth.role)})`,
      actorRole: auth.role,
      action: 'appointment.rescheduled',
      targetType: 'appointment',
      targetId: apt.apt_ref,
      summary: `Rescheduled ${apt.apt_ref} from ${apt.apt_date} ${apt.slot_time} → ${input.aptDate} ${input.slotTime}`,
      outcome: 'SUCCESS',
    });

    const patientUserId = authRepository.findUserIdByPatientId(auth.tenantId, apt.patient_id);
    notificationService.notifyUser(
      auth.tenantId,
      patientUserId,
      'appointment_rescheduled',
      `Appointment Rescheduled (${apt.apt_ref})`,
      `Updated to ${input.aptDate} at ${input.slotTime}.`
    );

    return { ok: true, apt_date: input.aptDate, slot_time: input.slotTime };
  },

  cancelAppointment(
    auth: AuthContext,
    aptId: string,
    reason: string,
    correlationId?: string
  ) {
    const apt = appointmentRepository.findById(auth.tenantId, aptId);
    if (!apt) {
      throw new NotFoundError('Appointment not found.');
    }
    if (auth.role === 'PATIENT' && apt.patient_id !== auth.patientId) {
      throw new ForbiddenError('You can only cancel your own appointments.');
    }
    if (auth.role === 'DOCTOR' && apt.doctor_id !== auth.doctorId) {
      throw new ForbiddenError('You can only manage your own appointments.');
    }

    if (apt.status === 'CANCELLED') {
      return { ok: true, idempotent: true };
    }
    if (apt.status === 'COMPLETED') {
      throw new AppError('Completed appointments cannot be cancelled.', 400, 'INVALID_STATUS');
    }

    withTransaction(() => {
      appointmentRepository.cancelAppointment(auth.tenantId, apt.id, nowIso());
    });

    logAudit({
      tenantId: auth.tenantId,
      correlationId,
      category: 'Queue & scheduling',
      actorUserId: auth.userId,
      actorName: `${auth.fullName} (${formatRoleLabel(auth.role)})`,
      actorRole: auth.role,
      action: 'appointment.cancelled',
      targetType: 'appointment',
      targetId: apt.apt_ref,
      summary: `Cancelled ${apt.apt_ref}`,
      reason,
      outcome: 'SUCCESS',
    });

    const patientUserId = authRepository.findUserIdByPatientId(auth.tenantId, apt.patient_id);
    notificationService.notifyUser(
      auth.tenantId,
      patientUserId,
      'appointment_cancelled',
      `Appointment Cancelled (${apt.apt_ref})`,
      `Your appointment on ${apt.apt_date} at ${apt.slot_time} was cancelled.`
    );

    return { ok: true };
  },

  markNoShow(
    auth: AuthContext,
    aptId: string,
    reason: string,
    correlationId?: string
  ) {
    const apt = appointmentRepository.findById(auth.tenantId, aptId);
    if (!apt) {
      throw new NotFoundError('Appointment not found.');
    }
    if (auth.role === 'DOCTOR' && apt.doctor_id !== auth.doctorId) {
      throw new ForbiddenError('You can only mark no-show for your own appointments.');
    }
    if (apt.status === 'NO_SHOW') {
      return { ok: true, idempotent: true };
    }
    if (apt.status === 'COMPLETED' || apt.status === 'CANCELLED') {
      throw new AppError(
        `Cannot mark appointment as no-show when status is ${apt.status}.`,
        400,
        'INVALID_STATUS'
      );
    }

    withTransaction(() => {
      appointmentRepository.markNoShow(auth.tenantId, apt.id, nowIso());
    });

    logAudit({
      tenantId: auth.tenantId,
      correlationId,
      category: 'Queue & scheduling',
      actorUserId: auth.userId,
      actorName: `${auth.fullName} (${formatRoleLabel(auth.role)})`,
      actorRole: auth.role,
      action: 'appointment.no_show',
      targetType: 'appointment',
      targetId: apt.apt_ref,
      summary: `Marked ${apt.apt_ref} as NO_SHOW`,
      reason,
      outcome: 'SUCCESS',
    });

    const patientUserId = authRepository.findUserIdByPatientId(auth.tenantId, apt.patient_id);
    notificationService.notifyUser(
      auth.tenantId,
      patientUserId,
      'appointment_no_show',
      `Appointment Marked No-Show (${apt.apt_ref})`,
      `Your appointment on ${apt.apt_date} at ${apt.slot_time} was marked no-show.`
    );

    return { ok: true };
  },

  updateDoctorAvailability(
    auth: AuthContext,
    doctorId: string,
    input: { sessionStatus?: 'IN_SESSION' | 'ON_BREAK' | 'ON_LEAVE'; slots?: string[] },
    correlationId?: string
  ) {
    if (auth.role === 'DOCTOR' && auth.doctorId !== doctorId) {
      throw new ForbiddenError('Doctors can only update their own availability.');
    }
    const doctor = doctorRepository.findById(auth.tenantId, doctorId);
    if (!doctor) {
      throw new NotFoundError('Doctor not found.');
    }

    doctorRepository.updateAvailability(auth.tenantId, doctorId, input);

    logAudit({
      tenantId: auth.tenantId,
      correlationId,
      category: 'Configuration',
      actorUserId: auth.userId,
      actorName: `${auth.fullName} (${formatRoleLabel(auth.role)})`,
      actorRole: auth.role,
      action: 'doctor.availability_updated',
      targetType: 'doctor',
      targetId: doctorId,
      summary: `Updated availability for ${doctor.full_name}`,
      outcome: 'SUCCESS',
    });

    return { ok: true };
  },
};
