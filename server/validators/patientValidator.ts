import { ValidationError } from '../utils/errors.ts';

export function validateCreatePatientInput(body: unknown) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const fullName = typeof b.fullName === 'string' ? b.fullName.trim() : '';
  const phone = typeof b.phone === 'string' ? b.phone.trim() : '';
  const age = Number(b.age);
  const gender = typeof b.gender === 'string' ? b.gender.trim() : '';
  const address = typeof b.address === 'string' ? b.address.trim().slice(0, 300) : '';
  const emergencyContact =
    typeof b.emergencyContact === 'string' ? b.emergencyContact.trim().slice(0, 120) : '';
  const confirmDuplicate = Boolean(b.confirmDuplicate);

  if (!fullName || fullName.length < 2 || !phone || !Number.isFinite(age) || age < 0 || age > 120 || !gender) {
    throw new ValidationError('Full name, valid mobile number, age (0-120), and gender are required.');
  }

  const normalizedPhone = phone.replace(/\D/g, '').slice(-10);
  if (normalizedPhone.length < 10) {
    throw new ValidationError('Please enter a valid 10-digit mobile number.');
  }

  return {
    fullName,
    phone,
    normalizedPhone,
    age: Math.floor(age),
    gender,
    address,
    emergencyContact,
    confirmDuplicate,
  };
}

export function validateUpdateOwnPatientProfileInput(body: unknown) {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const forbiddenFields = ['patient_code', 'patientCode', 'allergies', 'role', 'tenantId', 'tenant_id', 'patientId', 'id'];
  for (const key of forbiddenFields) {
    if (key in b) {
      throw new ValidationError(`Protected field '${key}' cannot be modified via patient self-service.`);
    }
  }

  const updates: {
    fullName?: string;
    phone?: string;
    age?: number;
    gender?: string;
    address?: string;
    emergencyContact?: string;
  } = {};

  if (b.fullName !== undefined) {
    const val = typeof b.fullName === 'string' ? b.fullName.trim() : '';
    if (val.length < 2 || val.length > 120) {
      throw new ValidationError('Full name must be between 2 and 120 characters.');
    }
    updates.fullName = val;
  }
  if (b.phone !== undefined) {
    const val = typeof b.phone === 'string' ? b.phone.trim() : '';
    if (val.replace(/\D/g, '').length < 10) {
      throw new ValidationError('Please enter a valid 10-digit mobile number.');
    }
    updates.phone = val;
  }
  if (b.age !== undefined) {
    const age = Number(b.age);
    if (!Number.isFinite(age) || age < 0 || age > 120) {
      throw new ValidationError('Age must be between 0 and 120.');
    }
    updates.age = Math.floor(age);
  }
  if (b.gender !== undefined) {
    const val = typeof b.gender === 'string' ? b.gender.trim() : '';
    if (!val || val.length > 32) {
      throw new ValidationError('Gender must be a valid non-empty value.');
    }
    updates.gender = val;
  }
  if (b.address !== undefined) {
    updates.address = typeof b.address === 'string' ? b.address.trim().slice(0, 300) : '';
  }
  if (b.emergencyContact !== undefined) {
    updates.emergencyContact =
      typeof b.emergencyContact === 'string' ? b.emergencyContact.trim().slice(0, 120) : '';
  }

  if (Object.keys(updates).length === 0) {
    throw new ValidationError('At least one editable profile field must be provided.');
  }

  return updates;
}
