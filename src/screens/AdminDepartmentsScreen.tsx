import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../lib/api.ts';

interface DepartmentItem {
  id: string;
  name: string;
  description: string;
  base_fee: number;
  slot_duration_min: number;
  buffer_min: number;
  status: string;
  doctor_count: number;
}

interface ServiceFeeItem {
  id: string;
  code: string;
  name: string;
  effective_from: string;
  fee: number;
}

export function AdminDepartmentsScreen() {
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [serviceFees, setServiceFees] = useState<ServiceFeeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Edit fee modal
  const [editDept, setEditDept] = useState<DepartmentItem | null>(null);
  const [editFee, setEditFee] = useState('');
  const [editDuration, setEditDuration] = useState('');
  const [editBuffer, setEditBuffer] = useState('');

  // Add department modal
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newFee, setNewFee] = useState('500');
  const [newDuration, setNewDuration] = useState('15');
  const [newBuffer, setNewBuffer] = useState('5');
  const [submitting, setSubmitting] = useState(false);

  async function loadData() {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ departments: DepartmentItem[]; serviceFees: ServiceFeeItem[] }>(
        '/api/v1/admin/departments'
      );
      setDepartments(res.departments);
      setServiceFees(res.serviceFees);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load departments and fee schedule.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
  }, []);

  async function handleSaveFee(e: FormEvent) {
    e.preventDefault();
    if (!editDept) return;
    setSubmitting(true);
    setError('');
    setFeedback('');
    try {
      await apiFetch(`/api/v1/admin/departments/${editDept.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          baseFee: Number(editFee),
          slotDurationMin: Number(editDuration),
          bufferMin: Number(editBuffer),
        }),
      });
      setFeedback(`Updated ${editDept.name} base consultation fee to ₹${editFee} (audited).`);
      setEditDept(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update fee.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddDept(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setFeedback('');
    try {
      await apiFetch('/api/v1/admin/departments', {
        method: 'POST',
        body: JSON.stringify({
          name: newName,
          description: newDesc,
          baseFee: Number(newFee),
          slotDurationMin: Number(newDuration),
          bufferMin: Number(newBuffer),
        }),
      });
      setFeedback(`Added department ${newName} with base fee ₹${newFee}.`);
      setAddOpen(false);
      setNewName('');
      setNewDesc('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add department.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors"
        >
          <span className="material-symbols-outlined" aria-hidden="true">
            add
          </span>
          <span className="font-body text-label-lg">Add department</span>
        </button>
      </div>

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

      {/* Department Cards Grid */}
      {loading && departments.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-44 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-5 animate-pulse"
            />
          ))}
        </div>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
          {departments.map((dept) => (
            <article
              key={dept.id}
              className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-body text-title-md text-light-on-surface">{dept.name}</h2>
                  <span className="font-body text-label-sm px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container">
                    {dept.status === 'ACTIVE' ? 'Active' : dept.status}
                  </span>
                </div>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {dept.description} • {dept.doctor_count} active doctor{dept.doctor_count === 1 ? '' : 's'}
                </p>
                <div className="pt-2 flex items-center justify-between">
                  <span className="font-body text-body-sm text-light-on-surface-variant">Base consultation fee</span>
                  <span className="font-mono text-mono-md text-light-on-surface tabular-nums">₹{dept.base_fee}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-body text-body-sm text-light-on-surface-variant">Slot duration / buffer</span>
                  <span className="font-mono text-mono-md text-light-on-surface tabular-nums">
                    {dept.slot_duration_min} min / {dept.buffer_min} min
                  </span>
                </div>
              </div>
              <footer className="pt-3 border-t border-light-outline-variant flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditDept(dept);
                    setEditFee(String(dept.base_fee));
                    setEditDuration(String(dept.slot_duration_min));
                    setEditBuffer(String(dept.buffer_min));
                  }}
                  className="px-3 py-1.5 rounded border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low font-body text-label-md"
                >
                  Edit fee
                </button>
              </footer>
            </article>
          ))}
        </section>
      )}

      {/* Billable Service Fee Schedule */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
        <div className="px-5 py-4 border-b border-light-outline-variant flex items-center justify-between">
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            Clinic service &amp; follow-up fee schedule
          </h2>
          <span className="font-body text-body-sm text-light-on-surface-variant">All changes audited</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                  Service code
                </th>
                <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                  Service name
                </th>
                <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                  Effective from
                </th>
                <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                  Fee (INR)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {serviceFees.map((sf) => (
                <tr key={sf.id}>
                  <td className="px-5 py-3 font-mono text-mono-md text-light-on-surface">{sf.code}</td>
                  <td className="px-5 py-3 font-body text-body-md text-light-on-surface">{sf.name}</td>
                  <td className="px-5 py-3 font-body text-body-sm text-light-on-surface-variant">{sf.effective_from}</td>
                  <td className="px-5 py-3 font-mono text-mono-md text-light-on-surface tabular-nums">₹{sf.fee}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Edit Fee Modal */}
      {editDept && (
        <div className="fixed inset-0 z-50 bg-light-inverse-surface/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveFee}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg max-w-md w-full p-6 flex flex-col gap-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Update {editDept.name} settings
              </h2>
              <button
                type="button"
                onClick={() => setEditDept(null)}
                aria-label="Close"
                className="p-1.5 rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="flex flex-col gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="font-body text-label-md text-light-on-surface">Base consultation fee (INR) *</span>
                <input
                  type="number"
                  min={0}
                  required
                  value={editFee}
                  onChange={(e) => setEditFee(e.target.value)}
                  className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="font-body text-label-md text-light-on-surface">Slot duration (min)</span>
                  <input
                    type="number"
                    min={5}
                    required
                    value={editDuration}
                    onChange={(e) => setEditDuration(e.target.value)}
                    className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="font-body text-label-md text-light-on-surface">Buffer (min)</span>
                  <input
                    type="number"
                    min={0}
                    required
                    value={editBuffer}
                    onChange={(e) => setEditBuffer(e.target.value)}
                    className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                  />
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditDept(null)}
                className="px-4 py-2 rounded border border-light-outline-variant text-light-on-surface font-body text-label-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-body text-label-lg disabled:opacity-60"
              >
                {submitting ? 'Saving...' : 'Save & audit'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Department Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 bg-light-inverse-surface/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleAddDept}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg max-w-md w-full p-6 flex flex-col gap-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-sm text-light-on-surface">Add clinic department</h2>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                aria-label="Close"
                className="p-1.5 rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="flex flex-col gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="font-body text-label-md text-light-on-surface">Department name *</span>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., Dermatology"
                  className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-body text-label-md text-light-on-surface">Description</span>
                <input
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Skin consultations, procedures"
                  className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                />
              </label>
              <div className="grid grid-cols-3 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="font-body text-label-md text-light-on-surface">Fee (INR)</span>
                  <input
                    type="number"
                    min={0}
                    required
                    value={newFee}
                    onChange={(e) => setNewFee(e.target.value)}
                    className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="font-body text-label-md text-light-on-surface">Slot (min)</span>
                  <input
                    type="number"
                    min={5}
                    required
                    value={newDuration}
                    onChange={(e) => setNewDuration(e.target.value)}
                    className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="font-body text-label-md text-light-on-surface">Buffer</span>
                  <input
                    type="number"
                    min={0}
                    required
                    value={newBuffer}
                    onChange={(e) => setNewBuffer(e.target.value)}
                    className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                  />
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="px-4 py-2 rounded border border-light-outline-variant text-light-on-surface font-body text-label-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-body text-label-lg disabled:opacity-60"
              >
                {submitting ? 'Creating...' : 'Create department'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
