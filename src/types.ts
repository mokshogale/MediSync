export type UserRole = 'ADMIN' | 'DOCTOR' | 'RECEPTIONIST' | 'PATIENT';

export type ScreenId =
  | 'admin-dashboard'
  | 'admin-staff'
  | 'admin-departments'
  | 'admin-reports'
  | 'doctor-queue'
  | 'doctor-consultation'
  | 'reception-queue'
  | 'reception-patients'
  | 'reception-billing'
  | 'patient-discovery'
  | 'patient-portal';

export interface AuthUser {
  id: string;
  tenantId: string;
  email: string;
  fullName: string;
  role: UserRole;
  departmentLabel?: string | null;
  patientId?: string | null;
  doctorId?: string | null;
}

export interface TenantInfo {
  id: string;
  name: string;
  city: string;
  timezone: string;
  currency: string;
}

export interface PatientProfile {
  id: string;
  patient_code: string;
  full_name: string;
  phone: string;
  age: number;
  gender: string;
  address: string;
  emergency_contact?: string;
  allergies: string;
}

export interface DoctorSlot {
  time: string;
  available: boolean;
}

export interface DoctorItem {
  id: string;
  fullName: string;
  departmentId: string;
  departmentName: string;
  specialization: string;
  qualification: string;
  experienceYears: number;
  roomNumber: string;
  consultationFee: number;
  avatarUrl: string;
  sessionStatus: string;
  slots: DoctorSlot[];
  availableSlots: string[];
}

export interface MedicationItem {
  medicine: string;
  dosage: string;
  duration: string;
}

export interface NotificationItem {
  id: string;
  event_type: string;
  title: string;
  message: string;
  is_read: number;
  created_at: string;
}
