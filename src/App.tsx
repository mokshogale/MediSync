import { useEffect, useState } from 'react';
import { apiFetch, setAuthToken, setOnUnauthorized } from './lib/api.ts';
import type { AuthUser, PatientProfile, ScreenId, TenantInfo, UserRole } from './types.ts';
import { ShellLayout } from './components/ShellLayout.tsx';
import { SignInScreen } from './screens/SignInScreen.tsx';
import { AdminDashboardScreen } from './screens/AdminDashboardScreen.tsx';
import { AdminStaffScreen } from './screens/AdminStaffScreen.tsx';
import { AdminDepartmentsScreen } from './screens/AdminDepartmentsScreen.tsx';
import { AdminReportsScreen } from './screens/AdminReportsScreen.tsx';
import { DoctorQueueScreen } from './screens/DoctorQueueScreen.tsx';
import { DoctorConsultationScreen } from './screens/DoctorConsultationScreen.tsx';
import { ReceptionQueueScreen } from './screens/ReceptionQueueScreen.tsx';
import { ReceptionPatientsScreen } from './screens/ReceptionPatientsScreen.tsx';
import { ReceptionBillingScreen } from './screens/ReceptionBillingScreen.tsx';
import { PatientDiscoveryScreen } from './screens/PatientDiscoveryScreen.tsx';
import { PatientPortalScreen } from './screens/PatientPortalScreen.tsx';

const DEFAULT_SCREEN_BY_ROLE: Record<UserRole, ScreenId> = {
  ADMIN: 'admin-dashboard',
  DOCTOR: 'doctor-queue',
  RECEPTIONIST: 'reception-queue',
  PATIENT: 'patient-discovery',
};

const ROLE_ALLOWED_SCREENS: Record<UserRole, ScreenId[]> = {
  ADMIN: ['admin-dashboard', 'admin-staff', 'admin-departments', 'admin-reports'],
  DOCTOR: ['doctor-queue', 'doctor-consultation'],
  RECEPTIONIST: ['reception-queue', 'reception-patients', 'reception-billing'],
  PATIENT: ['patient-discovery', 'patient-portal'],
};

