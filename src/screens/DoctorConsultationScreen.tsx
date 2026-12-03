import { useEffect, useState } from 'react';
import { apiFetch, downloadAuthenticatedPdf } from '../lib/api.ts';
import type { MedicationItem } from '../types.ts';

interface WorkspacePayload {
  activeConsultation: {
    appointment: {
      id: string;
      apt_ref: string;
      patient_id: string;
      doctor_id: string;
      apt_date: string;
      slot_time: string;
      reason: string;
      status: string;
    };
    patient: {
      id: string;
      patient_code: string;
      full_name: string;
      age: number;
      gender: string;
      allergies: string;
      phone: string;
    };
    queueEntry: { id: string; token_number: string; status: string } | null;
    encounter: {
      id: string | null;
      diagnosis: string;
      clinical_notes: string;
      outcome: string;
      follow_up_date: string | null;
      status: string;
    };
    prescription: {
      id: string | null;
      rx_number: string;
      version: number;
      status: 'DRAFT' | 'RELEASED' | 'AMENDED';
      medications: MedicationItem[];
      versions: Array<{
        version: number;
        medications_json: string;
        diagnosis_snapshot: string;
        amended_by: string;
        reason: string;
        created_at: string;
      }>;
    };
    timeline: Array<{
      id: string;
      visit_date: string;
      diagnosis: string;
      clinical_notes: string;
      outcome: string;
      status: string;
      doctor_name: string;
      rx_number: string | null;
      rx_status: string | null;
    }>;
  } | null;
}

interface DoctorConsultationScreenProps {
  appointmentId?: string;
  onBackToQueue: () => void;
}

