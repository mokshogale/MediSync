import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../lib/api.ts';
import { AvatarImg } from '../components/AvatarImg.tsx';

interface StaffRow {
  id: string;
  email: string;
  full_name: string;
  role: 'ADMIN' | 'DOCTOR' | 'RECEPTIONIST';
  status: 'ACTIVE' | 'DEACTIVATED';
  department_label: string | null;
  doctor_id: string | null;
  department_name: string | null;
  room_number: string | null;
  consultation_fee: number | null;
  avatar_url: string | null;
  specialization: string | null;
}

interface DepartmentOption {
  id: string;
  name: string;
  base_fee: number;
}

export function AdminStaffScreen({ openInviteDefault = false }: { openInviteDefault?: boolean }) {
  const [items, setItems] = useState<StaffRow[]>([]);
  const [counts, setCounts] = useState({ all: 0, doctors: 0, receptionists: 0 });
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'DOCTOR' | 'RECEPTIONIST'>('ALL');
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Invite modal state
  const [inviteOpen, setInviteOpen] = useState(openInviteDefault);
  const [invName, setInvName] = useState('');
  const [invRole, setInvRole] = useState<'DOCTOR' | 'RECEPTIONIST'>('DOCTOR');
  const [invEmail, setInvEmail] = useState('');
  const [invDept, setInvDept] = useState('dept_gen_med');
  const [invRoom, setInvRoom] = useState('Room 205');
  const [invFee, setInvFee] = useState('500');
  const [submitting, setSubmitting] = useState(false);

  // Edit doctor modal state
  const [editing, setEditing] = useState<StaffRow | null>(null);
  const [editFee, setEditFee] = useState('');
  const [editRoom, setEditRoom] = useState('');

  async function loadStaff() {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('q', search.trim());
      params.set('role', roleFilter);
      const res = await apiFetch<{ items: StaffRow[]; counts: { all: number; doctors: number; receptionists: number } }>(
        `/api/v1/admin/staff?${params.toString()}`
      );
      setItems(res.items);
      setCounts(res.counts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load staff directory.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadStaff();
  }, [search, roleFilter]);

  useEffect(() => {
    apiFetch<{ departments: DepartmentOption[] }>('/api/v1/admin/departments')
      .then((res) => setDepartments(res.departments))
      .catch(() => undefined);
  }, []);

  async function handleInvite(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setFeedback('');
    try {
      await apiFetch('/api/v1/admin/staff', {
        method: 'POST',
        body: JSON.stringify({
          fullName: invName,
          email: invEmail,
          role: invRole,
          departmentId: invDept,
          roomNumber: invRoom,
          consultationFee: Number(invFee),
        }),
      });
      setInviteOpen(false);
      setInvName('');
      setInvEmail('');
      setFeedback(`Invited ${invName} (${invRole.toLowerCase()}) and updated facility directory.`);
      await loadStaff();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invite failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleStatus(row: StaffRow) {
    const nextStatus = row.status === 'ACTIVE' ? 'DEACTIVATED' : 'ACTIVE';
    setError('');
    setFeedback('');
    try {
      await apiFetch(`/api/v1/admin/staff/${row.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setFeedback(
        nextStatus === 'DEACTIVATED'
          ? `${row.full_name} deactivated and active sessions revoked.`
          : `${row.full_name} reactivated.`
      );
      await loadStaff();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    }
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setSubmitting(true);
    setError('');
    try {
      await apiFetch(`/api/v1/admin/staff/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          consultationFee: Number(editFee),
          roomNumber: editRoom,
        }),
      });
      setEditing(null);
      setFeedback(`Updated profile settings for ${editing.full_name}.`);
      await loadStaff();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile changes.');
    } finally {
      setSubmitting(false);
    }
  }

  const getInitials = (name: string) =>
    name
      .replace(/^Dr\.\s+/i, '')
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() || '')
      .join('');

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="relative w-full sm:w-80">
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
            placeholder="Filter by name, role, or department"
            className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest pl-10 pr-3.5 py-2 text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-1 focus:ring-light-primary"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setRoleFilter('ALL')}
            className={`font-body text-label-sm px-3 py-1 rounded-full whitespace-nowrap ${
              roleFilter === 'ALL'
                ? 'bg-light-primary text-light-on-primary'
                : 'bg-light-surface-container text-light-on-surface-variant'
            }`}
          >
            All ({counts.all})
          </button>
          <button
            type="button"
            onClick={() => setRoleFilter('DOCTOR')}
            className={`font-body text-label-sm px-3 py-1 rounded-full whitespace-nowrap ${
              roleFilter === 'DOCTOR'
                ? 'bg-light-primary text-light-on-primary'
                : 'bg-light-surface-container text-light-on-surface-variant'
            }`}
          >
            Doctors ({counts.doctors})
          </button>
          <button
            type="button"
            onClick={() => setRoleFilter('RECEPTIONIST')}
            className={`font-body text-label-sm px-3 py-1 rounded-full whitespace-nowrap ${
              roleFilter === 'RECEPTIONIST'
                ? 'bg-light-primary text-light-on-primary'
                : 'bg-light-surface-container text-light-on-surface-variant'
            }`}
          >
            Receptionists ({counts.receptionists})
          </button>
          <button
            type="button"
            onClick={() => setInviteOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors ml-2"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              person_add
            </span>
            <span className="font-body text-label-lg whitespace-nowrap">Add staff account</span>
          </button>
        </div>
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

      {/* Staff Table */}
      <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                  Staff member
                </th>
                <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                  Role
                </th>
                <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                  Department / Room
                </th>
                <th scope="col" className="px-5 py-3 font-body text-label-md text-light-on-surface-variant">
                  Consultation fee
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
                  <td colSpan={6} className="px-5 py-6 text-center text-body-sm text-light-on-surface-variant">
                    Loading staff directory...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-6 text-center text-body-sm text-light-on-surface-variant">
                    No staff accounts match your filter.
                  </td>
                </tr>
              ) : (
                items.map((row) => (
                  <tr key={row.id} className="hover:bg-light-surface-container-low">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <AvatarImg
                          src={row.avatar_url}
                          alt={row.full_name}
                          initials={getInitials(row.full_name)}
                          className="w-9 h-9 rounded-full object-cover shrink-0"
                        />
                        <div>
                          <p className="font-body text-body-md text-light-on-surface">{row.full_name}</p>
                          <p className="font-body text-body-sm text-light-on-surface-variant">{row.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 font-body text-body-md text-light-on-surface">
                      {row.role === 'DOCTOR' ? 'Doctor' : row.role === 'RECEPTIONIST' ? 'Receptionist' : 'Admin'}
                    </td>
                    <td className="px-5 py-3.5 font-body text-body-md text-light-on-surface-variant">
                      {row.role === 'DOCTOR' && row.department_name
                        ? `${row.department_name} • ${row.room_number || 'OPD'}`
                        : row.department_label || 'Operations'}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-mono-md text-light-on-surface tabular-nums">
                      {row.role === 'DOCTOR' && row.consultation_fee !== null ? `₹${row.consultation_fee}` : '—'}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`font-body text-label-sm px-2.5 py-0.5 rounded-full whitespace-nowrap ${
                          row.status === 'ACTIVE'
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-light-surface-container text-light-on-surface-variant'
                        }`}
                      >
                        {row.status === 'ACTIVE' ? 'Active' : 'Deactivated'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-3">
                        {row.role === 'DOCTOR' && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(row);
                              setEditFee(String(row.consultation_fee || 500));
                              setEditRoom(row.room_number || 'Room 204');
                            }}
                            className="text-light-primary hover:underline font-body text-label-md"
                          >
                            Edit profile
                          </button>
                        )}
                        {row.role !== 'ADMIN' && (
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(row)}
                            className={`hover:underline font-body text-label-md ${
                              row.status === 'ACTIVE' ? 'text-light-error' : 'text-light-primary'
                            }`}
                          >
                            {row.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Invite Staff Modal */}
      {inviteOpen && (
        <div className="fixed inset-0 z-50 bg-light-inverse-surface/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleInvite}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg max-w-md w-full p-6 flex flex-col gap-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-sm text-light-on-surface">Invite staff member</h2>
              <button
                type="button"
                onClick={() => setInviteOpen(false)}
                aria-label="Close dialog"
                className="p-1.5 rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="flex flex-col gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="font-body text-label-md text-light-on-surface">Full name *</span>
                <input
                  type="text"
                  required
                  value={invName}
                  onChange={(e) => setInvName(e.target.value)}
                  placeholder="e.g., Dr. Priya Nair"
                  className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-body text-label-md text-light-on-surface">Role *</span>
                <select
                  value={invRole}
                  onChange={(e) => setInvRole(e.target.value as 'DOCTOR' | 'RECEPTIONIST')}
                  className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                >
                  <option value="DOCTOR">Doctor</option>
                  <option value="RECEPTIONIST">Receptionist</option>
                </select>
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-body text-label-md text-light-on-surface">Work email *</span>
                <input
                  type="email"
                  required
                  value={invEmail}
                  onChange={(e) => setInvEmail(e.target.value)}
                  placeholder="priya.nair@arogyaclinic.in"
                  className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                />
              </label>
              {invRole === 'DOCTOR' && (
                <>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-body text-label-md text-light-on-surface">Department</span>
                    <select
                      value={invDept}
                      onChange={(e) => {
                        setInvDept(e.target.value);
                        const match = departments.find((d) => d.id === e.target.value);
                        if (match) setInvFee(String(match.base_fee));
                      }}
                      className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                    >
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1.5">
                      <span className="font-body text-label-md text-light-on-surface">Room</span>
                      <input
                        type="text"
                        value={invRoom}
                        onChange={(e) => setInvRoom(e.target.value)}
                        className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                      />
                    </label>
                    <label className="flex flex-col gap-1.5">
                      <span className="font-body text-label-md text-light-on-surface">Fee (INR)</span>
                      <input
                        type="number"
                        min={0}
                        value={invFee}
                        onChange={(e) => setInvFee(e.target.value)}
                        className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                      />
                    </label>
                  </div>
                </>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setInviteOpen(false)}
                className="px-4 py-2 rounded border border-light-outline-variant text-light-on-surface font-body text-label-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-body text-label-lg disabled:opacity-60"
              >
                {submitting ? 'Sending...' : 'Send invite'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Doctor Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-light-inverse-surface/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg max-w-md w-full p-6 flex flex-col gap-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-sm text-light-on-surface">Edit {editing.full_name}</h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                aria-label="Close dialog"
                className="p-1.5 rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="flex flex-col gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="font-body text-label-md text-light-on-surface">Consultation room</span>
                <input
                  type="text"
                  required
                  value={editRoom}
                  onChange={(e) => setEditRoom(e.target.value)}
                  className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-body text-label-md text-light-on-surface">Consultation fee (INR)</span>
                <input
                  type="number"
                  min={0}
                  required
                  value={editFee}
                  onChange={(e) => setEditFee(e.target.value)}
                  className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded border border-light-outline-variant text-light-on-surface font-body text-label-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-body text-label-lg disabled:opacity-60"
              >
                {submitting ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
