import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch, downloadAuthenticatedPdf } from '../lib/api.ts';
import type { DoctorItem, PatientProfile } from '../types.ts';

interface BillLineItem {
  label: string;
  code: string;
  amount: number;
}

interface BillRow {
  id: string;
  bill_number: string;
  patient_id: string;
  patient_name: string;
  patient_code: string;
  doctor_id: string;
  doctor_name: string;
  line_items_json: string;
  subtotal: number;
  total_amount: number;
  paid_amount: number;
  balance_due: number;
  status: 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'VOID';
  receipt_number: string | null;
  payment_method: string | null;
  recorded_by_name: string | null;
  created_at: string;
}

export function ReceptionBillingScreen() {
  const [bills, setBills] = useState<BillRow[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [paymentBanner, setPaymentBanner] = useState('');

  // Payment form
  const [method, setMethod] = useState('Cash (at desk)');
  const [referenceNote, setReferenceNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // New bill modal
  const [newBillOpen, setNewBillOpen] = useState(false);
  const [patients, setPatients] = useState<PatientProfile[]>([]);
  const [doctors, setDoctors] = useState<DoctorItem[]>([]);
  const [billPatientId, setBillPatientId] = useState('');
  const [billDoctorId, setBillDoctorId] = useState('');
  const [includeEcg, setIncludeEcg] = useState(false);

  async function loadBills() {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ items: BillRow[] }>('/api/v1/bills');
      setBills(res.items);
      if (res.items.length > 0 && (!selectedId || !res.items.some((b) => b.id === selectedId))) {
        setSelectedId(res.items[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load bills.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadBills();
  }, []);

  async function openNewBillModal() {
    setNewBillOpen(true);
    try {
      const [patRes, docRes] = await Promise.all([
        apiFetch<{ items: PatientProfile[] }>('/api/v1/patients?limit=50'),
        apiFetch<{ doctors: DoctorItem[] }>('/api/v1/doctors'),
      ]);
      setPatients(patRes.items);
      setDoctors(docRes.doctors);
      if (patRes.items.length > 0) setBillPatientId(patRes.items[0].id);
      if (docRes.doctors.length > 0) setBillDoctorId(docRes.doctors[0].id);
    } catch {
      // handled on submit
    }
  }

  async function handleCreateBill(e: FormEvent) {
    e.preventDefault();
    const doc = doctors.find((d) => d.id === billDoctorId);
    if (!doc || !billPatientId) return;
    setSubmitting(true);
    setError('');
    try {
      const lineItems = [
        { label: `${doc.departmentName} consultation`, code: 'CONSULT', amount: doc.consultationFee },
      ];
      if (includeEcg) {
        lineItems.push({ label: '12-lead ECG screening (SRV-ECG-01)', code: 'SRV-ECG-01', amount: 350 });
      }
      const created = await apiFetch<{ id: string }>('/api/v1/bills', {
        method: 'POST',
        body: JSON.stringify({
          patientId: billPatientId,
          doctorId: billDoctorId,
          lineItems,
        }),
      });
      setNewBillOpen(false);
      await loadBills();
      setSelectedId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create bill.');
    } finally {
      setSubmitting(false);
    }
  }

  const activeBill = bills.find((b) => b.id === selectedId) || bills[0] || null;

  async function handleRecordPayment(e: FormEvent) {
    e.preventDefault();
    if (!activeBill || activeBill.balance_due <= 0) return;
    setSubmitting(true);
    setError('');
    setPaymentBanner('');
    try {
      const res = await apiFetch<{
        payment: { receipt_number: string; amount: number; method: string; recorded_by_name: string };
      }>(`/api/v1/bills/${activeBill.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          method,
          referenceNote,
          amount: activeBill.balance_due,
          idempotencyKey: `pay_${activeBill.id}_${activeBill.balance_due}_${Date.now()}`,
        }),
      });
      setPaymentBanner(
        `Payment recorded by ${res.payment.recorded_by_name}. Receipt ${res.payment.receipt_number} ready.`
      );
      setReferenceNote('');
      await loadBills();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record payment.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDownloadReceipt(bill: BillRow) {
    setError('');
    try {
      const filename = `${bill.receipt_number || bill.bill_number}.pdf`;
      await downloadAuthenticatedPdf(`/api/v1/bills/${bill.id}/receipt.pdf`, filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Receipt PDF generation failed. Please retry.');
    }
  }

  const pendingCount = bills.filter((b) => b.status === 'UNPAID' || b.status === 'PARTIALLY_PAID').length;
  const lineItems: BillLineItem[] = activeBill ? JSON.parse(activeBill.line_items_json || '[]') : [];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex justify-end no-print">
        <button
          type="button"
          onClick={openNewBillModal}
          className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-body text-label-lg"
        >
          <span className="material-symbols-outlined" aria-hidden="true">
            add
          </span>
          <span>Create new bill</span>
        </button>
      </div>

      {error && (
        <div className="rounded p-3.5 bg-light-error-container text-light-on-error-container text-body-sm no-print">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Bills Queue */}
        <section className="lg:col-span-6 bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden no-print h-fit">
          <div className="px-5 py-4 border-b border-light-outline-variant flex items-center justify-between">
            <h2 className="font-headline text-headline-sm text-light-on-surface">Today&apos;s bills</h2>
            <span className="font-body text-label-sm px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container">
              {pendingCount} pending
            </span>
          </div>
          <div className="divide-y divide-light-outline-variant">
            {loading && bills.length === 0 ? (
              <p className="p-6 text-center text-body-sm text-light-on-surface-variant">Loading bills...</p>
            ) : bills.length === 0 ? (
              <p className="p-6 text-center text-body-sm text-light-on-surface-variant">No bills issued yet.</p>
            ) : (
              bills.map((b) => {
                const selected = activeBill?.id === b.id;
                const unpaid = b.balance_due > 0;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(b.id);
                      setPaymentBanner('');
                    }}
                    className={`w-full text-left p-4 flex items-center justify-between gap-3 transition-colors ${
                      selected ? 'bg-light-secondary-container/30' : 'hover:bg-light-surface-container-low'
                    }`}
                  >
                    <div>
                      <p
                        className={`font-mono text-mono-sm ${
                          selected ? 'text-light-primary' : 'text-light-on-surface-variant'
                        }`}
                      >
                        {b.bill_number}
                      </p>
                      <p className="font-body text-body-md text-light-on-surface">
                        {b.patient_name} • {b.doctor_name}
                      </p>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        {b.payment_method ? `Recorded via ${b.payment_method}` : 'Awaiting manual payment confirmation'}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-title-md text-light-on-surface tabular-nums">₹{b.total_amount}</p>
                      <span
                        className={`font-body text-label-sm px-2 py-0.5 rounded-full ${
                          unpaid
                            ? 'bg-warning-container text-on-warning-container'
                            : 'bg-success-container text-on-success-container'
                        }`}
                      >
                        {unpaid ? 'Unpaid' : 'Paid'}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Right: Active Bill & Manual Payment Recorder */}
        <section className="lg:col-span-6 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 flex flex-col gap-5 h-fit">
          {!activeBill ? (
            <p className="text-body-md text-light-on-surface-variant">Select a bill to review charges or record payment.</p>
          ) : (
            <>
              <div className="flex items-start justify-between border-b border-light-outline-variant pb-4 gap-3">
                <div>
                  <span className="font-mono text-mono-sm text-light-primary">{activeBill.bill_number}</span>
                  <h2 className="font-headline text-headline-sm text-light-on-surface mt-0.5">
                    {activeBill.patient_name} ({activeBill.patient_code})
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Arogya Polyclinic • {activeBill.doctor_name}
                  </p>
                </div>
                <span
                  className={`font-body text-label-sm px-2.5 py-0.5 rounded-full whitespace-nowrap ${
                    activeBill.balance_due > 0
                      ? 'bg-warning-container text-on-warning-container'
                      : 'bg-success-container text-on-success-container'
                  }`}
                >
                  {activeBill.balance_due > 0 ? 'Pending payment' : 'Paid'}
                </span>
              </div>

              {/* Line Items */}
              <div className="flex flex-col gap-2">
                {lineItems.map((li, i) => (
                  <div key={i} className="flex justify-between py-1.5 border-b border-light-outline-variant">
                    <span className="font-body text-body-md text-light-on-surface">{li.label}</span>
                    <span className="font-mono text-mono-md text-light-on-surface tabular-nums">
                      ₹{Number(li.amount).toFixed(2)}
                    </span>
                  </div>
                ))}
                <div className="flex justify-between pt-2">
                  <span className="font-body text-title-md text-light-on-surface">
                    {activeBill.balance_due > 0 ? 'Total balance due' : 'Total paid'}
                  </span>
                  <span className="font-headline text-headline-md text-light-primary tabular-nums">
                    ₹{(activeBill.balance_due > 0 ? activeBill.balance_due : activeBill.paid_amount).toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Record Manual Payment */}
              {activeBill.balance_due > 0 && (
                <form className="bg-light-surface-container-low rounded-md p-4 flex flex-col gap-4 no-print" onSubmit={handleRecordPayment}>
                  <p className="font-body text-label-md text-light-on-surface">Record manual payment confirmation</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1">
                      <span className="font-body text-label-sm text-light-on-surface-variant">Payment method</span>
                      <select
                        value={method}
                        onChange={(e) => setMethod(e.target.value)}
                        className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 text-body-md"
                      >
                        <option>Cash (at desk)</option>
                        <option>UPI / QR (external)</option>
                        <option>Card POS (external)</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-body text-label-sm text-light-on-surface-variant">Reference / Note</span>
                      <input
                        type="text"
                        value={referenceNote}
                        onChange={(e) => setReferenceNote(e.target.value)}
                        placeholder="e.g., UPI Ref #4920"
                        className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 text-body-md"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-body text-label-lg disabled:opacity-60"
                    >
                      <span className="material-symbols-outlined" aria-hidden="true">
                        check_circle
                      </span>
                      <span>
                        {submitting ? 'Recording...' : `Record ₹${activeBill.balance_due} payment`}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container font-body text-label-lg"
                    >
                      <span className="material-symbols-outlined" aria-hidden="true">
                        print
                      </span>
                      <span>Print receipt</span>
                    </button>
                  </div>
                </form>
              )}

              {(activeBill.status === 'PAID' || paymentBanner) && (
                <div className="rounded p-3.5 bg-success-container text-on-success-container flex flex-wrap items-center justify-between gap-2">
                  <span className="font-body text-body-sm">
                    {paymentBanner ||
                      `Payment recorded by ${activeBill.recorded_by_name || 'Front Desk'} (${activeBill.payment_method}). Receipt ${activeBill.receipt_number || ''} ready.`}
                  </span>
                  <div className="flex items-center gap-3 no-print">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="font-body text-label-md underline"
                    >
                      Print
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadReceipt(activeBill)}
                      className="font-body text-label-md underline"
                    >
                      Download PDF
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* Create New Bill Modal */}
      {newBillOpen && (
        <div className="fixed inset-0 z-50 bg-light-inverse-surface/50 flex items-center justify-center p-4 no-print">
          <form
            onSubmit={handleCreateBill}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg max-w-md w-full p-6 flex flex-col gap-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-sm text-light-on-surface">Generate clinic bill</h2>
              <button
                type="button"
                onClick={() => setNewBillOpen(false)}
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
                  value={billPatientId}
                  onChange={(e) => setBillPatientId(e.target.value)}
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
                <span className="font-body text-label-md text-light-on-surface">Consulting doctor *</span>
                <select
                  value={billDoctorId}
                  onChange={(e) => setBillDoctorId(e.target.value)}
                  className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                >
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.fullName} — ₹{d.consultationFee}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  checked={includeEcg}
                  onChange={(e) => setIncludeEcg(e.target.checked)}
                  className="rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
                />
                <span className="font-body text-body-md text-light-on-surface">
                  Include 12-lead ECG screening (SRV-ECG-01 • ₹350)
                </span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewBillOpen(false)}
                className="px-4 py-2 rounded border border-light-outline-variant text-light-on-surface font-body text-label-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-body text-label-lg disabled:opacity-60"
              >
                {submitting ? 'Generating...' : 'Generate bill'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
