import { useState, type ReactNode } from 'react';
import type { AuthUser, NotificationItem, PatientProfile, ScreenId, TenantInfo } from '../types.ts';
import { AvatarImg } from './AvatarImg.tsx';
import { apiFetch } from '../lib/api.ts';

const ARJUN_AVATAR =
  'https://lh3.googleusercontent.com/aida/ALJJyrCpDEoiBDiUNSq7HBzQJjs3oPTa83vLYqor_L37Kfcg5xUFIZoAj9XuLgsM0_rP8pe1fjA1TrJaeMQbTcyMNE45yGsAhMnGBLLTmmBuelanLeqmUyD3zNGGSl9R1reBO1PZKDe4ZyVwfTlUzjrUkYat-PneOlLQxFShKWDHRT7DV5xAQ1BJLZceKmOcuJt6F4_glUHIu_ZV5kMfTjg0FPKmNoTVRBxKDo-whwImGSYWo6zT6Ivx';

interface ShellLayoutProps {
  user: AuthUser;
  tenant: TenantInfo;
  patientProfile?: PatientProfile | null;
  activeScreen: ScreenId;
  onNavigate: (screen: ScreenId) => void;
  onLogout: () => void;
  headerTitle: string;
  headerSubtitle: string;
  headerRight?: ReactNode;
  children: ReactNode;
}

