import { useEffect, useMemo, useState } from 'react';
import { ApiError, apiFetch } from '../lib/api.ts';
import { AvatarImg } from '../components/AvatarImg.tsx';
import type { DoctorItem } from '../types.ts';

interface PatientDiscoveryScreenProps {
  facilityLabel: string;
  onOpenPortal: () => void;
}

function getInitials(name: string): string {
  return name
    .replace(/^Dr\.\s*/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

function formatShortDate(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mIdx = Number(parts[1]) - 1;
  return `${parts[2]} ${months[mIdx] || parts[1]} ${parts[0]}`;
}

function formatDayMonth(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mIdx = Number(parts[1]) - 1;
  return `${parts[2]} ${months[mIdx] || parts[1]}`;
}

export function PatientDiscoveryScreen({ facilityLabel, onOpenPortal }: PatientDiscoveryScreenProps) {
  const [allDoctors, setAllDoctors] = useState<DoctorItem[]>([]);
  const [department, setDepartment] = useState('All departments');
  const [date, setDate] = useState('2026-12-03');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Track selected slot per doctor card
  const [selectedSlots, setSelectedSlots] = useState<Record<string, string>>({});
  const [bookingDoctorId, setBookingDoctorId] = useState<string | null>(null);
  const [idempotencyKeys, setIdempotencyKeys] = useState<Record<string, string>>({});

  const [confirmation, setConfirmation] = useState<{
    aptRef: string;
    doctorName: string;
    aptDate: string;
    slotTime: string;
  } | null>(null);
  const [conflictMessage, setConflictMessage] = useState('');

  async function loadDoctors(targetDate = date) {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ date: string; doctors: DoctorItem[] }>(
        `/api/v1/doctors?date=${encodeURIComponent(targetDate)}`
      );
      setAllDoctors(res.doctors);
      // Pre-select first available slot on first load for convenience when none chosen
      setSelectedSlots((prev) => {
        const next: Record<string, string> = {};
        for (const doc of res.doctors) {
          const existing = prev[doc.id];
          if (existing && doc.availableSlots.includes(existing)) {
            next[doc.id] = existing;
          }
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load doctor availability.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDoctors(date);
  }, [date]);

  const departments = useMemo(() => {
    const names = Array.from(new Set(allDoctors.map((d) => d.departmentName))).sort();
    return ['All departments', ...names];
  }, [allDoctors]);

  const visibleDoctors = useMemo(() => {
    if (department === 'All departments') return allDoctors;
    return allDoctors.filter((d) => d.departmentName === department);
  }, [allDoctors, department]);

  function handleSelectSlot(doctorId: string, slotTime: string) {
    setConflictMessage('');
    setSelectedSlots((prev) => ({ ...prev, [doctorId]: slotTime }));
    const slotIdKey = `${doctorId}|${date}|${slotTime}`;
    setIdempotencyKeys((prev) => ({
      ...prev,
      [slotIdKey]: prev[slotIdKey] || `book_${crypto.randomUUID()}`,
    }));
  }

  async function handleConfirmBooking(doc: DoctorItem) {
    const slotTime = selectedSlots[doc.id];
    if (!slotTime || doc.sessionStatus === 'ON_LEAVE') return;

    const slotIdKey = `${doc.id}|${date}|${slotTime}`;
    const idemKey = idempotencyKeys[slotIdKey] || `book_${crypto.randomUUID()}`;
    setIdempotencyKeys((prev) => ({ ...prev, [slotIdKey]: idemKey }));

    setBookingDoctorId(doc.id);
    setConflictMessage('');
    setError('');
    setConfirmation(null);

    try {
      const res = await apiFetch<{
        appointment: {
          id: string;
          apt_ref: string;
          doctor_name: string;
          apt_date: string;
          slot_time: string;
        };
      }>('/api/v1/appointments', {
        method: 'POST',
        body: JSON.stringify({
          doctorId: doc.id,
          aptDate: date,
          slotTime,
          visitType: 'SCHEDULED',
          reason: 'Outpatient consultation',
          idempotencyKey: idemKey,
        }),
      });

      setConfirmation({
        aptRef: res.appointment.apt_ref,
        doctorName: res.appointment.doctor_name || doc.fullName,
        aptDate: res.appointment.apt_date || date,
        slotTime: res.appointment.slot_time || slotTime,
      });

      // Clear used idempotency key and refresh real-time slot state
      setIdempotencyKeys((prev) => {
        const copy = { ...prev };
        delete copy[slotIdKey];
        return copy;
      });
      await loadDoctors(date);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setConflictMessage(err.message);
        await loadDoctors(date);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to book slot. Please retry.');
      }
    } finally {
      setBookingDoctorId(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface">Book a consultation</h1>
          <p className="font-body text-body-md text-light-on-surface-variant mt-1">
            {facilityLabel} • Real-time conflict-safe slot availability
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <select
            aria-label="Filter by department"
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 text-body-md text-light-on-surface"
          >
            {departments.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>
          <input
            aria-label="Select appointment date"
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setConfirmation(null);
              setConflictMessage('');
            }}
            className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 text-body-md text-light-on-surface"
          />
        </div>
      </div>

      {/* Booking Confirmation Banner */}
      {confirmation && (
        <div
          role="status"
          className="rounded-md p-4 bg-success-container text-on-success-container flex flex-wrap items-center justify-between gap-4"
        >
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined shrink-0">event_available</span>
            <span className="font-body text-body-md">
              Appointment confirmed with {confirmation.doctorName} for {formatShortDate(confirmation.aptDate)} at{' '}
              {confirmation.slotTime} (Ref: {confirmation.aptRef}).
            </span>
          </div>
          <button type="button" onClick={onOpenPortal} className="underline">
            <span className="font-body text-label-md">View in portal</span>
          </button>
        </div>
      )}

      {/* Slot Conflict Banner */}
      {conflictMessage && (
        <div
          role="alert"
          className="rounded-md p-4 bg-warning-container text-on-warning-container flex items-center gap-2.5"
        >
          <span className="material-symbols-outlined shrink-0">event_busy</span>
          <span className="font-body text-body-md">{conflictMessage}</span>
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

      {/* Doctor Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-64 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-5 animate-pulse flex flex-col justify-between"
            >
              <div className="flex gap-3.5">
                <div className="w-14 h-14 rounded-full bg-light-surface-container" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 bg-light-surface-container rounded w-2/3" />
                  <div className="h-3 bg-light-surface-container rounded w-1/2" />
                </div>
              </div>
              <div className="h-10 bg-light-surface-container rounded" />
            </div>
          ))}
        </div>
      ) : visibleDoctors.length === 0 ? (
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-10 text-center flex flex-col items-center gap-3">
          <span className="material-symbols-outlined text-4xl text-light-outline">person_search</span>
          <p className="font-headline text-headline-sm text-light-on-surface">
            No active doctors match "{department}"
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Clear your department filter to browse all available specialists.
          </p>
          <button
            type="button"
            onClick={() => setDepartment('All departments')}
            className="px-4 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container-low"
          >
            <span className="font-body text-label-md text-light-on-surface">Show all departments</span>
          </button>
        </div>
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
          {visibleDoctors.map((doc) => {
            const chosenSlot = selectedSlots[doc.id];
            const isOnLeave = doc.sessionStatus === 'ON_LEAVE';
            const isBusy = bookingDoctorId === doc.id;
            const visibleSlots = doc.slots.slice(0, 6);

            return (
              <article
                key={doc.id}
                className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-5 flex flex-col justify-between gap-5"
              >
                <div className="flex flex-col gap-4">
                  <div className="flex items-start gap-3.5">
                    <AvatarImg
                      src={doc.avatarUrl}
                      alt={doc.fullName}
                      initials={getInitials(doc.fullName)}
                      className="w-14 h-14 rounded-full object-cover shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <h2 className="font-body text-title-md text-light-on-surface truncate">{doc.fullName}</h2>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        {doc.departmentName} • {doc.qualification}, {doc.experienceYears} yrs
                      </p>
                      <p className="font-mono text-label-md text-light-primary tabular-nums mt-1">
                        ₹{doc.consultationFee} consultation
                      </p>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <p className="font-body text-label-sm text-light-on-surface-variant">
                        Available slots ({formatDayMonth(date)})
                      </p>
                      {isOnLeave && (
                        <span className="font-body text-label-sm px-2 py-0.5 rounded-full bg-warning-container text-on-warning-container">
                          On leave
                        </span>
                      )}
                    </div>

                    {isOnLeave ? (
                      <p className="font-body text-body-sm text-light-on-surface-variant py-3 px-3 rounded bg-light-surface-container-low">
                        Doctor is currently unavailable for this date.
                      </p>
                    ) : visibleSlots.length === 0 ? (
                      <p className="font-body text-body-sm text-light-on-surface-variant py-3 px-3 rounded bg-light-surface-container-low">
                        No configured slots for this schedule.
                      </p>
                    ) : (
                      <div className="grid grid-cols-3 gap-2">
                        {visibleSlots.map((slot) => {
                          const isSelected = chosenSlot === slot.time;
                          return (
                            <button
                              key={slot.time}
                              type="button"
                              disabled={!slot.available || isBusy}
                              onClick={() => handleSelectSlot(doc.id, slot.time)}
                              title={slot.available ? `Select ${slot.time}` : `${slot.time} is already booked`}
                              className={`px-2.5 py-2 rounded border transition-colors ${
                                !slot.available
                                  ? 'border-light-outline-variant bg-light-surface-container-low text-light-outline line-through cursor-not-allowed opacity-60'
                                  : isSelected
                                  ? 'border-light-primary bg-light-secondary-container text-light-on-secondary-container'
                                  : 'border-light-outline-variant hover:border-light-primary text-light-on-surface'
                              }`}
                            >
                              <span className="font-mono text-mono-sm whitespace-nowrap">{slot.time}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                <footer className="pt-3 border-t border-light-outline-variant">
                  {chosenSlot && !isOnLeave ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleConfirmBooking(doc)}
                      className="w-full py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors disabled:opacity-60"
                    >
                      <span className="font-body text-label-lg">
                        {isBusy ? 'Confirming slot...' : `Confirm ${chosenSlot} slot`}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="w-full py-2.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant cursor-default"
                    >
                      <span className="font-body text-label-lg">
                        {isOnLeave ? 'Unavailable for booking' : 'Select a slot to book'}
                      </span>
                    </button>
                  )}
                </footer>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