const SCREEN_HEADERS: Record<ScreenId, { title: string; subtitle: string }> = {
  'admin-dashboard': {
    title: 'Clinic Operations Dashboard',
    subtitle: 'Arogya Polyclinic & Diagnostics, Nashik • 03 Dec 2026',
  },
  'admin-staff': {
    title: 'Staff & Doctor Management',
    subtitle: 'Invite accounts, manage department rooms & fees, and revoke access',
  },
  'admin-departments': {
    title: 'Departments & Fee Settings',
    subtitle: 'Configure bookable departments, durations, buffers, and clinic fee schedules',
  },
  'admin-reports': {
    title: 'Reports & Activity Log',
    subtitle: 'Tamper-evident audit events, correlation IDs, and operational revenue trends',
  },
  'doctor-queue': {
    title: "Today's Consultation Queue",
    subtitle: 'General Medicine • Room 204 • 03 Dec 2026',
  },
  'doctor-consultation': {
    title: 'Consultation & Prescription Workspace',
    subtitle: 'Review longitudinal timeline, record encounter notes, and release digital Rx',
  },
  'reception-queue': {
    title: 'Front Desk & Check-In Queue',
    subtitle: 'Assign atomic daily tokens, manage walk-ins, and monitor waiting order',
  },
  'reception-patients': {
    title: 'Patient Registry & Registration',
    subtitle: 'Search by Patient ID, mobile, or name; register new patients with duplicate checks',
  },
  'reception-billing': {
    title: 'Billing & Receipts Workspace',
    subtitle: 'Server-calculated bills, manual payment confirmation, and printable PDF receipts',
  },
  'patient-discovery': {
    title: 'Book a consultation',
    subtitle: 'Arogya Polyclinic, Nashik • Real-time conflict-safe slot availability',
  },
  'patient-portal': {
    title: 'My Patient Portal',
    subtitle: 'Live queue status, upcoming visits, released prescriptions, and receipts',
  },
};

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [tenant, setTenant] = useState<TenantInfo | null>(null);
  const [patientProfile, setPatientProfile] = useState<PatientProfile | null>(null);
  const [activeScreen, setActiveScreen] = useState<ScreenId>('admin-dashboard');
  const [sessionNotice, setSessionNotice] = useState('');

  // Cross-screen contextual state
  const [conflictCount, setConflictCount] = useState(0);
  const [adminInviteDefault, setAdminInviteDefault] = useState(false);
  const [consultationAptId, setConsultationAptId] = useState<string | undefined>(undefined);
  const [preselectedPatientId, setPreselectedPatientId] = useState<string | undefined>(undefined);

  useEffect(() => {
    setOnUnauthorized(() => {
      setAuthToken(null);
      setUser(null);
      setTenant(null);
      setPatientProfile(null);
      setSessionNotice('Your session expired or was revoked. Please sign in again.');
    });
    return () => setOnUnauthorized(null);
  }, []);

  async function handleAuthenticated(nextUser: AuthUser, nextTenant: TenantInfo) {
    setSessionNotice('');
    setUser(nextUser);
    setTenant(nextTenant);
    setAdminInviteDefault(false);
    setConsultationAptId(undefined);
    setPreselectedPatientId(undefined);
    setActiveScreen(DEFAULT_SCREEN_BY_ROLE[nextUser.role]);

    try {
      const me = await apiFetch<{ patientProfile: PatientProfile | null }>('/api/v1/auth/me');
      setPatientProfile(me.patientProfile || null);
    } catch {
      setPatientProfile(null);
    }
  }

  async function handleLogout() {
    try {
      await apiFetch('/api/v1/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session state regardless
    } finally {
      setAuthToken(null);
      setUser(null);
      setTenant(null);
      setPatientProfile(null);
      setConsultationAptId(undefined);
      setPreselectedPatientId(undefined);
    }
  }

  function handleNavigate(target: ScreenId) {
    if (!user) return;
    const allowed = ROLE_ALLOWED_SCREENS[user.role];
    if (!allowed.includes(target)) {
      setActiveScreen(DEFAULT_SCREEN_BY_ROLE[user.role]);
      return;
    }
    if (target !== 'admin-staff') setAdminInviteDefault(false);
    if (target !== 'reception-queue') setPreselectedPatientId(undefined);
    setActiveScreen(target);
  }

  if (!user || !tenant) {
    return (
      <div className="min-h-screen flex flex-col">
        {sessionNotice && (
          <div
            role="alert"
            className="bg-warning-container text-on-warning-container px-6 py-3 text-body-sm text-center border-b border-light-outline-variant"
          >
            {sessionNotice}
          </div>
        )}
        <SignInScreen onAuthenticated={handleAuthenticated} />
      </div>
    );
  }

  const resolvedScreen = ROLE_ALLOWED_SCREENS[user.role].includes(activeScreen)
    ? activeScreen
    : DEFAULT_SCREEN_BY_ROLE[user.role];

  const headerMeta = SCREEN_HEADERS[resolvedScreen];

  const headerRight =
    resolvedScreen === 'admin-dashboard' ? (
      <>
        <span className="font-body text-label-sm px-3 py-1.5 rounded-full bg-success-container text-on-success-container whitespace-nowrap">
          {conflictCount} slot conflicts
        </span>
        <button
          type="button"
          onClick={() => {
            setAdminInviteDefault(true);
            setActiveScreen('admin-staff');
          }}
          className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors"
        >
          <span className="material-symbols-outlined">person_add</span>
          <span className="font-body text-label-md">Invite staff</span>
        </button>
      </>
    ) : resolvedScreen === 'doctor-queue' ? (
      <button
        type="button"
        onClick={() => {
          setConsultationAptId(undefined);
          setActiveScreen('doctor-consultation');
        }}
        className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors"
      >
        <span className="material-symbols-outlined">clinical_notes</span>
        <span className="font-body text-label-md">Open consultation</span>
      </button>
    ) : resolvedScreen === 'reception-queue' ? (
      <button
        type="button"
        onClick={() => handleNavigate('reception-patients')}
        className="inline-flex items-center gap-2 px-4 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container-low"
      >
        <span className="material-symbols-outlined text-light-primary">person_add</span>
        <span className="font-body text-label-md text-light-on-surface">Register patient</span>
      </button>
    ) : undefined;

  return (
    <ShellLayout
      user={user}
      tenant={tenant}
      patientProfile={patientProfile}
      activeScreen={resolvedScreen}
      onNavigate={handleNavigate}
      onLogout={handleLogout}
      headerTitle={headerMeta.title}
      headerSubtitle={headerMeta.subtitle}
      headerRight={headerRight}
    >
      {resolvedScreen === 'admin-dashboard' && (
        <AdminDashboardScreen onNavigate={handleNavigate} onConflictCount={setConflictCount} />
      )}
      {resolvedScreen === 'admin-staff' && <AdminStaffScreen openInviteDefault={adminInviteDefault} />}
      {resolvedScreen === 'admin-departments' && <AdminDepartmentsScreen />}
      {resolvedScreen === 'admin-reports' && <AdminReportsScreen />}

      {resolvedScreen === 'doctor-queue' && (
        <DoctorQueueScreen
          onOpenConsultation={(aptId) => {
            setConsultationAptId(aptId);
            setActiveScreen('doctor-consultation');
          }}
        />
      )}
      {resolvedScreen === 'doctor-consultation' && (
        <DoctorConsultationScreen
          appointmentId={consultationAptId}
          onBackToQueue={() => setActiveScreen('doctor-queue')}
        />
      )}

      {resolvedScreen === 'reception-queue' && (
        <ReceptionQueueScreen onNavigate={handleNavigate} preselectedPatientId={preselectedPatientId} />
      )}
      {resolvedScreen === 'reception-patients' && (
        <ReceptionPatientsScreen
          onBookPatient={(patientId) => {
            setPreselectedPatientId(patientId);
            setActiveScreen('reception-queue');
          }}
        />
      )}
      {resolvedScreen === 'reception-billing' && <ReceptionBillingScreen />}

      {resolvedScreen === 'patient-discovery' && (
        <PatientDiscoveryScreen
          facilityLabel={`${tenant.name}, ${tenant.city}`}
          onOpenPortal={() => setActiveScreen('patient-portal')}
        />
      )}
      {resolvedScreen === 'patient-portal' && (
        <PatientPortalScreen onOpenDiscovery={() => setActiveScreen('patient-discovery')} />
      )}
    </ShellLayout>
  );
}
