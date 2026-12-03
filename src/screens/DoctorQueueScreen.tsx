import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api.ts';

interface QueueItem {
  id: string;
  token_number: string;
  appointment_id: string;
  patient_id: string;
  patient_name: string;
  patient_code: string;
  age: number;
  gender: string;
  allergies: string;
  check_in_time: string;
  slot_time: string;
  visit_type: string;
  reason: string;
  status: 'WAITING' | 'IN_CONSULTATION' | 'COMPLETED';
  emergency_priority: number;
  priority_reason: string;
  rx_number: string | null;
  rx_status: string | null;
}

interface DoctorQueueScreenProps {
  onOpenConsultation: (appointmentId?: string) => void;
}

export function DoctorQueueScreen({ onOpenConsultation }: DoctorQueueScreenProps) {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  async function loadQueue() {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ items: QueueItem[] }>('/api/v1/queue');
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load consultation queue.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadQueue();
  }, []);

  async function handleStartConsultation(item: QueueItem) {
    setBusyId(item.id);
    setError('');
    try {
      if (item.status === 'WAITING') {
        await apiFetch(`/api/v1/queue/${item.id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'IN_CONSULTATION' }),
        });
      }
      onOpenConsultation(item.appointment_id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start consultation.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancelNoShow(item: QueueItem) {
    setBusyId(item.id);
    setError('');
    try {
      await apiFetch(`/api/v1/appointments/${item.appointment_id}/cancel`, {
        method: 'PATCH',
        body: JSON.stringify({ reason: 'Marked no-show / cancelled by doctor' }),
      });
      await loadQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update appointment.');
    } finally {
      setBusyId(null);
    }
  }

  const activeItem = items.find((q) => q.status === 'IN_CONSULTATION') || items.find((q) => q.status === 'WAITING');
  const waitingCount = items.filter((q) => q.status === 'WAITING').length;
  const completedCount = items.filter((q) => q.status === 'COMPLETED').length;

  return (
    <div className="flex flex-col gap-6">
      {error && (
        <div className="rounded p-3.5 bg-light-error-container text-light-on-error-container flex items-center justify-between text-body-sm">
          <span>{error}</span>
          <button type="button" onClick={loadQueue} className="underline font-label">
            Retry
          </button>
        </div>
      )}

      {/* Now Serving Banner */}
      {activeItem ? (
        <section className="bg-light-primary text-light-on-primary rounded-md p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="px-4 py-2 rounded bg-light-primary-container text-center">
              <p className="font-body text-label-sm text-light-on-primary-container">
                {activeItem.status === 'IN_CONSULTATION' ? 'Current token' : 'Next in queue'}
              </p>
              <p className="font-mono text-headline-lg text-light-on-primary tabular-nums">
                {activeItem.token_number}
              </p>
            </div>
            <div>
              <h2 className="font-headline text-headline-sm text-light-on-primary">
                {activeItem.patient_name} • {activeItem.age} yrs, {activeItem.gender}
              </h2>
              <p className="font-body text-body-sm text-light-on-primary-container">
                {activeItem.patient_code} • {activeItem.reason || 'Consultation'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busyId === activeItem.id}
            onClick={() => handleStartConsultation(activeItem)}
            className="px-4 py-2 rounded bg-light-surface-container-lowest text-light-primary hover:bg-light-surface-container-low font-body text-label-lg"
          >
            {activeItem.status === 'IN_CONSULTATION' ? 'Resume notes' : 'Start consultation'}
          </button>
        </section>
      ) : (
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-headline text-headline-sm text-light-on-surface">No patients currently waiting</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
              Checked-in patients assigned to you will appear here automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={loadQueue}
            className="px-4 py-2 rounded border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low font-body text-label-md"
          >
            Refresh queue
          </button>
        </section>
      )}

      {/* Queue List */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
        <div className="px-5 py-4 border-b border-light-outline-variant flex items-center justify-between">
          <h2 className="font-headline text-headline-sm text-light-on-surface">Checked-in &amp; upcoming patients</h2>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            {completedCount} completed • {waitingCount} waiting
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                  Token
                </th>
                <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                  Patient
                </th>
                <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                  Check-in time
                </th>
                <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                  Status
                </th>
                <th scope="col" className="px-5 py-3 text-right font-body text-label-md text-light-on-surface-variant">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {loading && items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-6 text-center text-body-sm text-light-on-surface-variant">
                    Loading daily queue...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-6 text-center text-body-sm text-light-on-surface-variant">
                    No checked-in patients in today&apos;s session yet.
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const isEmergency = item.emergency_priority === 1 && item.status !== 'COMPLETED';
                  return (
                    <tr key={item.id} className={isEmergency ? 'bg-light-error-container/20' : ''}>
                      <td className="px-5 py-3.5">
                        <span
                          className={`font-mono text-mono-md tabular-nums ${
                            isEmergency
                              ? 'text-light-error'
                              : item.status === 'COMPLETED'
                              ? 'text-light-on-surface-variant'
                              : 'text-light-on-surface'
                          }`}
                        >
                          {item.token_number}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <p className="font-body text-body-md text-light-on-surface">
                          {item.patient_name} ({item.age}
                          {item.gender[0] || ''})
                        </p>
                        <p
                          className={`text-body-sm ${
                            isEmergency
                              ? 'font-body text-light-on-surface-variant'
                              : 'font-mono text-mono-sm text-light-on-surface-variant'
                          }`}
                        >
                          {isEmergency && item.priority_reason
                            ? `Priority reason: ${item.priority_reason}`
                            : item.patient_code}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                        {item.check_in_time}
                      </td>
                      <td className="px-5 py-3.5">
                        {isEmergency ? (
                          <span className="font-body text-label-sm px-2.5 py-0.5 rounded-full bg-light-error-container text-light-on-error-container whitespace-nowrap">
                            Emergency priority
                          </span>
                        ) : item.status === 'IN_CONSULTATION' ? (
                          <span className="font-body text-label-sm px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container whitespace-nowrap">
                            In consultation
                          </span>
                        ) : item.status === 'WAITING' ? (
                          <span className="font-body text-label-sm px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container whitespace-nowrap">
                            Waiting
                          </span>
                        ) : (
                          <span className="font-body text-label-sm px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container whitespace-nowrap">
                            Completed
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {item.status === 'COMPLETED' ? (
                          <div className="inline-flex items-center gap-3">
                            <span className="font-body text-body-sm text-light-on-surface-variant">
                              {item.rx_number ? `${item.rx_number} released` : 'Completed'}
                            </span>
                            <button
                              type="button"
                              onClick={() => onOpenConsultation(item.appointment_id)}
                              className="text-light-primary hover:underline font-body text-label-md"
                            >
                              View / amend
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-3">
                            {isEmergency || item.status === 'IN_CONSULTATION' ? (
                              <button
                                type="button"
                                disabled={busyId === item.id}
                                onClick={() => handleStartConsultation(item)}
                                className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container"
                              >
                                {item.status === 'IN_CONSULTATION' ? 'Open notes' : 'Start consultation'}
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={busyId === item.id}
                                  onClick={() => handleStartConsultation(item)}
                                  className="text-light-primary hover:underline font-body text-label-md"
                                >
                                  Start / Review history
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === item.id}
                                  onClick={() => handleCancelNoShow(item)}
                                  className="text-light-error hover:underline font-body text-label-sm"
                                >
                                  No-show
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