export function DoctorConsultationScreen({ appointmentId, onBackToQueue }: DoctorConsultationScreenProps) {
  const [data, setData] = useState<WorkspacePayload['activeConsultation']>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [medications, setMedications] = useState<MedicationItem[]>([]);
  const [scheduleFollowUp, setScheduleFollowUp] = useState(false);
  const [followUpDate, setFollowUpDate] = useState('2026-12-10');
  const [amendmentReason, setAmendmentReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [releasedBanner, setReleasedBanner] = useState<{ rxId: string; rxNumber: string; message: string } | null>(null);
  const [pdfError, setPdfError] = useState('');

  async function loadWorkspace() {
    setLoading(true);
    setError('');
    try {
      const qs = appointmentId ? `?appointmentId=${encodeURIComponent(appointmentId)}` : '';
      const res = await apiFetch<WorkspacePayload>(`/api/v1/encounters/workspace${qs}`);
      const ac = res.activeConsultation;
      setData(ac);
      if (ac) {
        setDiagnosis(ac.encounter.diagnosis || '');
        setClinicalNotes(ac.encounter.clinical_notes || '');
        setMedications(
          ac.prescription.medications.length > 0
            ? ac.prescription.medications
            : [{ medicine: '', dosage: '', duration: '' }]
        );
        setScheduleFollowUp(Boolean(ac.encounter.follow_up_date));
        setFollowUpDate(ac.encounter.follow_up_date || '2026-12-10');
        setAmendmentReason('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load consultation workspace.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadWorkspace();
  }, [appointmentId]);

  const addMedRow = () => {
    setMedications((prev) => [...prev, { medicine: '', dosage: '', duration: '' }]);
  };

  const updateMedRow = (idx: number, field: keyof MedicationItem, val: string) => {
    setMedications((prev) => prev.map((m, i) => (i === idx ? { ...m, [field]: val } : m)));
  };

  const removeMedRow = (idx: number) => {
    setMedications((prev) => prev.filter((_, i) => i !== idx));
  };

  async function handleSave(release: boolean) {
    if (!data) return;
    setSaving(true);
    setError('');
    setPdfError('');
    try {
      const res = await apiFetch<{
        ok: boolean;
        prescription: { id: string; rx_number: string; version: number; status: string };
      }>('/api/v1/encounters/save', {
        method: 'POST',
        body: JSON.stringify({
          appointmentId: data.appointment.id,
          diagnosis,
          clinicalNotes,
          medications,
          release,
          scheduleFollowUp,
          followUpDate,
          amendmentReason,
        }),
      });
      if (release || res.prescription.status === 'AMENDED') {
        setReleasedBanner({
          rxId: res.prescription.id,
          rxNumber: res.prescription.rx_number,
          message:
            res.prescription.status === 'AMENDED'
              ? `Prescription ${res.prescription.rx_number} amended to v${res.prescription.version} (original preserved).`
              : `Prescription ${res.prescription.rx_number} released & encounter marked completed.`,
        });
      } else {
        setReleasedBanner({
          rxId: res.prescription.id,
          rxNumber: res.prescription.rx_number,
          message: 'Consultation draft saved securely. Not yet released to patient portal.',
        });
      }
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save consultation.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDownloadPdf(rxId: string, rxNumber: string) {
    setPdfError('');
    try {
      await downloadAuthenticatedPdf(`/api/v1/prescriptions/${rxId}/pdf`, `${rxNumber}.pdf`);
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Could not download prescription PDF.');
    }
  }

  if (loading && !data) {
    return (
      <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-8 text-center text-body-md text-light-on-surface-variant">
        Loading clinical consultation workspace...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-8 flex flex-col items-center gap-3 text-center">
        <span className="material-symbols-outlined text-light-primary text-3xl">clinical_notes</span>
        <h2 className="font-headline text-headline-sm text-light-on-surface">No active consultation selected</h2>
        <p className="font-body text-body-sm text-light-on-surface-variant max-w-md">
          Select a checked-in patient from Today&apos;s Consultation Queue to review history, record diagnosis, and issue
          a prescription.
        </p>
        <button
          type="button"
          onClick={onBackToQueue}
          className="mt-2 px-4 py-2 rounded bg-light-primary text-light-on-primary font-body text-label-lg"
        >
          Go to Today&apos;s Queue
        </button>
      </div>
    );
  }

  const alreadyReleased = data.prescription.status === 'RELEASED' || data.prescription.status === 'AMENDED';

  return (
    <div className="flex flex-col gap-6">
      {/* Patient & Action Header Card */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            {data.queueEntry && (
              <span className="font-mono text-mono-sm px-2 py-0.5 rounded bg-light-secondary-container text-light-on-secondary-container">
                Token #{data.queueEntry.token_number}
              </span>
            )}
            <h2 className="font-headline text-headline-md text-light-on-surface">{data.patient.full_name}</h2>
            <span className="font-mono text-mono-sm text-light-on-surface-variant">({data.appointment.apt_ref})</span>
          </div>
          <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
            {data.patient.patient_code} • {data.patient.age} yrs, {data.patient.gender} • Allergies:{' '}
            <span className="font-semibold text-light-error">{data.patient.allergies || 'None reported'}</span>
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(false)}
            className="px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low font-body text-label-lg disabled:opacity-60"
          >
            {alreadyReleased ? 'Save amendment' : 'Save draft'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-body text-label-lg disabled:opacity-60"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              task_alt
            </span>
            <span>{alreadyReleased ? 'Save & release amended Rx' : 'Release prescription & complete'}</span>
          </button>
        </div>
      </section>

      {error && (
        <div className="rounded-md p-4 bg-light-error-container text-light-on-error-container text-body-sm">
          {error}
        </div>
      )}

      {(releasedBanner || alreadyReleased) && (
        <div className="rounded-md p-4 bg-success-container text-on-success-container flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined">verified</span>
            <span className="font-body text-body-md">
              {releasedBanner?.message ||
                `Prescription ${data.prescription.rx_number} (v${data.prescription.version}) is released to patient portal.`}
            </span>
          </div>
          {data.prescription.id && (alreadyReleased || releasedBanner?.rxId === data.prescription.id) && (
            <button
              type="button"
              onClick={() => handleDownloadPdf(data.prescription.id!, data.prescription.rx_number)}
              className="font-body text-label-md underline"
            >
              Download PDF
            </button>
          )}
        </div>
      )}

      {pdfError && (
        <div className="rounded-md p-3 bg-light-error-container text-light-on-error-container text-body-sm">
          {pdfError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Authorised Patient Timeline */}
        <section className="lg:col-span-4 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-5 flex flex-col gap-4 h-fit">
          <h3 className="font-headline text-headline-sm text-light-on-surface">Patient clinical timeline</h3>
          {data.timeline.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant">
              No prior facility encounters recorded for {data.patient.full_name}.
            </p>
          ) : (
            <div className="flex flex-col gap-4 border-l-2 border-light-outline-variant pl-4">
              {data.timeline.map((item) => (
                <div key={item.id}>
                  <span className="font-mono text-mono-sm text-light-primary">{item.visit_date}</span>
                  <p className="font-body text-label-md text-light-on-surface mt-0.5">
                    {item.diagnosis} • {item.doctor_name}
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant mt-1">{item.clinical_notes}</p>
                  {item.rx_number && (
                    <span className="inline-block mt-1 font-mono text-[11px] text-light-secondary">
                      {item.rx_number} ({item.rx_status})
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right: Consultation Notes & Digital Prescription */}
        <section className="lg:col-span-8 flex flex-col gap-6">
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 flex flex-col gap-4">
            <h3 className="font-headline text-headline-sm text-light-on-surface">Diagnosis &amp; clinical notes</h3>
            <label className="flex flex-col gap-1.5">
              <span className="font-body text-label-md text-light-on-surface">Primary diagnosis *</span>
              <input
                type="text"
                value={diagnosis}
                onChange={(e) => setDiagnosis(e.target.value)}
                placeholder="e.g., Acute bronchitis, post-viral"
                className="rounded border border-light-outline-variant px-3.5 py-2 text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-body text-label-md text-light-on-surface">Clinical observations</span>
              <textarea
                rows={3}
                value={clinicalNotes}
                onChange={(e) => setClinicalNotes(e.target.value)}
                placeholder="Presenting symptoms, vitals, examination findings..."
                className="rounded border border-light-outline-variant px-3.5 py-2 text-body-md"
              />
            </label>
          </div>

          {/* Digital Prescription Builder */}
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 flex flex-col gap-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="font-headline text-headline-sm text-light-on-surface">
                Digital prescription ({data.prescription.rx_number} • v{data.prescription.version})
              </h3>
              <span
                className={`font-body text-label-sm px-2.5 py-0.5 rounded-full ${
                  alreadyReleased
                    ? 'bg-success-container text-on-success-container'
                    : 'bg-warning-container text-on-warning-container'
                }`}
              >
                {data.prescription.status === 'AMENDED'
                  ? 'Amended'
                  : data.prescription.status === 'RELEASED'
                  ? 'Released'
                  : 'Not yet released'}
              </span>
            </div>

            {medications.map((med, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end bg-light-surface-container-low p-3.5 rounded"
              >
                <label className="sm:col-span-5 flex flex-col gap-1">
                  <span className="font-body text-label-sm text-light-on-surface-variant">Medicine</span>
                  <input
                    type="text"
                    value={med.medicine}
                    onChange={(e) => updateMedRow(idx, 'medicine', e.target.value)}
                    placeholder="e.g., Tab. Azithromycin 500 mg"
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-1.5 text-body-md"
                  />
                </label>
                <label className="sm:col-span-4 flex flex-col gap-1">
                  <span className="font-body text-label-sm text-light-on-surface-variant">
                    Dosage &amp; instructions
                  </span>
                  <input
                    type="text"
                    value={med.dosage}
                    onChange={(e) => updateMedRow(idx, 'dosage', e.target.value)}
                    placeholder="1-0-0 after food"
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-1.5 text-body-md"
                  />
                </label>
                <div className="sm:col-span-3 flex items-end gap-2">
                  <label className="flex-1 flex flex-col gap-1">
                    <span className="font-body text-label-sm text-light-on-surface-variant">Duration</span>
                    <input
                      type="text"
                      value={med.duration}
                      onChange={(e) => updateMedRow(idx, 'duration', e.target.value)}
                      placeholder="3 days"
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-1.5 text-body-md"
                    />
                  </label>
                  {medications.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeMedRow(idx)}
                      aria-label="Remove medication"
                      className="p-1.5 text-light-error hover:bg-light-error-container/40 rounded"
                    >
                      <span className="material-symbols-outlined">delete</span>
                    </button>
                  )}
                </div>
              </div>
            ))}

            {alreadyReleased && (
              <label className="flex flex-col gap-1.5 pt-2">
                <span className="font-body text-label-md text-light-on-surface">
                  Amendment reason * (Original release preserved in version trail)
                </span>
                <input
                  type="text"
                  value={amendmentReason}
                  onChange={(e) => setAmendmentReason(e.target.value)}
                  placeholder="e.g., Adjusted dosage duration after reviewing prior allergy history"
                  className="rounded border border-light-outline-variant px-3.5 py-2 text-body-md"
                />
              </label>
            )}

            <div className="pt-2 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 flex-wrap">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={scheduleFollowUp}
                    onChange={(e) => setScheduleFollowUp(e.target.checked)}
                    className="rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
                  />
                  <span className="font-body text-body-md text-light-on-surface">Schedule follow-up</span>
                </label>
                {scheduleFollowUp && (
                  <input
                    type="date"
                    value={followUpDate}
                    onChange={(e) => setFollowUpDate(e.target.value)}
                    className="rounded border border-light-outline-variant px-2.5 py-1 text-body-sm"
                  />
                )}
              </div>
              <button
                type="button"
                onClick={addMedRow}
                className="text-light-primary hover:underline font-body text-label-md"
              >
                + Add medication
              </button>
            </div>

            {data.prescription.versions.length > 0 && (
              <div className="pt-3 border-t border-light-outline-variant">
                <p className="font-body text-label-sm text-light-on-surface-variant mb-2">
                  Prescription version audit trail
                </p>
                <div className="flex flex-col gap-1.5">
                  {data.prescription.versions.map((v) => (
                    <div
                      key={v.version}
                      className="text-body-sm text-light-on-surface-variant flex items-center justify-between bg-light-surface-container-low px-3 py-1.5 rounded"
                    >
                      <span>
                        <strong className="font-mono text-light-on-surface">v{v.version}</strong> • {v.reason} (
                        {v.amended_by})
                      </span>
                      <span className="font-mono text-[11px]">{v.diagnosis_snapshot}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
