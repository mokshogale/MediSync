import { ValidationError } from '../utils/errors.ts';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateDashboardRange(query: Record<string, unknown>): 'today' | '7d' | 'month' {
  const raw = typeof query.range === 'string' ? query.range : 'today';
  if (raw === '7d' || raw === 'month') return raw;
  return 'today';
}

export function validateInviteStaffInput(body: unknown) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const fullName = typeof b.fullName === 'string' ? b.fullName.trim() : '';
  const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
  const role: 'DOCTOR' | 'RECEPTIONIST' | null =
    b.role === 'DOCTOR' ? 'DOCTOR' : b.role === 'RECEPTIONIST' ? 'RECEPTIONIST' : null;
  const departmentId = typeof b.departmentId === 'string' ? b.departmentId.trim() : 'dept_gen_med';
  const roomNumber = typeof b.roomNumber === 'string' && b.roomNumber.trim() ? b.roomNumber.trim() : 'Room 205';
  const consultationFee = b.consultationFee !== undefined ? Number(b.consultationFee) : 500;

  if (!fullName || !EMAIL_RE.test(email) || !role) {
    throw new ValidationError('Full name, valid work email, and role (Doctor or Receptionist) are required.');
  }
  if (!Number.isFinite(consultationFee) || consultationFee < 0 || consultationFee > 100000) {
    throw new ValidationError('Consultation fee must be a valid non-negative amount.');
  }
  return { fullName, email, role, departmentId, roomNumber, consultationFee: Math.round(consultationFee) };
}

export function validateUpdateStaffInput(body: unknown) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  if ('role' in b || 'tenantId' in b || 'tenant_id' in b) {
    throw new ValidationError('Role and facility tenant cannot be modified via profile update.');
  }
  const status =
    b.status === 'ACTIVE' || b.status === 'DEACTIVATED' ? (b.status as 'ACTIVE' | 'DEACTIVATED') : undefined;
  const consultationFee =
    b.consultationFee !== undefined ? Number(b.consultationFee) : undefined;
  const roomNumber =
    typeof b.roomNumber === 'string' && b.roomNumber.trim() ? b.roomNumber.trim() : undefined;

  if (consultationFee !== undefined && (!Number.isFinite(consultationFee) || consultationFee < 0 || consultationFee > 100000)) {
    throw new ValidationError('Consultation fee must be a non-negative number.');
  }
  return {
    status,
    consultationFee: consultationFee !== undefined ? Math.round(consultationFee) : undefined,
    roomNumber,
  };
}

export function validateCreateDepartmentInput(body: unknown) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const name = typeof b.name === 'string' ? b.name.trim() : '';
  const description = typeof b.description === 'string' ? b.description.trim() : '';
  const baseFee = Number(b.baseFee);
  const slotDurationMin = Number(b.slotDurationMin ?? 15);
  const bufferMin = Number(b.bufferMin ?? 5);

  if (!name || !Number.isFinite(baseFee) || baseFee < 0 || baseFee > 100000) {
    throw new ValidationError('Valid department name and non-negative base fee are required.');
  }
  if (!Number.isFinite(slotDurationMin) || slotDurationMin < 5 || slotDurationMin > 120) {
    throw new ValidationError('Slot duration must be between 5 and 120 minutes.');
  }
  if (!Number.isFinite(bufferMin) || bufferMin < 0 || bufferMin > 60) {
    throw new ValidationError('Buffer minutes must be between 0 and 60.');
  }
  return {
    name,
    description: description || 'Outpatient specialty clinic',
    baseFee: Math.round(baseFee),
    slotDurationMin: Math.round(slotDurationMin),
    bufferMin: Math.round(bufferMin),
  };
}

export function validateUpdateDepartmentInput(body: unknown) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const baseFee = Number(b.baseFee);
  const slotDurationMin = Number(b.slotDurationMin ?? 15);
  const bufferMin = Number(b.bufferMin ?? 5);

  if (!Number.isFinite(baseFee) || baseFee < 0 || baseFee > 100000) {
    throw new ValidationError('Fee must be a non-negative number.');
  }
  if (!Number.isFinite(slotDurationMin) || slotDurationMin < 5 || slotDurationMin > 120) {
    throw new ValidationError('Slot duration must be between 5 and 120 minutes.');
  }
  if (!Number.isFinite(bufferMin) || bufferMin < 0 || bufferMin > 60) {
    throw new ValidationError('Buffer minutes must be between 0 and 60.');
  }
  return {
    baseFee: Math.round(baseFee),
    slotDurationMin: Math.round(slotDurationMin),
    bufferMin: Math.round(bufferMin),
  };
}
