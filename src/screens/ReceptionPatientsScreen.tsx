import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, apiFetch } from '../lib/api.ts';
import type { PatientProfile } from '../types.ts';

interface ReceptionPatientsScreenProps {
  onBookPatient: (patientId: string) => void;
}

export function ReceptionPatientsScreen({ onBookPatient }: ReceptionPatientsScreenProps) {
  const [patients, setPatients] = useState<PatientProfile[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Registration form
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [ageGender, setAgeGender] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [createdCode, setCreatedCode] = useState('');
  const [duplicateMatch, setDuplicateMatch] = useState<{
    id: string;
    patient_code: string;
    full_name: string;
    phone: string;
  } | null>(null);

  async function loadPatients(q = search) {
    setLoading(true);
    setError('');
    try {
      const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
      const res = await apiFetch<{ items: PatientProfile[] }>(`/api/v1/patients${qs}`);
      setPatients(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not search patient registry.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadPatients(search);
  }, [search]);

  function parseAgeGender(raw: string): { age: number; gender: string } {
    const numMatch = raw.match(/\d+/);
    const age = numMatch ? Number(numMatch[0]) : NaN;
    const lower = raw.toLowerCase();
    const gender = lower.includes('female') || lower.includes('/ f')
      ? 'Female'
      : lower.includes('male') || lower.includes('/ m')
      ? 'Male'
      : raw.replace(/[\d/\s]+/g, '').trim() || 'Other';
    return { age, gender };
  }

  async function submitPatient(confirmDuplicate = false) {
    setSubmitting(true);
    setError('');
    setCreatedCode('');
    if (!confirmDuplicate) setDuplicateMatch(null);

    const { age, gender } = parseAgeGender(ageGender);
    if (!Number.isFinite(age)) {
      setError('Please enter Age / Gender (e.g., 34 / Female).');
      setSubmitting(false);
      return;
    }

    try {
      const res = await apiFetch<{ patient: PatientProfile }>('/api/v1/patients', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          phone,
          age,
          gender,
          address,
          emergencyContact,
          confirmDuplicate,
        }),
      });
      setCreatedCode(res.patient.patient_code);
      setDuplicateMatch(null);
      setFullName('');
      setPhone('');
      setAgeGender('');
      setAddress('');
      setEmergencyContact('');
      await loadPatients('');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'POSSIBLE_DUPLICATE') {
        const cand = err.data.duplicateCandidate as {
          id: string;
          patient_code: string;
          full_name: string;
          phone: string;
        };
        setDuplicateMatch(cand);
      } else {
        setError(err instanceof Error ? err.message : 'Could not register patient.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleRegister(e: FormEvent) {
    e.preventDefault();
    void submitPatient(false);
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Search & Existing Patient List */}
      <section className="lg:col-span-7 flex flex-col gap-4">
        <div className="relative">
          <span
            className="material-symbols-outlined text-light-outline absolute left-3 top-2.5 pointer-events-none"
            aria-hidden="true"
          >
            search
          </span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Patient ID, full name, or 10-digit mobile"
            className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest pl-10 pr-3.5 py-2.5 text-body-md text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
          />
        </div>

        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th scope="col" className="px-4 py-3 font-body text-label-md text-light-on-surface-variant">
                    Patient ID
                  </th>
                  <th scope="col" className="px-4 py-3 font-body text-label-md text-light-on-surface-variant">
                    Name &amp; age
                  </th>
                  <th scope="col" className="px-4 py-3 font-body text-label-md text-light-on-surface-variant">
                    Mobile
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-body text-label-md text-light-on-surface-variant">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {loading && patients.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-body-sm text-light-on-surface-variant">
                      Searching patient registry...
                    </td>
                  </tr>
                ) : patients.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-body-sm text-light-on-surface-variant">
                      No matching patients found. Register a new record on the right.
                    </td>
                  </tr>
                ) : (
                  patients.map((p) => (
                    <tr key={p.id} className="hover:bg-light-surface-container-low">
                      <td className="px-4 py-3 font-mono text-mono-md text-light-primary tabular-nums">
                        {p.patient_code}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-body text-body-md text-light-on-surface">{p.full_name}</p>
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          {p.age} yrs • {p.gender}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                        {p.phone}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onBookPatient(p.id)}
                          className="text-light-primary hover:underline font-body text-label-md"
                        >
                          Book / Check in
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Right: New Patient Registration Form */}
      <section className="lg:col-span-5 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 flex flex-col gap-5 h-fit">
        <div>
          <h2 className="font-headline text-headline-sm text-light-on-surface">Register new patient</h2>
          <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
            A unique Patient ID is generated automatically upon save.
          </p>
        </div>

        <form className="flex flex-col gap-4" onSubmit={handleRegister}>
          {createdCode && (
            <div className="rounded p-3 bg-success-container text-on-success-container flex items-center gap-2">
              <span className="material-symbols-outlined">check_circle</span>
              <span className="font-body text-body-sm">Registered with Patient ID {createdCode}.</span>
            </div>
          )}

          {duplicateMatch && (
            <div className="rounded p-3.5 bg-warning-container text-on-warning-container flex flex-col gap-2">
              <p className="font-body text-label-md">
                Possible duplicate found: {duplicateMatch.full_name} ({duplicateMatch.patient_code})
              </p>
              <p className="font-body text-body-sm">
                Mobile {duplicateMatch.phone} is already registered. Review before creating a separate record.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onBookPatient(duplicateMatch.id)}
                  className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-body text-label-sm"
                >
                  Use existing patient
                </button>
                <button
                  type="button"
                  onClick={() => submitPatient(true)}
                  className="px-3 py-1.5 rounded border border-on-warning-container text-on-warning-container font-body text-label-sm"
                >
                  Create separate record anyway
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded p-3 bg-light-error-container text-light-on-error-container text-body-sm">
              {error}
            </div>
          )}

          <label className="flex flex-col gap-1.5">
            <span className="font-body text-label-md text-light-on-surface">Full name *</span>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g., Priya Deshpande"
              className="rounded border border-light-outline-variant px-3.5 py-2 text-body-md"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="font-body text-label-md text-light-on-surface">Mobile number *</span>
              <input
                type="tel"
                inputMode="numeric"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit number"
                className="rounded border border-light-outline-variant px-3.5 py-2 text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-body text-label-md text-light-on-surface">Age / Gender *</span>
              <input
                type="text"
                required
                value={ageGender}
                onChange={(e) => setAgeGender(e.target.value)}
                placeholder="e.g., 34 / Female"
                className="rounded border border-light-outline-variant px-3.5 py-2 text-body-md"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="font-body text-label-md text-light-on-surface">Address / City</span>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="College Road, Nashik"
              className="rounded border border-light-outline-variant px-3.5 py-2 text-body-md"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-body text-label-md text-light-on-surface">Emergency contact</span>
            <input
              type="tel"
              inputMode="numeric"
              value={emergencyContact}
              onChange={(e) => setEmergencyContact(e.target.value)}
              placeholder="Optional relative mobile"
              className="rounded border border-light-outline-variant px-3.5 py-2 text-body-md"
            />
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-body text-label-lg disabled:opacity-60"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              person_add
            </span>
            <span>{submitting ? 'Creating...' : 'Create patient record'}</span>
          </button>
        </form>
      </section>
    </div>
  );
}
