import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import type { ScreenId } from '../types.ts';

interface DashboardData {
  range: string;
  kpis: {
    totalAppointments: number;
    checkedInCount: number;
    walkInsCount: number;
    completedVisits: number;
    prescriptionsReleased: number;
    recordedCollections: number;
    pendingCollections: number;
    pendingBillsCount: number;
    activeDoctors: number;
    totalDoctors: number;
    slotConflicts: number;
  };
  doctorWorkload: Array<{
    id: string;
    full_name: string;
    department_name: string;
    session_status: string;
    status: string;
    completed_q: number;
    total_q: number;
  }>;
  exceptions: Array<{
    id: string;
    category: string;
    actor_name: string;
    action: string;
    target_id: string;
    summary: string;
    reason: string;
    created_at: string;
  }>;
}

interface AdminDashboardScreenProps {
  onNavigate: (screen: ScreenId) => void;
  onConflictCount?: (count: number) => void;
}

export function AdminDashboardScreen({ onNavigate, onConflictCount }: AdminDashboardScreenProps) {
  const [range, setRange] = useState<'today' | '7d' | 'month'>('today');
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadDashboard(selectedRange: 'today' | '7d' | 'month') {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<DashboardData>(`/api/v1/admin/dashboard?range=${selectedRange}`);
      setData(res);
      onConflictCount?.(res.kpis.slotConflicts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDashboard(range);
  }, [range]);

  const formatIstTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
    } catch {
      return iso;
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Date Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          {(
            [
              { id: 'today', label: 'Today' },
              { id: '7d', label: 'Last 7 days' },
              { id: 'month', label: 'This month' },
            ] as const
          ).map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setRange(btn.id)}
              className={`px-3 py-1.5 rounded transition-colors ${
                range === btn.id
                  ? 'bg-light-primary text-light-on-primary'
                  : 'border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:bg-light-surface-container-low'
              }`}
            >
              <span className="font-body text-label-md">{btn.label}</span>
            </button>
          ))}
        </div>
        <span className="font-body text-body-sm text-light-on-surface-variant">
          North Star: {data ? data.kpis.completedVisits : '—'} end-to-end visits recorded in selected window
        </span>
      </div>

      {error && (
        <div className="rounded-md p-4 bg-light-error-container text-light-on-error-container flex items-center justify-between gap-3">
          <span className="text-body-md">{error}</span>
          <button type="button" onClick={() => loadDashboard(range)} className="text-label-md underline">
            Retry
          </button>
        </div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-28 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-5 animate-pulse"
            />
          ))}
        </div>
      ) : (
        data && (
          <>
            {/* KPI Row */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
              <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-5 flex flex-col justify-between gap-3">
                <header className="flex items-center justify-between gap-2">
                  <h2 className="font-body text-label-md text-light-on-surface-variant">Total appointments</h2>
                  <span className="material-symbols-outlined text-light-primary" aria-hidden="true">
                    calendar_today
                  </span>
                </header>
                <div>
                  <p className="font-headline text-headline-lg text-light-on-surface tabular-nums">
                    {data.kpis.totalAppointments}
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                    {data.kpis.checkedInCount} checked in • {data.kpis.walkInsCount} walk-ins
                  </p>
                </div>
              </article>

              <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-5 flex flex-col justify-between gap-3">
                <header className="flex items-center justify-between gap-2">
                  <h2 className="font-body text-label-md text-light-on-surface-variant">Completed visits</h2>
                  <span className="material-symbols-outlined text-success" aria-hidden="true">
                    task_alt
                  </span>
                </header>
                <div>
                  <p className="font-headline text-headline-lg text-light-on-surface tabular-nums">
                    {data.kpis.completedVisits}
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                    {data.kpis.prescriptionsReleased} prescriptions released
                  </p>
                </div>
              </article>

              <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-5 flex flex-col justify-between gap-3">
                <header className="flex items-center justify-between gap-2">
                  <h2 className="font-body text-label-md text-light-on-surface-variant">Recorded collections</h2>
                  <span className="material-symbols-outlined text-light-primary" aria-hidden="true">
                    payments
                  </span>
                </header>
                <div>
                  <p className="font-headline text-headline-lg text-light-on-surface tabular-nums">
                    ₹{data.kpis.recordedCollections.toLocaleString('en-IN')}
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                    Manual cash/UPI recorded • ₹{data.kpis.pendingCollections.toLocaleString('en-IN')} pending
                  </p>
                </div>
              </article>

              <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-5 flex flex-col justify-between gap-3">
                <header className="flex items-center justify-between gap-2">
                  <h2 className="font-body text-label-md text-light-on-surface-variant">Active doctors</h2>
                  <span className="material-symbols-outlined text-light-primary" aria-hidden="true">
                    stethoscope
                  </span>
                </header>
                <div>
                  <p className="font-headline text-headline-lg text-light-on-surface tabular-nums">
                    {data.kpis.activeDoctors} / {data.kpis.totalDoctors}
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                    {data.kpis.totalDoctors - data.kpis.activeDoctors === 0
                      ? 'All facility doctors active today'
                      : `${data.kpis.totalDoctors - data.kpis.activeDoctors} doctor on leave`}
                  </p>
                </div>
              </article>
            </section>

            {/* Two-Column Operations View */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Doctor Load & Queue Summary */}
              <div className="lg:col-span-7 bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
                <div className="px-5 py-4 border-b border-light-outline-variant flex items-center justify-between">
                  <h2 className="font-headline text-headline-sm text-light-on-surface">Doctor session workload</h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('admin-staff')}
                    className="text-light-primary hover:underline font-body text-label-md"
                  >
                    Manage doctors
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                      <tr>
                        <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                          Doctor
                        </th>
                        <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                          Department
                        </th>
                        <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                          Queue
                        </th>
                        <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                          Status
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant">
                      {data.doctorWorkload.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-5 py-6 text-center text-body-sm text-light-on-surface-variant">
                            No active doctors configured.
                          </td>
                        </tr>
                      ) : (
                        data.doctorWorkload.map((doc) => {
                          const onBreak = doc.session_status === 'ON_BREAK' || doc.session_status === 'ON_LEAVE';
                          return (
                            <tr key={doc.id}>
                              <td className="px-5 py-3.5 font-body text-body-md text-light-on-surface">
                                {doc.full_name}
                              </td>
                              <td className="px-5 py-3.5 font-body text-body-md text-light-on-surface-variant">
                                {doc.department_name}
                              </td>
                              <td className="px-5 py-3.5 font-mono text-mono-md text-light-on-surface tabular-nums">
                                {doc.completed_q} / {doc.total_q}
                              </td>
                              <td className="px-5 py-3.5">
                                <span
                                  className={`font-body text-label-sm px-2.5 py-0.5 rounded-full whitespace-nowrap ${
                                    onBreak
                                      ? 'bg-warning-container text-on-warning-container'
                                      : 'bg-success-container text-on-success-container'
                                  }`}
                                >
                                  {doc.session_status === 'ON_BREAK'
                                    ? 'On break'
                                    : doc.session_status === 'ON_LEAVE'
                                    ? 'On leave'
                                    : 'In session'}
                                </span>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Exceptions & Audit Highlights */}
              <div className="lg:col-span-5 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-5 flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-headline text-headline-sm text-light-on-surface">Operational exceptions</h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('admin-reports')}
                    className="text-light-primary hover:underline font-body text-label-md"
                  >
                    View audit log
                  </button>
                </div>

                <div className="flex flex-col gap-3">
                  {data.kpis.pendingBillsCount > 0 && (
                    <div className="p-3.5 rounded border border-light-outline-variant bg-light-surface-container-low flex items-start gap-3">
                      <span className="material-symbols-outlined text-warning mt-0.5" aria-hidden="true">
                        receipt_long
                      </span>
                      <div>
                        <p className="font-body text-label-md text-light-on-surface">
                          {data.kpis.pendingBillsCount} bill{data.kpis.pendingBillsCount > 1 ? 's' : ''} awaiting payment
                          confirmation
                        </p>
                        <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                          Total ₹{data.kpis.pendingCollections.toLocaleString('en-IN')} from completed consultations
                        </p>
                      </div>
                    </div>
                  )}

                  {data.exceptions.map((ev) => {
                    const isPriority = ev.action === 'queue.priority_flag' || ev.action === 'auth.login_failure';
                    return (
                      <div
                        key={ev.id}
                        className="p-3.5 rounded border border-light-outline-variant bg-light-surface-container-low flex items-start gap-3"
                      >
                        <span
                          className={`material-symbols-outlined mt-0.5 ${
                            isPriority ? 'text-light-error' : 'text-light-primary'
                          }`}
                          aria-hidden="true"
                        >
                          {ev.action === 'queue.priority_flag'
                            ? 'priority_high'
                            : ev.action === 'prescription.amend'
                            ? 'verified_user'
                            : 'shield'}
                        </span>
                        <div>
                          <p className="font-body text-label-md text-light-on-surface">
                            {ev.action === 'queue.priority_flag'
                              ? 'Emergency priority flag applied'
                              : ev.action === 'prescription.amend'
                              ? 'Prescription amendment recorded'
                              : ev.action === 'staff.deactivate'
                              ? 'Staff account deactivated'
                              : 'Authentication alert'}
                          </p>
                          <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                            {ev.summary} {ev.reason ? `• ${ev.reason}` : ''} • {ev.actor_name} at{' '}
                            {formatIstTime(ev.created_at)}
                          </p>
                        </div>
                      </div>
                    );
                  })}

                  {data.exceptions.length === 0 && data.kpis.pendingBillsCount === 0 && (
                    <p className="text-body-sm text-light-on-surface-variant py-4 text-center">
                      No operational exceptions flagged in this period.
                    </p>
                  )}
                </div>
              </div>
            </section>
          </>
        )
      )}
    </div>
  );
}
