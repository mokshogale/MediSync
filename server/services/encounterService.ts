import crypto from 'node:crypto';
import { config } from '../config/env.ts';
import { formatRoleLabel } from '../constants/index.ts';
import { generatePrescriptionPdfBuffer } from '../integrations/pdf.ts';
import { type AuthContext } from '../middlewares/auth.ts';
import { logAudit, nextCounter, withTransaction } from '../repositories/auditRepository.ts';
import { authRepository } from '../repositories/authRepository.ts';
import { billingRepository } from '../repositories/billingRepository.ts';
import { doctorRepository } from '../repositories/doctorRepository.ts';
import { encounterRepository } from '../repositories/encounterRepository.ts';
import { notificationService } from '../services/notificationService.ts';
import { nowIso } from '../utils/dates.ts';
import { AppError, ForbiddenError, NotFoundError } from '../utils/errors.ts';
import type { CleanMedication } from '../validators/encounterValidator.ts';

export const encounterService = {
  getWorkspace(auth: AuthContext, query: { appointmentId?: string; patientId?: string }, correlationId?: string) {
    const doctorId = auth.doctorId || '';
    let targetApt;

    if (query.appointmentId) {
      targetApt = encounterRepository.findDoctorAppointment(auth.tenantId, doctorId, query.appointmentId);
    } else if (query.patientId) {
      targetApt = encounterRepository.findLatestDoctorPatientAppointment(auth.tenantId, doctorId, query.patientId);
    } else {
      targetApt = encounterRepository.findActiveDoctorConsultation(
        auth.tenantId,
        doctorId,
        config.defaultFacilityDate
      );
    }

    if (!targetApt) {
      return { activeConsultation: null };
    }

    const patient = encounterRepository.getPatientSummary(auth.tenantId, targetApt.patient_id);
    const queueEntry = encounterRepository.getActiveQueueForAppointment(auth.tenantId, targetApt.id) || null;
    const encounter = encounterRepository.findByAppointmentId(auth.tenantId, targetApt.id);
    const prescription = encounter
      ? encounterRepository.findPrescriptionByEncounterId(auth.tenantId, encounter.id)
      : undefined;
    const versions = prescription
      ? encounterRepository.listPrescriptionVersions(auth.tenantId, prescription.id)
      : [];
    const timeline = encounterRepository.listPatientTimeline(
      auth.tenantId,
      targetApt.patient_id,
      targetApt.id
    );

    logAudit({
      tenantId: auth.tenantId,
      correlationId,
      category: 'Clinical',
      actorUserId: auth.userId,
      actorName: `${auth.fullName} (Doctor)`,
      actorRole: auth.role,
      action: 'clinical.record_viewed',
      targetType: 'patient',
      targetId: targetApt.patient_id,
      summary: 'Doctor opened clinical workspace for appointment',
      outcome: 'SUCCESS',
    });

    return {
      activeConsultation: {
        appointment: targetApt,
        patient,
        queueEntry,
        encounter: encounter || {
          id: null,
          diagnosis: '',
          clinical_notes: '',
          outcome: 'PRESCRIPTION_ISSUED',
          follow_up_date: '2026-12-10',
          status: 'DRAFT',
        },
        prescription: prescription
          ? {
              ...prescription,
              medications: JSON.parse(prescription.medications_json || '[]'),
              versions,
            }
          : {
              id: null,
              rx_number: 'New draft',
              version: 1,
              status: 'DRAFT',
              medications: [],
              versions: [],
            },
        timeline,
      },
    };
  },

  saveEncounter(
    auth: AuthContext,
    input: {
      appointmentId: string;
      diagnosis: string;
      clinicalNotes: string;
      medications: CleanMedication[];
      release: boolean;
      scheduleFollowUp: boolean;
      followUpDate: string | null;
      amendmentReason: string;
    },
    correlationId?: string
  ) {
    const apt = encounterRepository.findDoctorAppointment(
      auth.tenantId,
      auth.doctorId || '',
      input.appointmentId
    );
    if (!apt) {
      throw new NotFoundError('Assigned appointment not found.');
    }

    const now = nowIso();
    const medsJson = JSON.stringify(input.medications);
    const outcome =
      input.medications.length > 0 ? 'PRESCRIPTION_ISSUED' : 'NO_PRESCRIPTION_REQUIRED';

    let encounterId = '';
    let rxId = '';
    let rxNumber = '';
    let rxVersion = 1;

    const rxStatus = withTransaction((): 'DRAFT' | 'RELEASED' | 'AMENDED' => {
      let nextStatus: 'DRAFT' | 'RELEASED' | 'AMENDED' = 'DRAFT';
      const existingEnc = encounterRepository.findByAppointmentId(auth.tenantId, apt.id);
      if (existingEnc) {
        encounterId = existingEnc.id;
        encounterRepository.updateEncounter({
          id: encounterId,
          tenantId: auth.tenantId,
          diagnosis: input.diagnosis,
          clinicalNotes: input.clinicalNotes,
          outcome,
          followUpDate: input.followUpDate,
          status: input.release ? 'COMPLETED' : existingEnc.status,
          now,
        });
      } else {
        encounterId = `enc_${crypto.randomUUID()}`;
        encounterRepository.insertEncounter({
          id: encounterId,
          tenantId: auth.tenantId,
          appointmentId: apt.id,
          patientId: apt.patient_id,
          doctorId: apt.doctor_id,
          visitDate: apt.apt_date,
          diagnosis: input.diagnosis,
          clinicalNotes: input.clinicalNotes,
          outcome,
          followUpDate: input.followUpDate,
          status: input.release ? 'COMPLETED' : 'DRAFT',
          now,
        });
      }

      const existingRx = encounterRepository.findPrescriptionByEncounterId(auth.tenantId, encounterId);
      if (existingRx) {
        rxId = existingRx.id;
        rxNumber = existingRx.rx_number;
        if (existingRx.status === 'RELEASED' || existingRx.status === 'AMENDED') {
          if (!input.amendmentReason) {
            throw new AppError(
              'An amendment reason is required when modifying an already released prescription.',
              400,
              'AMENDMENT_REASON_REQUIRED'
            );
          }
          rxVersion = existingRx.version + 1;
          nextStatus = 'AMENDED';
          encounterRepository.amendPrescription({
            id: rxId,
            tenantId: auth.tenantId,
            version: rxVersion,
            medicationsJson: medsJson,
            reason: input.amendmentReason,
            now,
          });
          encounterRepository.insertPrescriptionVersion({
            id: `rxv_${crypto.randomUUID()}`,
            prescriptionId: rxId,
            tenantId: auth.tenantId,
            version: rxVersion,
            medicationsJson: medsJson,
            diagnosisSnapshot: input.diagnosis,
            amendedBy: auth.fullName,
            reason: input.amendmentReason,
            now,
          });
        } else {
          nextStatus = input.release ? 'RELEASED' : 'DRAFT';
          rxVersion = existingRx.version;
          encounterRepository.updatePrescriptionDraft({
            id: rxId,
            tenantId: auth.tenantId,
            status: nextStatus,
            medicationsJson: medsJson,
            releasedAt: input.release ? now : null,
            now,
          });
          if (input.release) {
            encounterRepository.insertPrescriptionVersion({
              id: `rxv_${crypto.randomUUID()}`,
              prescriptionId: rxId,
              tenantId: auth.tenantId,
              version: 1,
              medicationsJson: medsJson,
              diagnosisSnapshot: input.diagnosis,
              amendedBy: auth.fullName,
              reason: 'Initial release',
              now,
            });
          }
        }
      } else {
        const rxSeq = nextCounter(auth.tenantId, 'rx_num');
        rxNumber = `RX-${rxSeq}`;
        rxId = `rx_${crypto.randomUUID()}`;
        nextStatus = input.release ? 'RELEASED' : 'DRAFT';
        encounterRepository.insertPrescription({
          id: rxId,
          tenantId: auth.tenantId,
          rxNumber,
          encounterId,
          patientId: apt.patient_id,
          doctorId: apt.doctor_id,
          status: nextStatus,
          medicationsJson: medsJson,
          releasedAt: input.release ? now : null,
          now,
        });
        if (input.release) {
          encounterRepository.insertPrescriptionVersion({
            id: `rxv_${crypto.randomUUID()}`,
            prescriptionId: rxId,
            tenantId: auth.tenantId,
            version: 1,
            medicationsJson: medsJson,
            diagnosisSnapshot: input.diagnosis,
            amendedBy: auth.fullName,
            reason: 'Initial release',
            now,
          });
        }
      }

      if (input.release) {
        encounterRepository.completeAppointmentAndQueue(auth.tenantId, apt.id, now);
        const existingBill = encounterRepository.findBillByEncounter(auth.tenantId, encounterId);
        if (!existingBill) {
          const doc = doctorRepository.findById(auth.tenantId, apt.doctor_id);
          const fee = doc?.consultation_fee || 500;
          const billSeq = nextCounter(auth.tenantId, 'bill_num');
          const billNumber = `BILL-2026-${String(billSeq).padStart(4, '0')}`;
          billingRepository.insertBill({
            id: `bill_${crypto.randomUUID()}`,
            tenantId: auth.tenantId,
            billNumber,
            encounterId,
            appointmentId: apt.id,
            patientId: apt.patient_id,
            doctorId: apt.doctor_id,
            lineItemsJson: JSON.stringify([
              {
                label: `${doc?.department_name || 'Consultation'} consultation`,
                code: 'CONSULT',
                amount: fee,
              },
            ]),
            subtotal: fee,
            adjustment: 0,
            totalAmount: fee,
            createdBy: auth.userId,
            now,
          });
        }
      }
      return nextStatus;
    });

    logAudit({
      tenantId: auth.tenantId,
      correlationId,
      category: 'Clinical',
      actorUserId: auth.userId,
      actorName: `${auth.fullName} (Doctor)`,
      actorRole: auth.role,
      action:
        rxStatus === 'AMENDED'
          ? 'prescription.amend'
          : input.release
          ? 'prescription.released'
          : 'encounter.draft_saved',
      targetType: 'prescription',
      targetId: rxNumber,
      summary:
        rxStatus === 'AMENDED'
          ? `${rxNumber} (v${rxVersion - 1} → v${rxVersion})`
          : `${rxNumber} (${rxStatus})`,
      reason: input.amendmentReason || '',
      outcome: 'SUCCESS',
    });

    if (input.release) {
      const patientUserId = authRepository.findUserIdByPatientId(auth.tenantId, apt.patient_id);
      notificationService.notifyUser(
        auth.tenantId,
        patientUserId,
        'prescription_released',
        `Prescription ${rxNumber} Released`,
        `${auth.fullName} released your digital prescription. You can download the PDF in My Portal.`
      );
    }

    return {
      ok: true,
      encounterId,
      prescription: { id: rxId, rx_number: rxNumber, version: rxVersion, status: rxStatus },
    };
  },

  async renderPrescriptionPdf(auth: AuthContext, rxId: string, correlationId?: string) {
    if (auth.role !== 'DOCTOR' && auth.role !== 'PATIENT') {
      throw new ForbiddenError('Not authorized to download clinical prescription PDFs.');
    }

    const rx = encounterRepository.findPrescriptionForPdf(auth.tenantId, rxId);
    if (!rx) {
      throw new NotFoundError('Document not found.');
    }

    if (auth.role === 'PATIENT' && rx.patient_id !== auth.patientId) {
      logAudit({
        tenantId: auth.tenantId,
        correlationId,
        category: 'Access control',
        actorUserId: auth.userId,
        actorName: `${auth.fullName} (Patient)`,
        actorRole: auth.role,
        action: 'permission.denied',
        targetType: 'prescription',
        targetId: rxId,
        summary: 'Blocked cross-patient prescription PDF access attempt',
        outcome: 'DENIED',
      });
      throw new ForbiddenError('Access denied.');
    }

    if (auth.role === 'PATIENT' && rx.status === 'DRAFT') {
      throw new AppError('Draft prescriptions are not accessible until released.', 403, 'NOT_RELEASED');
    }

    let buffer: Buffer;
    try {
      buffer = await generatePrescriptionPdfBuffer({
        facilityName: rx.facility_name,
        facilityCity: rx.facility_city,
        rxNumber: rx.rx_number,
        version: rx.version,
        status: rx.status,
        releasedAt: rx.released_at || nowIso(),
        patientName: rx.patient_name,
        patientCode: rx.patient_code,
        patientAgeGender: `${rx.age} yrs, ${rx.gender}`,
        allergies: rx.allergies,
        doctorName: rx.doctor_name,
        doctorQualification: rx.qualification,
        departmentName: rx.department_name,
        diagnosis: rx.diagnosis,
        clinicalNotes: rx.clinical_notes,
        medications: JSON.parse(rx.medications_json || '[]'),
        followUpDate: rx.follow_up_date,
      });
    } catch {
      throw new AppError('PDF generation failed. Please retry.', 500, 'PDF_ERROR');
    }

    logAudit({
      tenantId: auth.tenantId,
      correlationId,
      category: 'Data governance',
      actorUserId: auth.userId,
      actorName: `${auth.fullName} (${formatRoleLabel(auth.role)})`,
      actorRole: auth.role,
      action: 'document.downloaded',
      targetType: 'prescription',
      targetId: rx.rx_number,
      summary: `Downloaded ${rx.rx_number} PDF`,
      outcome: 'SUCCESS',
    });

    return { rxNumber: rx.rx_number, buffer };
  },

  getPatientPortal(auth: AuthContext) {
    const patientId = auth.patientId || '__none__';
    const prescriptions = encounterRepository.listReleasedPrescriptionsForPatient(auth.tenantId, patientId);
    const bills = billingRepository.listForPatientPortal(auth.tenantId, patientId);
    return { prescriptions, bills };
  },
};
