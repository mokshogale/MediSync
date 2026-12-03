import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api.ts';

interface AuditRow {
  id: string;
  correlation_id: string;
  category: string;
  actor_name: string;
  actor_role: string | null;
  action: string;
  target_type: string;
  target_id: string;
  summary: string;
  reason: string;
  outcome: string;
  created_at: string;
}

interface OperationalReport {
  monthlyRevenue: number;
  paidBillsCount: number;
  busiestDay: string;
  checkInAdoptionPct: number;
  noShowPct: number;
  appointmentsPerDoctor: Array<{ full_name: string; department_name: string; apt_count: number }>;
  generatedAt: string;
  timezone: string;
}

export function AdminReportsScreen() {
  const [activeTab, setActiveTab] = useState<'audit' | 'reports'>('audit');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All categories');
  const [auditLogs, setAuditLogs] = useState<AuditRow[]>([]);
  const [report, setReport] = useState<OperationalReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadAudit() {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('q', search.trim());
      if (category !== 'All categories') params.set('category', category);
      const res = await apiFetch<{ items: AuditRow[] }>(`/api/v1/admin/audit-logs?${params.toString()}`);
      setAuditLogs(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load audit trail.');
    } finally {
      setLoading(false);
    }
  }

  async function loadReports() {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<OperationalReport>('/api/v1/admin/reports');
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load operational reports.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (activeTab === 'audit') {
      void loadAudit();
    } else {
      void loadReports();
    }
  }, [activeTab, search, category]);

  const formatIstTimestamp = (iso: string) => {
    try {
      return new Date(iso).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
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
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`px-4 py-2 rounded font-body text-label-lg transition-colors ${
              activeTab === 'audit'
                ? 'bg-light-primary text-light-on-primary'
                : 'border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface'
            }`}
          >
            Activity log
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('reports')}
            className={`px-4 py-2 rounded font-body text-label-lg transition-colors ${
              activeTab === 'reports'
                ? 'bg-light-primary text-light-on-primary'
                : 'border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface'
            }`}
          >
            Operational reports
          </button>
        </div>

        {report && activeTab === 'reports' && (
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Generated {formatIstTimestamp(report.generatedAt)} • {report.timezone}
          </span>
        )}
      </div>

      {error && (
        <div className="rounded p-3.5 bg-light-error-container text-light-on-error-container text-body-sm">
          {error}
        </div>
      )}

      {activeTab === 'audit' ? (
        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by actor, correlation ID, or target"
              className="w-full sm:w-80 rounded border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 text-body-md"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 text-body-md"
            >
              <option>All categories</option>
              <option>Authentication</option>
              <option>Access control</option>
              <option>Queue &amp; scheduling</option>
              <option>Billing</option>
              <option>Clinical</option>
              <option>Configuration</option>
              <option>Data governance</option>
              <option>Patient identity</option>
            </select>
          </div>

          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                      Timestamp (IST)
                    </th>
                    <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                      Actor &amp; role
                    </th>
                    <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                      Action
                    </th>
                    <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                      Target &amp; reason
                    </th>
                    <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                      Outcome
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {loading && auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-6 text-center text-body-sm text-light-on-surface-variant">
                        Loading audit log...
                      </td>
                    </tr>
                  ) : auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-6 text-center text-body-sm text-light-on-surface-variant">
                        No matching audit events found.
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map((ev) => {
                      const denied = ev.outcome === 'DENIED' || ev.outcome === 'CONFLICT';
                      return (
                        <tr key={ev.id}>
                          <td className="px-5 py-3.5 font-mono text-mono-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                            {formatIstTimestamp(ev.created_at)}
                          </td>
                          <td className="px-5 py-3.5 font-body text-body-md text-light-on-surface">
                            {ev.actor_name}
                          </td>
                          <td className="px-5 py-3.5 font-mono text-mono-sm text-light-on-surface">{ev.action}</td>
                          <td className="px-5 py-3.5 font-body text-body-sm text-light-on-surface-variant">
                            {ev.summary}
                            {ev.reason ? ` • ${ev.reason}` : ''}
                            <span className="block font-mono text-[11px] text-light-outline mt-0.5">
                              {ev.correlation_id}
                            </span>
                          </td>
                          <td className="px-5 py-3.5">
                            <span
                              className={`font-body text-label-sm px-2.5 py-0.5 rounded-full whitespace-nowrap ${
                                denied
                                  ? 'bg-light-error-container text-light-on-error-container'
                                  : 'bg-success-container text-on-success-container'
                              }`}
                            >
                              {ev.outcome === 'DENIED'
                                ? 'Denied'
                                : ev.outcome === 'CONFLICT'
                                ? 'Conflict'
                                : 'Success'}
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
        </section>
      ) : (
        <section className="flex flex-col gap-6">
          {report && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-5">
                  <p className="font-body text-label-md text-light-on-surface-variant">
                    Monthly revenue (Dec 2026 MTD)
                  </p>
                  <p className="font-headline text-headline-lg text-light-on-surface tabular-nums mt-2">
                    ₹{report.monthlyRevenue.toLocaleString('en-IN')}
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                    Reconciled across {report.paidBillsCount} paid bills
                  </p>
                </article>
                <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-5">
                  <p className="font-body text-label-md text-light-on-surface-variant">Busiest clinic day</p>
                  <p className="font-headline text-headline-lg text-light-on-surface mt-2">{report.busiestDay}</p>
                  <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                    Peak 10:00 AM – 12:30 PM
                  </p>
                </article>
                <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-5">
                  <p className="font-body text-label-md text-light-on-surface-variant">Check-in adoption</p>
                  <p className="font-headline text-headline-lg text-light-on-surface tabular-nums mt-2">
                    {report.checkInAdoptionPct}%
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                    Target ≥ 80% • {report.noShowPct}% no-show rate
                  </p>
                </article>
              </div>

              <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
                <div className="px-5 py-4 border-b border-light-outline-variant">
                  <h2 className="font-headline text-headline-sm text-light-on-surface">Appointments per doctor</h2>
                </div>
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                        Doctor
                      </th>
                      <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                        Department
                      </th>
                      <th scope="col" className="px-5 py-3 text-right font-body text-label-md text-light-on-surface-variant">
                        Active appointments
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {report.appointmentsPerDoctor.map((row) => (
                      <tr key={row.full_name}>
                        <td className="px-5 py-3.5 font-body text-body-md text-light-on-surface">{row.full_name}</td>
                        <td className="px-5 py-3.5 font-body text-body-md text-light-on-surface-variant">
                          {row.department_name}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono text-mono-md text-light-on-surface tabular-nums">
                          {row.apt_count}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
