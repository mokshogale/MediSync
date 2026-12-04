import crypto from 'node:crypto';
import { formatRoleLabel } from '../constants/index.ts';
import { type AuthContext } from '../middlewares/auth.ts';
import { logAudit, nextCounter, withTransaction } from '../repositories/auditRepository.ts';
import { patientRepository } from '../repositories/patientRepository.ts';
import { nowIso, parsePagination } from '../utils/dates.ts';
import { ConflictError, NotFoundError } from '../utils/errors.ts';

export const patientService = {
  searchPatients(tenantId: string, query: Record<string, unknown>) {
    const q = typeof query.q === 'string' ? query.q.trim().toLowerCase() : '';
    const { page, limit, offset } = parsePagination(query, 25, 100);

    const rows = patientRepository.listByTenant(tenantId);
    const filtered = q
      ? rows.filter(
          (p) =>
            p.full_name.toLowerCase().includes(q) ||
            p.patient_code.toLowerCase().includes(q) ||
            p.phone.replace(/\s+/g, '').includes(q.replace(/\s+/g, ''))
        )
      : rows;

    return {
      items: filtered.slice(offset, offset + limit),
      total: filtered.length,
      pagination: {
        page,
        limit,
        total: filtered.length,
        totalPages: Math.max(1, Math.ceil(filtered.length / limit)),
      },
    };
  },

  registerPatient(
    auth: AuthContext,
    input: {
      fullName: string;
      phone: string;
      normalizedPhone: string;
      age: number;
      gender: string;
      address: string;
      emergencyContact: string;
      confirmDuplicate: boolean;
    },
    correlationId?: string
  ) {
    if (!input.confirmDuplicate) {
      const potentialMatch = patientRepository.findDuplicateByNormalizedPhone(
        auth.tenantId,
        input.normalizedPhone
      );
      if (potentialMatch) {
        throw new ConflictError(
          `Potential duplicate patient found: ${potentialMatch.full_name} (${potentialMatch.patient_code}). Review before creating a new record.`,
          'POSSIBLE_DUPLICATE',
          { duplicateCandidate: potentialMatch }
        );
      }
    }

    const now = nowIso();
    const { patientId, patientCode } = withTransaction(() => {
      const seq = nextCounter(auth.tenantId, 'patient_code');
      const code = `MS-2026-${String(seq).padStart(4, '0')}`;
      const id = `pat_${crypto.randomUUID()}`;
      patientRepository.insert({
        id,
        tenantId: auth.tenantId,
        patientCode: code,
        fullName: input.fullName,
        phone: input.phone,
        age: input.age,
        gender: input.gender,
        address: input.address,
        emergencyContact: input.emergencyContact,
        now,
      });
      return { patientId: id, patientCode: code };
    });

    logAudit({
      tenantId: auth.tenantId,
      correlationId,
      category: 'Patient identity',
      actorUserId: auth.userId,
      actorName: `${auth.fullName} (${formatRoleLabel(auth.role)})`,
      actorRole: auth.role,
      action: 'patient.created',
      targetType: 'patient',
      targetId: patientCode,
      summary: `Registered patient ${input.fullName} (${patientCode})`,
      outcome: 'SUCCESS',
    });

    return {
      patient: {
        id: patientId,
        patient_code: patientCode,
        full_name: input.fullName,
        phone: input.phone,
        age: input.age,
        gender: input.gender,
        address: input.address,
        emergency_contact: input.emergencyContact,
      },
    };
  },

  getOwnProfile(auth: AuthContext) {
    const profile = auth.patientId
      ? patientRepository.findById(auth.tenantId, auth.patientId)
      : undefined;
    if (!profile) {
      throw new NotFoundError('Patient profile not found.');
    }
    return { profile };
  },

  updateOwnProfile(
    auth: AuthContext,
    updates: {
      fullName?: string;
      phone?: string;
      age?: number;
      gender?: string;
      address?: string;
      emergencyContact?: string;
    },
    correlationId?: string
  ) {
    if (!auth.patientId) {
      throw new NotFoundError('Patient profile not found.');
    }
    const existing = patientRepository.findById(auth.tenantId, auth.patientId);
    if (!existing) {
      throw new NotFoundError('Patient profile not found.');
    }

    withTransaction(() => {
      patientRepository.updateEditableProfile(auth.tenantId, auth.patientId!, auth.userId, updates);
    });

    const changedKeys = Object.keys(updates).join(', ');
    logAudit({
      tenantId: auth.tenantId,
      correlationId,
      category: 'Patient identity',
      actorUserId: auth.userId,
      actorName: `${updates.fullName || auth.fullName} (Patient)`,
      actorRole: auth.role,
      action: 'patient.profile_updated',
      targetType: 'patient',
      targetId: existing.patient_code,
      summary: `Patient updated permitted profile fields (${changedKeys})`,
      outcome: 'SUCCESS',
    });

    return { profile: patientRepository.findById(auth.tenantId, auth.patientId)! };
  },
};
