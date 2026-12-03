import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../lib/api.ts';
import type { DoctorItem, PatientProfile, ScreenId } from '../types.ts';

interface QueueRow {
  id: string;
  token_number: string;
  appointment_id: string;
  patient_id: string;
  patient_name: string;
  patient_code: string;
  doctor_id: string;
  doctor_name: string;
  slot_time: string;
  check_in_time: string;
  visit_type: string;
  status: 'WAITING' | 'IN_CONSULTATION' | 'COMPLETED';
  emergency_priority: number;
  priority_reason: string;
}

interface BookedRow {
  appointment_id: string;
  apt_ref: string;
  patient_id: string;
  doctor_id: string;
  slot_time: string;
  visit_type: string;
  status: string;
  patient_name: string;
  patient_code: string;
  doctor_name: string;
  department_name: string;
}

interface ReceptionQueueScreenProps {
  onNavigate: (screen: ScreenId) => void;
  preselectedPatientId?: string;
}

export function ReceptionQueueScreen({ onNavigate, preselectedPatientId }: ReceptionQueueScreenProps) {
  const [queueItems, setQueueItems] = useState<QueueRow[]>([]);
  const [bookedToday, setBookedToday] = useState<BookedRow[]>([]);
  const [nextToken, setNextToken] = useState('T-017');
  const [doctors, setDoctors] = useState<DoctorItem[]>([]);
  const [patients, setPatients] = useState<PatientProfile[]>([]);
  const [doctorFilter, setDoctorFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Priority modal
  const [priorityTarget, setPriorityTarget] = useState<QueueRow | null>(null);
  const [priorityReason, setPriorityReason] = useState('');

  // Walk-in / New appointment modal
  const [modalMode, setModalMode] = useState<'walkin' | 'booking' | null>(
    preselectedPatientId ? 'walkin' : null
  );
  const [selectedPatientId, setSelectedPatientId] = useState(preselectedPatientId || '');
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [selectedDate, setSelectedDate] = useState('2026-12-03');
  const [selectedSlot, setSelectedSlot] = useState('');
  const [visitReason, setVisitReason] = useState('Outpatient consultation');
  const [submitting, setSubmitting] = useState(false);

  async function loadQueue(docFilter = doctorFilter) {
    setLoading(true);
    setError('');
    try {
      const qs = docFilter !== 'ALL' ? `?doctorId=${encodeURIComponent(docFilter)}` : '';
      const res = await apiFetch<{ items: QueueRow[]; bookedToday: BookedRow[]; nextTokenNumber: string }>(
        `/api/v1/queue${qs}`
      );
      setQueueItems(res.items);
      setBookedToday(res.bookedToday);
      setNextToken(res.nextTokenNumber);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load queue.');
    } finally {
      setLoading(false);
    }
  }

  async function loadReferenceData(date = selectedDate) {
    try {
      const [docRes, patRes] = await Promise.all([
        apiFetch<{ doctors: DoctorItem[] }>(`/api/v1/doctors?date=${encodeURIComponent(date)}`),
        apiFetch<{ items: PatientProfile[] }>('/api/v1/patients?limit=50'),
      ]);
      setDoctors(docRes.doctors);
      setPatients(patRes.items);
      if (!selectedDoctorId && docRes.doctors.length > 0) {
        setSelectedDoctorId(docRes.doctors[0].id);
        setSelectedSlot(docRes.doctors[0].availableSlots[0] || '');
      }
      if (!selectedPatientId && patRes.items.length > 0) {
        setSelectedPatientId(preselectedPatientId || patRes.items[0].id);
      }
    } catch {
      // handled in queue fetch
    }
  }

  useEffect(() => {
    void loadQueue(doctorFilter);
  }, [doctorFilter]);

  useEffect(() => {
    void loadReferenceData(selectedDate);
  }, [selectedDate]);

  async function handleCheckIn(appointmentId: string, patientName: string) {
    setError('');
    setFeedback('');
    try {
      const res = await apiFetch<{ queueEntry: { token_number: string }; idempotent?: boolean }>(
        '/api/v1/queue/check-in',
        {
          method: 'POST',
          body: JSON.stringify({ appointmentId }),
        }
      );
      setFeedback(
        res.idempotent
          ? `${patientName} is already checked in (Token #${res.queueEntry.token_number}).`
          : `Checked in ${patientName} → Assigned Token #${res.queueEntry.token_number}.`
      );
      await loadQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Check-in failed.');
    }
  }

  async function handleSendToRoom(entry: QueueRow) {
    setError('');
    setFeedback('');
    try {
      await apiFetch(`/api/v1/queue/${entry.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'IN_CONSULTATION' }),
      });
      setFeedback(`Token #${entry.token_number} (${entry.patient_name}) sent to consultation room.`);
      await loadQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update queue status.');
    }
  }

  async function handleApplyPriority(e: FormEvent) {
    e.preventDefault();
    if (!priorityTarget) return;
    setSubmitting(true);
    setError('');
    setFeedback('');
    try {
      await apiFetch(`/api/v1/queue/${priorityTarget.id}/priority`, {
        method: 'PATCH',
        body: JSON.stringify({
          emergencyPriority: true,
          reason: priorityReason,
        }),
      });
      setFeedback(`Emergency priority flagged for Token #${priorityTarget.token_number} (${priorityTarget.patient_name}).`);
      setPriorityTarget(null);
      setPriorityReason('');
      await loadQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not apply priority flag.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleModalSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setFeedback('');
    try {
      if (modalMode === 'walkin') {
        const res = await apiFetch<{ queueEntry: { token_number: string } }>('/api/v1/queue/check-in', {
          method: 'POST',
          body: JSON.stringify({
            patientId: selectedPatientId,
            doctorId: selectedDoctorId,
            reason: visitReason,
          }),
        });
        setFeedback(`Walk-in checked in → Token #${res.queueEntry.token_number}.`);
      } else {
        const res = await apiFetch<{ appointment: { apt_ref: string; slot_time: string } }>('/api/v1/appointments', {
          method: 'POST',
          body: JSON.stringify({
            patientId: selectedPatientId,
            doctorId: selectedDoctorId,
            aptDate: selectedDate,
            slotTime: selectedSlot,
            reason: visitReason,
            idempotencyKey: `rec_${Date.now()}_${selectedDoctorId}_${selectedSlot}`,
          }),
        });
        setFeedback(`Appointment ${res.appointment.apt_ref} confirmed for ${res.appointment.slot_time}.`);
        await loadReferenceData(selectedDate);
      }
      setModalMode(null);
      await loadQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operation failed.');
      await loadReferenceData(selectedDate);
    } finally {
      setSubmitting(false);
    }
  }

  const waitingNow = queueItems.filter((q) => q.status === 'WAITING').length;
  const inConsultation = queueItems.filter((q) => q.status === 'IN_CONSULTATION').length;
  const currentDoctorObj = doctors.find((d) => d.id === selectedDoctorId);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setModalMode('walkin')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low font-body text-label-lg"
        >
          <span className="material-symbols-outlined" aria-hidden="true">
            person_add
          </span>
          <span>Register walk-in</span>
        </button>
        <button
          type="button"
          onClick={() => setModalMode('booking')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-body text-label-lg"
        >
          <span className="material-symbols-outlined" aria-hidden="true">
            event_available
          </span>
          <span>New appointment</span>
        </button>
      </div>

      {/* Quick Queue Summary */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-4 flex items-center justify-between">
          <div>
            <p className="font-body text-label-md text-light-on-surface-variant">Waiting now</p>
            <p className="font-headline text-headline-lg text-light-on-surface tabular-nums mt-1">{waitingNow}</p>
          </div>
          <span className="material-symbols-outlined text-warning">hourglass_top</span>
        </div>
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-4 flex items-center justify-between">
          <div>
            <p className="font-body text-label-md text-light-on-surface-variant">In consultation</p>
            <p className="font-headline text-headline-lg text-light-on-surface tabular-nums mt-1">{inConsultation}</p>
          </div>
          <span className="material-symbols-outlined text-light-primary">stethoscope</span>
        </div>
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-4 flex items-center justify-between">
          <div>
            <p className="font-body text-label-md text-light-on-surface-variant">Next token number</p>
            <p className="font-headline text-headline-lg text-light-primary font-mono tabular-nums mt-1">
              {nextToken}
            </p>
          </div>
          <span className="material-symbols-outlined text-light-primary">confirmation_number</span>
        </div>
      </section>

      {feedback && (
        <div className="rounded p-3.5 bg-success-container text-on-success-container flex items-center gap-2 text-body-sm">
          <span className="material-symbols-outlined">check_circle</span>
          <span>{feedback}</span>
        </div>
      )}

      {error && (
        <div className="rounded p-3.5 bg-light-error-container text-light-on-error-container text-body-sm">
          {error}
        </div>
      )}

      {/* Doctor Filter & Live Queue Table */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
        <div className="px-5 py-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            Today&apos;s check-in &amp; token queue
          </h2>
          <select
            value={doctorFilter}
            onChange={(e) => setDoctorFilter(e.target.value)}
            className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-1.5 text-body-sm"
          >
            <option value="ALL">All doctors</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.fullName} ({d.departmentName})
              </option>
            ))}
          </select>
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
                  Doctor
                </th>
                <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                  Slot / Check-in
                </th>
                <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                  Status
                </th>
                <th scope="col" className="px-5 py-3 text-right font-body text-label-md text-light-on-surface-variant">
                  Front desk action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {loading && queueItems.length === 0 && bookedToday.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-6 text-center text-body-sm text-light-on-surface-variant">
                    Loading front desk queue...
                  </td>
                </tr>
              ) : (
                <>
                  {queueItems.map((entry) => {
                    const isEmergency = entry.emergency_priority === 1 && entry.status !== 'COMPLETED';
                    return (
                      <tr key={entry.id} className={isEmergency ? 'bg-light-error-container/20' : ''}>
                        <td className="px-5 py-3.5">
                          <span
                            className={`font-mono text-mono-md tabular-nums ${
                              isEmergency ? 'text-light-error' : 'text-light-on-surface'
                            }`}
                          >
                            {entry.token_number}
                          </span>
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-body text-body-md text-light-on-surface">{entry.patient_name}</p>
                          <p className="font-mono text-mono-sm text-light-on-surface-variant">{entry.patient_code}</p>
                        </td>
                        <td className="px-5 py-3.5 font-body text-body-md text-light-on-surface">
                          {entry.doctor_name}
                        </td>
                        <td className="px-5 py-3.5 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                          {entry.visit_type === 'WALK_IN'
                            ? `Walk-in • ${entry.check_in_time}`
                            : `${entry.slot_time} • In: ${entry.check_in_time}`}
                        </td>
                        <td className="px-5 py-3.5">
                          {isEmergency ? (
                            <span className="font-body text-label-sm px-2.5 py-0.5 rounded-full bg-light-error-container text-light-on-error-container whitespace-nowrap">
                              Emergency priority
                            </span>
                          ) : entry.status === 'IN_CONSULTATION' ? (
                            <span className="font-body text-label-sm px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container whitespace-nowrap">
                              In consultation
                            </span>
                          ) : entry.status === 'WAITING' ? (
                            <span className="font-body text-label-sm px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container whitespace-nowrap">
                              Checked in
                            </span>
                          ) : (
                            <span className="font-body text-label-sm px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container whitespace-nowrap">
                              Completed
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          {entry.status === 'WAITING' ? (
                            <div className="inline-flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => handleSendToRoom(entry)}
                                className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container"
                              >
                                Send to room
                              </button>
                              {!isEmergency && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPriorityTarget(entry);
                                    setPriorityReason('');
                                  }}
                                  className="text-light-primary hover:underline font-body text-label-md"
                                >
                                  Flag priority
                                </button>
                              )}
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onNavigate('reception-billing')}
                              className="text-light-primary hover:underline font-body text-label-md"
                            >
                              Prepare bill
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}

                  {bookedToday.map((apt) => (
                    <tr key={apt.appointment_id}>
                      <td className="px-5 py-3.5 font-mono text-mono-md text-light-on-surface-variant tabular-nums">
                        —
                      </td>
                      <td className="px-5 py-3.5">
                        <p className="font-body text-body-md text-light-on-surface">{apt.patient_name}</p>
                        <p className="font-mono text-mono-sm text-light-on-surface-variant">{apt.patient_code}</p>
                      </td>
                      <td className="px-5 py-3.5 font-body text-body-md text-light-on-surface">{apt.doctor_name}</td>
                      <td className="px-5 py-3.5 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                        {apt.slot_time} • Scheduled ({apt.apt_ref})
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="font-body text-label-sm px-2.5 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant">
                          Booked
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleCheckIn(apt.appointment_id, apt.patient_name)}
                          className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container"
                        >
                          Check in patient
                        </button>
                      </td>
                    </tr>
                  ))}
                </>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Emergency Priority Reason Modal */}
      {priorityTarget && (
        <div className="fixed inset-0 z-50 bg-light-inverse-surface/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleApplyPriority}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg max-w-md w-full p-6 flex flex-col gap-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Flag emergency priority ({priorityTarget.token_number})
              </h2>
              <button
                type="button"
                onClick={() => setPriorityTarget(null)}
                aria-label="Close"
                className="p-1.5 rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Operational queue priority requires a documented clinic reason and is recorded in the audit trail.
            </p>
            <label className="flex flex-col gap-1.5">
              <span className="font-body text-label-md text-light-on-surface">Mandatory reason *</span>
              <input
                type="text"
                required
                value={priorityReason}
                onChange={(e) => setPriorityReason(e.target.value)}
                placeholder="e.g., Acute chest discomfort / high fever"
                className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPriorityTarget(null)}
                className="px-4 py-2 rounded border border-light-outline-variant text-light-on-surface font-body text-label-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded bg-light-error text-light-on-error font-body text-label-lg disabled:opacity-60"
              >
                {submitting ? 'Applying...' : 'Confirm priority'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Walk-in / New Appointment Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 bg-light-inverse-surface/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleModalSubmit}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg max-w-md w-full p-6 flex flex-col gap-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                {modalMode === 'walkin' ? 'Register walk-in check-in' : 'Book new appointment'}
              </h2>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                aria-label="Close"
                className="p-1.5 rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="flex flex-col gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="font-body text-label-md text-light-on-surface">Patient *</span>
                <select
                  value={selectedPatientId}
                  onChange={(e) => setSelectedPatientId(e.target.value)}
                  className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                >
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} ({p.patient_code})
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-body text-label-md text-light-on-surface">Doctor *</span>
                <select
                  value={selectedDoctorId}
                  onChange={(e) => {
                    setSelectedDoctorId(e.target.value);
                    const doc = doctors.find((d) => d.id === e.target.value);
                    setSelectedSlot(doc?.availableSlots[0] || '');
                  }}
                  className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                >
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.fullName} — {d.departmentName} (₹{d.consultationFee})
                    </option>
                  ))}
                </select>
              </label>

              {modalMode === 'booking' && (
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1.5">
                    <span className="font-body text-label-md text-light-on-surface">Date *</span>
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-body text-label-md text-light-on-surface">Available slot *</span>
                    <select
                      value={selectedSlot}
                      onChange={(e) => setSelectedSlot(e.target.value)}
                      className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                    >
                      {(currentDoctorObj?.availableSlots || []).length === 0 ? (
                        <option value="">No slots free</option>
                      ) : (
                        currentDoctorObj?.availableSlots.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))
                      )}
                    </select>
                  </label>
                </div>
              )}

              <label className="flex flex-col gap-1.5">
                <span className="font-body text-label-md text-light-on-surface">Visit reason</span>
                <input
                  type="text"
                  value={visitReason}
                  onChange={(e) => setVisitReason(e.target.value)}
                  className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="px-4 py-2 rounded border border-light-outline-variant text-light-on-surface font-body text-label-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || (modalMode === 'booking' && !selectedSlot)}
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-body text-label-lg disabled:opacity-60"
              >
                {submitting ? 'Saving...' : modalMode === 'walkin' ? 'Check in & assign token' : 'Confirm booking'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
