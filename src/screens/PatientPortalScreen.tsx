import { useEffect, useState } from 'react';
import { ApiError, apiFetch, downloadAuthenticatedPdf } from '../lib/api.ts';
import type { DoctorItem, MedicationItem } from '../types.ts';

interface QueueStatusPayload {
  myEntry: {
    id: string;
    doctor_id: string;
    token_number: string;
    token_seq: number;
    status: 'WAITING' | 'IN_CONSULTATION' | 'COMPLETED';
    emergency_priority: number;
    doctor_name: string;
    room_number: string;
    department_name: string;
  } | null;
  aheadCount: number;
  approximateWaitMin: number | null;
}

interface PatientAppointmentRow {
  id: string;
  apt_ref: string;
  patient_id: string;
  doctor_id: string;
  apt_date: string;
  slot_time: string;
  visit_type: string;
  reason: string;
  status: 'BOOKED' | 'CHECKED_IN' | 'IN_CONSULTATION' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';
  doctor_name: string;
  department_name: string;
  room_number: string;
  consultation_fee: number;
  token_number: string | null;
  queue_status: string | null;
}

interface PatientPrescriptionRow {
  id: string;
  rx_number: string;
  version: number;
  status: 'RELEASED' | 'AMENDED';
  medications_json: string;
  released_at: string;
  diagnosis: string;
  doctor_name: string;
  department_name: string;
}

interface PatientBillRow {
  id: string;
  bill_number: string;
  doctor_name: string;
  total_amount: number;
  paid_amount: number;
  balance_due: number;
  status: 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'VOID';
  created_at: string;
  receipt_number: string | null;
  payment_method: string | null;
  recorded_by_name: string | null;
}

interface PatientPortalScreenProps {
  onOpenDiscovery: () => void;
}

function formatDateLabel(dateStr: string): string {
  const clean = dateStr.split(' ')[0];
  const parts = clean.split('-');
  if (parts.length !== 3) return dateStr;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mIdx = Number(parts[1]) - 1;
  return `${parts[2]} ${months[mIdx] || parts[1]} ${parts[0]}`;
}

function parseMedications(raw: string): MedicationItem[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MedicationItem[]) : [];
  } catch {
    return [];
  }
}

