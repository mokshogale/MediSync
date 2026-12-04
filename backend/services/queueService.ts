import crypto from 'node:crypto';
import { config } from '../config/env.ts';
import { formatRoleLabel } from '../constants/index.ts';
import { type AuthContext } from '../middlewares/auth.ts';
import { appointmentRepository } from '../repositories/appointmentRepository.ts';
import { logAudit, nextCounter, withTransaction } from '../repositories/auditRepository.ts';
import { authRepository } from '../repositories/authRepository.ts';
import { doctorRepository } from '../repositories/doctorRepository.ts';
import { queueRepository } from '../repositories/queueRepository.ts';
import { formatTime12hIst, nowIso } from '../utils/dates.ts';
import { AppError, ForbiddenError, NotFoundError } from '../utils/errors.ts';

export const queueService = {
  getQueue(auth: AuthContext, doctorIdQuery?: string) {
    const today = config.defaultFacilityDate;

    if (auth.role === 'PATIENT') {
      const myQueue = queueRepository.findPatientActiveEntry(
        auth.tenantId,
        auth.patientId || '__none__',
        today
      );
      if (!myQueue) {
        return { myEntry: null, aheadCount: 0, approximateWaitMin: null };
      }
      const aheadCount = queueRepository.countAhead(
        auth.tenantId,
        myQueue.doctor_id,
        today,
        myQueue.emergency_priority,
        myQueue.token_seq
      );
      const avgMins = myQueue.slot_duration_min || 15;
      return {
        myEntry: myQueue,
        aheadCount,
        approximateWaitMin: myQueue.status === 'IN_CONSULTATION' ? 0 : (aheadCount + 1) * avgMins,
      };
    }

    const effectiveDoctorFilter =
      auth.role === 'DOCTOR' && auth.doctorId
        ? auth.doctorId
        : doctorIdQuery && doctorIdQuery !== 'ALL'
        ? doctorIdQuery
        : null;

    const items = queueRepository.listStaffQueue(auth.tenantId, today, effectiveDoctorFilter);
    const bookedToday =
      auth.role === 'RECEPTIONIST' || auth.role === 'ADMIN'
        ? queueRepository.listBookedNotCheckedIn(auth.tenantId, today, effectiveDoctorFilter)
        : [];
    const currentSeq = queueRepository.getCurrentTokenCounter(auth.tenantId, today);
    const nextTokenNumber = `T-${String(currentSeq + 1).padStart(3, '0')}`;

    return { items, bookedToday, nextTokenNumber };
  },

  checkIn(
    auth: AuthContext,
    input: { appointmentId: string; patientId: string; doctorId: string; reason: string },
    correlationId?: string
  ) {
    const today = config.defaultFacilityDate;
    const now = nowIso();
    const checkInLabel = formatTime12hIst(new Date());

    // Path A: Check in existing booked appointment (idempotent)
    if (input.appointmentId) {
      const existingQ = queueRepository.findActiveByAppointment(auth.tenantId, input.appointmentId);
      if (existingQ) {
        return { queueEntry: existingQ, idempotent: true };
      }

      const apt = appointmentRepository.findById(auth.tenantId, input.appointmentId);
      if (!apt || apt.status !== 'BOOKED') {
        throw new AppError('Appointment is not eligible for check-in.', 400, 'INVALID_STATUS');
      }

      const { queueId, tokenNumber } = withTransaction(() => {
        const seq = nextCounter(auth.tenantId, `queue_token:${today}`);
        const tok = `T-${String(seq).padStart(3, '0')}`;
        const qId = `q_${crypto.randomUUID()}`;
        queueRepository.insertQueueEntry({
          id: qId,
          tenantId: auth.tenantId,
          queueDate: today,
          tokenNumber: tok,
          tokenSeq: seq,
          appointmentId: apt.id,
          patientId: apt.patient_id,
          doctorId: apt.doctor_id,
          checkInTime: checkInLabel,
          now,
        });
        queueRepository.markAppointmentCheckedIn(auth.tenantId, apt.id, now);
        return { queueId: qId, tokenNumber: tok };
      });

      logAudit({
        tenantId: auth.tenantId,
        correlationId,
        category: 'Queue & scheduling',
        actorUserId: auth.userId,
        actorName: `${auth.fullName} (${formatRoleLabel(auth.role)})`,
        actorRole: auth.role,
        action: 'queue.check_in',
        targetType: 'queue_entry',
        targetId: tokenNumber,
        summary: `Checked in ${apt.apt_ref} → Token #${tokenNumber}`,
        outcome: 'SUCCESS',
      });

      return { idempotent: false, queueEntry: { id: queueId, token_number: tokenNumber } };
    }

    // Path B: Walk-in registration & check-in (verify tenant ownership of patient & active doctor)
    const patient = authRepository.getPatientProfile(auth.tenantId, input.patientId);
    if (!patient) {
      throw new NotFoundError('Patient record not found.');
    }
    const doctor = doctorRepository.findById(auth.tenantId, input.doctorId);
    if (!doctor || doctor.status !== 'ACTIVE' || doctor.session_status === 'ON_LEAVE') {
      throw new AppError('Selected doctor is unavailable for walk-in check-in.', 400, 'DOCTOR_UNAVAILABLE');
    }

    const { queueId, tokenNumber, aptId } = withTransaction(() => {
      const aptSeq = nextCounter(auth.tenantId, 'apt_ref');
      const tokSeq = nextCounter(auth.tenantId, `queue_token:${today}`);
      const tok = `T-${String(tokSeq).padStart(3, '0')}`;
      const aId = `apt_${crypto.randomUUID()}`;
      const qId = `q_${crypto.randomUUID()}`;

      queueRepository.insertWalkInAppointment({
        id: aId,
        tenantId: auth.tenantId,
        aptRef: `APT-${aptSeq}`,
        patientId: input.patientId,
        doctorId: input.doctorId,
        aptDate: today,
        slotTime: `Walk-in ${checkInLabel}`,
        reason: input.reason,
        createdBy: auth.userId,
        now,
      });

      queueRepository.insertQueueEntry({
        id: qId,
        tenantId: auth.tenantId,
        queueDate: today,
        tokenNumber: tok,
        tokenSeq: tokSeq,
        appointmentId: aId,
        patientId: input.patientId,
        doctorId: input.doctorId,
        checkInTime: checkInLabel,
        now,
      });

      return { queueId: qId, tokenNumber: tok, aptId: aId };
    });

    logAudit({
      tenantId: auth.tenantId,
      correlationId,
      category: 'Queue & scheduling',
      actorUserId: auth.userId,
      actorName: `${auth.fullName} (${formatRoleLabel(auth.role)})`,
      actorRole: auth.role,
      action: 'queue.walkin_checkin',
      targetType: 'queue_entry',
      targetId: tokenNumber,
      summary: `Walk-in checked in → Token #${tokenNumber}`,
      outcome: 'SUCCESS',
    });

    return {
      idempotent: false,
      queueEntry: { id: queueId, token_number: tokenNumber, appointment_id: aptId },
    };
  },

  updateStatus(
    auth: AuthContext,
    queueId: string,
    newStatus: 'WAITING' | 'IN_CONSULTATION' | 'COMPLETED',
    correlationId?: string
  ) {
    const entry = queueRepository.findById(auth.tenantId, queueId);
    if (!entry) {
      throw new NotFoundError('Queue entry not found.');
    }
    if (auth.role === 'DOCTOR' && entry.doctor_id !== auth.doctorId) {
      throw new ForbiddenError('You can only update your own queue.');
    }

    const aptStatus = newStatus === 'WAITING' ? 'CHECKED_IN' : newStatus;
    withTransaction(() => {
      queueRepository.updateStatusWithAppointment(
        auth.tenantId,
        entry.id,
        entry.appointment_id,
        newStatus,
        aptStatus,
        nowIso()
      );
    });

    logAudit({
      tenantId: auth.tenantId,
      correlationId,
      category: 'Queue & scheduling',
      actorUserId: auth.userId,
      actorName: `${auth.fullName} (${formatRoleLabel(auth.role)})`,
      actorRole: auth.role,
      action: 'queue.status_changed',
      targetType: 'queue_entry',
      targetId: entry.token_number,
      summary: `Token #${entry.token_number}: ${entry.status} → ${newStatus}`,
      outcome: 'SUCCESS',
    });
  },

  updatePriority(
    auth: AuthContext,
    queueId: string,
    input: { emergencyPriority: number; reason: string },
    correlationId?: string
  ) {
    const entry = queueRepository.findById(auth.tenantId, queueId);
    if (!entry) {
      throw new NotFoundError('Queue entry not found.');
    }
    if (auth.role === 'DOCTOR' && entry.doctor_id !== auth.doctorId) {
      throw new ForbiddenError('You can only update priority for your own queue.');
    }

    queueRepository.updatePriority(
      auth.tenantId,
      entry.id,
      input.emergencyPriority,
      input.reason,
      auth.fullName,
      nowIso()
    );

    logAudit({
      tenantId: auth.tenantId,
      correlationId,
      category: 'Queue & scheduling',
      actorUserId: auth.userId,
      actorName: `${auth.fullName} (${formatRoleLabel(auth.role)})`,
      actorRole: auth.role,
      action: 'queue.priority_flag',
      targetType: 'queue_entry',
      targetId: entry.token_number,
      summary: `Token #${entry.token_number}`,
      reason: input.emergencyPriority ? `Reason: ${input.reason}` : 'Priority cleared',
      outcome: 'SUCCESS',
    });
  },
};
