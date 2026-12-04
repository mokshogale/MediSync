export type UserRole = 'ADMIN' | 'DOCTOR' | 'RECEPTIONIST' | 'PATIENT';

export const USER_ROLES = ['ADMIN', 'DOCTOR', 'RECEPTIONIST', 'PATIENT'] as const;

export const ALLOWED_PAYMENT_METHODS = [
  'Cash (at desk)',
  'UPI / QR (confirmed at desk)',
  'Card POS (at desk)',
  'Bank Transfer',
  'Cash',
  'UPI',
  'Card',
] as const;

export const QUEUE_ALLOWED_STATUSES = ['WAITING', 'IN_CONSULTATION', 'COMPLETED'] as const;

export function formatRoleLabel(role: UserRole): string {
  switch (role) {
    case 'ADMIN':
      return 'Admin';
    case 'DOCTOR':
      return 'Doctor';
    case 'RECEPTIONIST':
      return 'Receptionist';
    case 'PATIENT':
      return 'Patient';
  }
}