export function PatientPortalScreen({ onOpenDiscovery }: PatientPortalScreenProps) {
  const [activeTab, setActiveTab] = useState<'apts' | 'rx' | 'bills'>('apts');
  const [queueData, setQueueData] = useState<QueueStatusPayload>({
    myEntry: null,
    aheadCount: 0,
    approximateWaitMin: null,
  });
  const [appointments, setAppointments] = useState<PatientAppointmentRow[]>([]);
  const [prescriptions, setPrescriptions] = useState<PatientPrescriptionRow[]>([]);
  const [bills, setBills] = useState<PatientBillRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Reschedule modal state
  const [rescheduleTarget, setRescheduleTarget] = useState<PatientAppointmentRow | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState('2026-12-10');
  const [rescheduleSlots, setRescheduleSlots] = useState<Array<{ time: string; available: boolean }>>([]);
  const [rescheduleChosenSlot, setRescheduleChosenSlot] = useState('');
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [rescheduleError, setRescheduleError] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  // Cancel confirmation modal state
  const [cancelTarget, setCancelTarget] = useState<PatientAppointmentRow | null>(null);
  const [cancelReason, setCancelReason] = useState('Patient requested cancellation');

  async function loadPortalData() {
    setLoading(true);
    setError('');
    try {
      const [qRes, aptRes, portalRes] = await Promise.all([
        apiFetch<QueueStatusPayload>('/api/v1/queue'),
        apiFetch<{ items: PatientAppointmentRow[] }>('/api/v1/appointments'),
        apiFetch<{ prescriptions: PatientPrescriptionRow[]; bills: PatientBillRow[] }>('/api/v1/patient/portal'),
      ]);
      setQueueData(qRes);
      setAppointments(aptRes.items);
      setPrescriptions(portalRes.prescriptions);
      setBills(portalRes.bills);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your patient portal records.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadPortalData();
  }, []);

  async function loadSlotsForDoctor(doctorId: string, targetDate: string) {
    setLoadingSlots(true);
    setRescheduleError('');
    try {
      const res = await apiFetch<{ doctors: DoctorItem[] }>(
        `/api/v1/doctors?date=${encodeURIComponent(targetDate)}`
      );
      const doc = res.doctors.find((d) => d.id === doctorId);
      setRescheduleSlots(doc?.slots || []);
      const firstAvail = doc?.slots.find((s) => s.available)?.time || '';
      setRescheduleChosenSlot(firstAvail);
    } catch (err) {
      setRescheduleError(err instanceof Error ? err.message : 'Unable to fetch doctor slots.');
    } finally {
      setLoadingSlots(false);
    }
  }

  function openRescheduleModal(apt: PatientAppointmentRow) {
    setRescheduleTarget(apt);
    setRescheduleDate(apt.apt_date);
    setRescheduleError('');
    void loadSlotsForDoctor(apt.doctor_id, apt.apt_date);
  }

  async function handleConfirmReschedule() {
    if (!rescheduleTarget || !rescheduleChosenSlot) return;
    setBusyAction(true);
    setRescheduleError('');
    try {
      await apiFetch(`/api/v1/appointments/${rescheduleTarget.id}/reschedule`, {
        method: 'PATCH',
        body: JSON.stringify({
          aptDate: rescheduleDate,
          slotTime: rescheduleChosenSlot,
        }),
      });
      setFeedback(
        `Appointment ${rescheduleTarget.apt_ref} rescheduled to ${formatDateLabel(rescheduleDate)} at ${rescheduleChosenSlot}.`
      );
      setRescheduleTarget(null);
      await loadPortalData();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setRescheduleError(err.message);
        await loadSlotsForDoctor(rescheduleTarget.doctor_id, rescheduleDate);
      } else {
        setRescheduleError(err instanceof Error ? err.message : 'Unable to reschedule appointment.');
      }
    } finally {
      setBusyAction(false);
    }
  }

  async function handleConfirmCancel() {
    if (!cancelTarget) return;
    setBusyAction(true);
    setError('');
    try {
      await apiFetch(`/api/v1/appointments/${cancelTarget.id}/cancel`, {
        method: 'PATCH',
        body: JSON.stringify({ reason: cancelReason.trim() || 'Cancelled by patient' }),
      });
      setFeedback(`Appointment ${cancelTarget.apt_ref} has been cancelled and the slot released.`);
      setCancelTarget(null);
      await loadPortalData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel appointment.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDownloadRx(rx: PatientPrescriptionRow) {
    setError('');
    try {
      await downloadAuthenticatedPdf(`/api/v1/prescriptions/${rx.id}/pdf`, `${rx.rx_number}.pdf`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Prescription PDF download failed. Please retry.');
    }
  }

  async function handleDownloadReceipt(bill: PatientBillRow) {
    setError('');
    try {
      const filename = `${bill.receipt_number || bill.bill_number}.pdf`;
      await downloadAuthenticatedPdf(`/api/v1/bills/${bill.id}/receipt.pdf`, filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Receipt PDF download failed. Please retry.');
    }
  }

  const activeEntry = queueData.myEntry;

  return (
    <div className="flex flex-col gap-6">
      {/* Live Queue Token Card */}
      {activeEntry ? (
        <section className="bg-light-primary text-light-on-primary rounded-md p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="px-4 py-2 rounded bg-light-primary-container text-center">
              <p className="font-body text-label-sm text-light-on-primary-container">Your token</p>
              <p className="font-mono text-headline-lg text-light-on-primary tabular-nums">
                {activeEntry.token_number}
              </p>
            </div>
            <div>
              <h1 className="font-headline text-headline-sm text-light-on-primary">
                {activeEntry.status === 'IN_CONSULTATION'
                  ? `In consultation with ${activeEntry.doctor_name} (${activeEntry.room_number})`
                  : `Checked in for ${activeEntry.doctor_name} (${activeEntry.room_number})`}
              </h1>
              <p className="font-body text-body-sm text-light-on-primary-container">
                {activeEntry.status === 'IN_CONSULTATION'
                  ? 'Please proceed to the consultation room.'
                  : `Approximate wait: ~${queueData.approximateWaitMin ?? 15} mins (indicative, ${queueData.aheadCount} patient${queueData.aheadCount === 1 ? '' : 's'} ahead)`}
              </p>
            </div>
          </div>
          <span className="font-body text-label-sm px-3 py-1 rounded-full bg-light-surface-container-lowest text-light-primary">
            Status: {activeEntry.status === 'IN_CONSULTATION' ? 'In consultation' : 'Checked in'}
          </span>
        </section>
      ) : (
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-11 h-11 rounded bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center">
              <span className="material-symbols-outlined">confirmation_number</span>
            </div>
            <div>
              <h1 className="font-headline text-headline-sm text-light-on-surface">No active check-in token today</h1>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Your live token number and indicative wait estimate appear here once front desk checks you in.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenDiscovery}
            className="px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors"
          >
            <span className="font-body text-label-md">Book a consultation</span>
          </button>
        </section>
      )}

      {feedback && (
        <div
          role="status"
          className="rounded-md p-4 bg-success-container text-on-success-container flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined shrink-0">check_circle</span>
            <span className="font-body text-body-md">{feedback}</span>
          </div>
          <button type="button" onClick={() => setFeedback('')} className="text-on-success-container">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-md p-4 bg-light-error-container text-light-on-error-container flex items-center gap-2.5"
        >
          <span className="material-symbols-outlined shrink-0">error</span>
          <span className="font-body text-body-md">{error}</span>
        </div>
      )}

      {/* Tabs: Appointments / Prescriptions / Bills */}
      <div className="flex flex-wrap items-center gap-2 border-b border-light-outline-variant pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('apts')}
          className={`px-4 py-2 rounded transition-colors ${
            activeTab === 'apts'
              ? 'bg-light-primary text-light-on-primary'
              : 'border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low'
          }`}
        >
          <span className="font-body text-label-lg">Appointments ({appointments.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('rx')}
          className={`px-4 py-2 rounded transition-colors ${
            activeTab === 'rx'
              ? 'bg-light-primary text-light-on-primary'
              : 'border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low'
          }`}
        >
          <span className="font-body text-label-lg">Released prescriptions ({prescriptions.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('bills')}
          className={`px-4 py-2 rounded transition-colors ${
            activeTab === 'bills'
              ? 'bg-light-primary text-light-on-primary'
              : 'border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low'
          }`}
        >
          <span className="font-body text-label-lg">Bills &amp; receipts ({bills.length})</span>
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-36 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-5 animate-pulse"
            />
          ))}
        </div>
      ) : (
        <>
          {/* Appointments Panel */}
          {activeTab === 'apts' && (
            <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {appointments.length === 0 ? (
                <div className="md:col-span-2 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-8 text-center">
                  <p className="font-headline text-headline-sm text-light-on-surface">No appointments found</p>
                  <p className="font-body text-body-md text-light-on-surface-variant mt-1">
                    Book a consultation from Find a doctor to see your upcoming visits.
                  </p>
                </div>
              ) : (
                appointments.map((apt) => {
                  const statusBadge =
                    apt.status === 'CHECKED_IN' || apt.status === 'IN_CONSULTATION'
                      ? {
                          bg: 'bg-warning-container text-on-warning-container',
                          label: apt.status === 'IN_CONSULTATION' ? 'In consultation' : 'Checked in',
                        }
                      : apt.status === 'COMPLETED'
                      ? { bg: 'bg-success-container text-on-success-container', label: 'Completed' }
                      : apt.status === 'CANCELLED' || apt.status === 'NO_SHOW'
                      ? {
                          bg: 'bg-light-error-container text-light-on-error-container',
                          label: apt.status === 'CANCELLED' ? 'Cancelled' : 'No-show',
                        }
                      : { bg: 'bg-light-secondary-container text-light-on-secondary-container', label: 'Confirmed' };

                  return (
                    <article
                      key={apt.id}
                      className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <span className="font-mono text-mono-sm text-light-primary">
                            {formatDateLabel(apt.apt_date)} • {apt.slot_time}
                          </span>
                          <h2 className="font-body text-title-md text-light-on-surface mt-1">{apt.doctor_name}</h2>
                          <p className="font-body text-body-sm text-light-on-surface-variant">
                            {apt.department_name} • {apt.room_number} • {apt.apt_ref}
                          </p>
                        </div>
                        <span className={`font-body text-label-sm px-2.5 py-0.5 rounded-full whitespace-nowrap ${statusBadge.bg}`}>
                          {statusBadge.label}
                        </span>
                      </div>

                      <div className="pt-3 border-t border-light-outline-variant flex items-center justify-end gap-2">
                        {apt.token_number && (apt.status === 'CHECKED_IN' || apt.status === 'IN_CONSULTATION') && (
                          <span className="font-body text-body-sm text-light-on-surface-variant">
                            Token #{apt.token_number} active
                          </span>
                        )}
                        {apt.status === 'BOOKED' && (
                          <>
                            <button
                              type="button"
                              onClick={() => openRescheduleModal(apt)}
                              className="px-3 py-1.5 rounded border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low"
                            >
                              <span className="font-body text-label-md">Reschedule</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCancelTarget(apt);
                                setCancelReason('Patient requested cancellation');
                              }}
                              className="px-3 py-1.5 rounded border border-light-error text-light-error hover:bg-light-error-container"
                            >
                              <span className="font-body text-label-md">Cancel</span>
                            </button>
                          </>
                        )}
                        {apt.status === 'COMPLETED' && (
                          <span className="font-body text-body-sm text-light-on-surface-variant">
                            Visit completed
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })
              )}
            </section>
          )}

          {/* Released Prescriptions Panel */}
          {activeTab === 'rx' && (
            <section className="flex flex-col gap-4">
              {prescriptions.length === 0 ? (
                <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-8 text-center">
                  <p className="font-headline text-headline-sm text-light-on-surface">No released prescriptions yet</p>
                  <p className="font-body text-body-md text-light-on-surface-variant mt-1">
                    Only clinician-released prescriptions appear here; draft notes remain private to your doctor.
                  </p>
                </div>
              ) : (
                prescriptions.map((rx) => {
                  const meds = parseMedications(rx.medications_json);
                  return (
                    <div
                      key={rx.id}
                      className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-5 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-mono-sm text-light-primary">
                            {rx.rx_number} • Released {formatDateLabel(rx.released_at)}
                          </span>
                          {rx.version > 1 && (
                            <span className="font-mono text-label-sm px-2 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container">
                              v{rx.version} Amended
                            </span>
                          )}
                        </div>
                        <h2 className="font-body text-title-md text-light-on-surface mt-0.5">
                          {rx.doctor_name} ({rx.department_name})
                        </h2>
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          Diagnosis: {rx.diagnosis || 'Consultation summary'} • {meds.length} medication
                          {meds.length === 1 ? '' : 's'}
                        </p>
                        {meds.length > 0 && (
                          <div className="flex flex-wrap gap-2 mt-1.5">
                            {meds.map((m, i) => (
                              <span
                                key={`${rx.id}-med-${i}`}
                                className="font-body text-body-sm px-2.5 py-1 rounded bg-light-surface-container-low text-light-on-surface"
                              >
                                {m.medicine} ({m.dosage}, {m.duration})
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDownloadRx(rx)}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors shrink-0"
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          download
                        </span>
                        <span className="font-body text-label-md">Download PDF</span>
                      </button>
                    </div>
                  );
                })
              )}
            </section>
          )}

          {/* Bills & Receipts Panel */}
          {activeTab === 'bills' && (
            <section className="flex flex-col gap-4">
              {bills.length === 0 ? (
                <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-8 text-center">
                  <p className="font-headline text-headline-sm text-light-on-surface">No bills recorded yet</p>
                  <p className="font-body text-body-md text-light-on-surface-variant mt-1">
                    Receipts generated after clinic payments will be downloadable here.
                  </p>
                </div>
              ) : (
                bills.map((bill) => (
                  <div
                    key={bill.id}
                    className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-5 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div>
                      <span className="font-mono text-mono-sm text-light-primary">
                        {bill.receipt_number || bill.bill_number} • {formatDateLabel(bill.created_at)}
                      </span>
                      <h2 className="font-body text-title-md text-light-on-surface mt-0.5">
                        Consultation — {bill.doctor_name}
                      </h2>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        ₹{bill.total_amount.toFixed(2)} •{' '}
                        {bill.status === 'PAID'
                          ? `Paid via ${bill.payment_method || 'Cash'} (recorded by ${bill.recorded_by_name || 'Front Desk'})`
                          : `Balance due: ₹${bill.balance_due.toFixed(2)}`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDownloadReceipt(bill)}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low shrink-0"
                    >
                      <span className="material-symbols-outlined" aria-hidden="true">
                        receipt
                      </span>
                      <span className="font-body text-label-md">Download receipt</span>
                    </button>
                  </div>
                ))
              )}
            </section>
          )}
        </>
      )}

      {/* Reschedule Modal */}
      {rescheduleTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-6 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-headline text-headline-sm text-light-on-surface">Reschedule appointment</h3>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                  {rescheduleTarget.doctor_name} ({rescheduleTarget.apt_ref})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                className="text-light-on-surface-variant hover:text-light-on-surface"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            {rescheduleError && (
              <div role="alert" className="rounded p-3 bg-warning-container text-on-warning-container text-body-sm">
                {rescheduleError}
              </div>
            )}

            <label className="flex flex-col gap-1.5">
              <span className="font-body text-label-md text-light-on-surface">New appointment date</span>
              <input
                type="date"
                value={rescheduleDate}
                onChange={(e) => {
                  setRescheduleDate(e.target.value);
                  void loadSlotsForDoctor(rescheduleTarget.doctor_id, e.target.value);
                }}
                className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
              />
            </label>

            <div>
              <p className="font-body text-label-md text-light-on-surface mb-2">Available slots</p>
              {loadingSlots ? (
                <p className="text-body-sm text-light-on-surface-variant">Checking slot availability...</p>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {rescheduleSlots.map((slot) => (
                    <button
                      key={slot.time}
                      type="button"
                      disabled={!slot.available}
                      onClick={() => setRescheduleChosenSlot(slot.time)}
                      className={`px-2.5 py-2 rounded border ${
                        !slot.available
                          ? 'border-light-outline-variant bg-light-surface-container-low text-light-outline line-through cursor-not-allowed opacity-60'
                          : rescheduleChosenSlot === slot.time
                          ? 'border-light-primary bg-light-secondary-container text-light-on-secondary-container'
                          : 'border-light-outline-variant hover:border-light-primary'
                      }`}
                    >
                      <span className="font-mono text-mono-sm">{slot.time}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-light-outline-variant">
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                className="px-4 py-2 rounded border border-light-outline-variant text-light-on-surface"
              >
                <span className="font-body text-label-md">Keep current slot</span>
              </button>
              <button
                type="button"
                disabled={!rescheduleChosenSlot || busyAction}
                onClick={handleConfirmReschedule}
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60"
              >
                <span className="font-body text-label-md">
                  {busyAction ? 'Updating...' : 'Confirm reschedule'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-6 flex flex-col gap-4">
            <h3 className="font-headline text-headline-sm text-light-on-surface">Cancel appointment?</h3>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Cancel {cancelTarget.apt_ref} with {cancelTarget.doctor_name} on{' '}
              {formatDateLabel(cancelTarget.apt_date)} at {cancelTarget.slot_time}? The slot will be released
              immediately.
            </p>
            <label className="flex flex-col gap-1.5">
              <span className="font-body text-label-md text-light-on-surface">Reason (optional)</span>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2 border-t border-light-outline-variant">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="px-4 py-2 rounded border border-light-outline-variant text-light-on-surface"
              >
                <span className="font-body text-label-md">Back</span>
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={handleConfirmCancel}
                className="px-4 py-2 rounded bg-light-error text-light-on-error disabled:opacity-60"
              >
                <span className="font-body text-label-md">{busyAction ? 'Cancelling...' : 'Confirm cancel'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