export function ShellLayout({
  user,
  tenant,
  patientProfile,
  activeScreen,
  onNavigate,
  onLogout,
  headerTitle,
  headerSubtitle,
  headerRight,
  children,
}: ShellLayoutProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loadingNotif, setLoadingNotif] = useState(false);

  async function toggleNotifications() {
    const next = !notifOpen;
    setNotifOpen(next);
    if (next) {
      setLoadingNotif(true);
      try {
        const res = await apiFetch<{ items: NotificationItem[] }>('/api/v1/notifications');
        setNotifications(res.items);
      } catch {
        // silent fallback
      } finally {
        setLoadingNotif(false);
      }
    }
  }

  async function markRead(id: string) {
    try {
      await apiFetch(`/api/v1/notifications/${id}/read`, { method: 'PATCH' });
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: 1 } : n)));
    } catch {
      // ignore
    }
  }

  // Patient Top-Nav Shell (matches Doctor_Discovery___Booking.html & Patient_Portal.html)
  if (user.role === 'PATIENT') {
    return (
      <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface">
        <header className="sticky top-0 z-20 bg-light-surface-container-lowest border-b border-light-outline-variant px-6 py-4 no-print">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-6">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded bg-light-primary text-light-on-primary flex items-center justify-center">
                  <span className="material-symbols-outlined">local_hospital</span>
                </div>
                <span className="font-headline text-title-md text-light-on-surface whitespace-nowrap">MediSync</span>
              </div>
              <nav aria-label="Patient navigation" className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('patient-discovery')}
                  className={`px-3.5 py-2 rounded whitespace-nowrap transition-colors ${
                    activeScreen === 'patient-discovery'
                      ? 'bg-light-secondary-container text-light-on-secondary-container'
                      : 'text-light-on-surface-variant hover:bg-light-surface-container-low'
                  }`}
                >
                  <span className="font-body text-label-lg">Find a doctor</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('patient-portal')}
                  className={`px-3.5 py-2 rounded whitespace-nowrap transition-colors ${
                    activeScreen === 'patient-portal'
                      ? 'bg-light-secondary-container text-light-on-secondary-container'
                      : 'text-light-on-surface-variant hover:bg-light-surface-container-low'
                  }`}
                >
                  <span className="font-body text-label-lg">My portal</span>
                </button>
              </nav>
            </div>

            <div className="flex items-center gap-3 relative">
              <button
                type="button"
                aria-label="Notifications"
                onClick={toggleNotifications}
                className="p-2 rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined">notifications</span>
              </button>
              <div className="text-right">
                <p className="font-body text-label-md text-light-on-surface">{user.fullName}</p>
                <p className="font-mono text-mono-sm text-light-on-surface-variant">
                  {patientProfile?.patient_code || 'Patient'}
                </p>
              </div>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Sign out"
                title="Sign out"
                className="p-2 rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined">logout</span>
              </button>

              {notifOpen && (
                <div className="absolute right-0 top-12 w-80 bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-lg p-4 z-50">
                  <div className="flex items-center justify-between pb-2 border-b border-light-outline-variant">
                    <span className="font-body text-label-md text-light-on-surface">Notifications</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-light-on-surface-variant hover:text-light-on-surface"
                    >
                      <span className="material-symbols-outlined">close</span>
                    </button>
                  </div>
                  <div className="mt-2 max-h-64 overflow-y-auto divide-y divide-light-outline-variant">
                    {loadingNotif && <p className="py-3 text-body-sm text-light-on-surface-variant">Loading...</p>}
                    {!loadingNotif && notifications.length === 0 && (
                      <p className="py-3 text-body-sm text-light-on-surface-variant">No notifications yet.</p>
                    )}
                    {notifications.map((n) => (
                      <div key={n.id} className="py-2.5 flex items-start justify-between gap-2">
                        <div>
                          <p className="text-label-md text-light-on-surface">{n.title}</p>
                          <p className="text-body-sm text-light-on-surface-variant mt-0.5">{n.message}</p>
                        </div>
                        {n.is_read === 0 && (
                          <button
                            type="button"
                            onClick={() => markRead(n.id)}
                            className="text-label-sm text-light-primary hover:underline shrink-0"
                          >
                            Mark read
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="flex-1 p-6 max-w-7xl w-full mx-auto flex flex-col gap-6">{children}</main>
      </div>
    );
  }

  // Staff Sidebar Shell (Admin, Doctor, Receptionist)
  const navItems: Array<{ id: ScreenId; label: string; icon: string }> =
    user.role === 'ADMIN'
      ? [
          { id: 'admin-dashboard', label: 'Dashboard', icon: 'dashboard' },
          { id: 'admin-staff', label: 'Staff & doctors', icon: 'badge' },
          { id: 'admin-departments', label: 'Departments & fees', icon: 'medical_services' },
          { id: 'admin-reports', label: 'Reports & audit', icon: 'assessment' },
        ]
      : user.role === 'DOCTOR'
      ? [
          { id: 'doctor-queue', label: "Today's queue", icon: 'format_list_numbered' },
          { id: 'doctor-consultation', label: 'Consultation', icon: 'clinical_notes' },
        ]
      : [
          { id: 'reception-queue', label: 'Front desk & queue', icon: 'queue' },
          { id: 'reception-patients', label: 'Patient registry', icon: 'group' },
          { id: 'reception-billing', label: 'Bills & receipts', icon: 'receipt_long' },
        ];

  const subtitleLabel =
    user.role === 'ADMIN'
      ? tenant.name.replace(' & Diagnostics', '')
      : user.role === 'DOCTOR'
      ? 'Room 204 • Gen. Med.'
      : 'Front Desk';

  const roleSubtitle =
    user.role === 'ADMIN' ? 'Clinic Admin' : user.role === 'DOCTOR' ? 'MD, General Med.' : 'Receptionist';

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-light-surface text-light-on-surface">
      <aside className="w-full lg:w-64 shrink-0 bg-light-surface-container-lowest border-b lg:border-b-0 lg:border-r border-light-outline-variant flex flex-col justify-between p-5 gap-6 no-print">
        <div className="flex flex-col gap-6">
          <div className="flex items-center gap-3 px-2">
            <div className="w-9 h-9 rounded bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined">local_hospital</span>
            </div>
            <div className="min-w-0">
              <p className="font-headline text-title-md text-light-on-surface truncate">MediSync</p>
              <p className="font-body text-body-sm text-light-on-surface-variant truncate">{subtitleLabel}</p>
            </div>
          </div>

          <nav aria-label={`${user.role.toLowerCase()} navigation`} className="flex flex-col gap-1">
            {navItems.map((item) => {
              const active = activeScreen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded text-left transition-colors ${
                    active
                      ? 'bg-light-secondary-container text-light-on-secondary-container'
                      : 'text-light-on-surface-variant hover:bg-light-surface-container-low'
                  }`}
                >
                  <span className="material-symbols-outlined">{item.icon}</span>
                  <span className="font-body text-label-lg whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-4 border-t border-light-outline-variant flex items-center justify-between gap-2 px-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {user.role === 'DOCTOR' && (
              <AvatarImg
                src={ARJUN_AVATAR}
                alt={user.fullName}
                initials="AM"
                className="w-8 h-8 rounded-full object-cover shrink-0"
              />
            )}
            <div className="min-w-0">
              <p className="font-body text-label-md text-light-on-surface truncate">{user.fullName}</p>
              <p className="font-body text-body-sm text-light-on-surface-variant truncate">{roleSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            aria-label="Sign out"
            title="Sign out"
            className="p-2 rounded text-light-on-surface-variant hover:bg-light-surface-container-low shrink-0"
          >
            <span className="material-symbols-outlined">logout</span>
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-light-surface-container-lowest border-b border-light-outline-variant px-6 py-4 flex flex-wrap items-center justify-between gap-4 no-print">
          <div>
            <h1 className="font-headline text-headline-md text-light-on-surface">{headerTitle}</h1>
            <p className="font-body text-body-sm text-light-on-surface-variant">{headerSubtitle}</p>
          </div>
          {headerRight && <div className="flex items-center gap-3 flex-wrap">{headerRight}</div>}
        </header>

        <main className="p-6 flex flex-col gap-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
