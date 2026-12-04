import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'medisync-test-'));
const tempDbPath = path.join(tempDir, 'test-medisync.db');
process.env.MEDISYNC_DB_PATH = tempDbPath;
process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'test-secret-key-at-least-32-characters-long';
process.env.CORS_ORIGIN = 'https://frontend.example.test/';

const { initSchema, seedDatabase, db } = await import('../../backend/db.ts');
const { createApiApp } = await import('../../backend/app.ts');
const { hashPassword } = await import('../../backend/middlewares/auth.ts');
const { provisionInitialAdminPassword } = await import('../../backend/bootstrap.ts');
const { resetRateLimiter } = await import('../../backend/middlewares/rateLimiter.ts');

initSchema();
seedDatabase();
const testPassword = 'TestPassword123!';
assert.throws(
  () => provisionInitialAdminPassword(undefined, true),
  /INITIAL_ADMIN_PASSWORD/
);
assert.equal(provisionInitialAdminPassword(testPassword), true);
assert.equal(provisionInitialAdminPassword('AnotherPassword123!'), false);
const testPasswordHash = hashPassword(testPassword);
db.prepare(`UPDATE users SET password_hash = ? WHERE password_hash IS NULL`).run(testPasswordHash);

const app = createApiApp();
const server = app.listen(0, '127.0.0.1');
await new Promise<void>((resolve) => server.once('listening', () => resolve()));
const port = (server.address() as AddressInfo).port;
const baseUrl = `http://127.0.0.1:${port}`;

test.after(() => {
  server.close();
  try {
    db.close();
  } catch {
    // ignore
  }
  fs.rmSync(tempDir, { recursive: true, force: true });
});

async function api(
  urlPath: string,
  options: { method?: string; token?: string; body?: unknown; rawBody?: string } = {}
) {
  const headers: Record<string, string> = {};
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined || options.rawBody !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method: options.method || 'GET',
    headers,
    body: options.rawBody ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined),
  });
  const buf = Buffer.from(await res.arrayBuffer());
  const contentType = res.headers.get('content-type') || '';
  let json: Record<string, unknown> = {};
  if (contentType.includes('application/json') && buf.length > 0) {
    json = JSON.parse(buf.toString('utf8')) as Record<string, unknown>;
  }
  return { status: res.status, headers: res.headers, json, buf };
}

async function signIn(email: string, tenantId?: string): Promise<string> {
  const res = await api('/api/v1/auth/login', {
    method: 'POST',
    body: { email, password: testPassword, ...(tenantId ? { tenantId } : {}) },
  });
  assert.equal(res.status, 200, `Sign-in failed for ${email}: ${JSON.stringify(res.json)}`);
  return String(res.json.token);
}

test('health endpoint & centralized 404/invalid JSON handling', async () => {
  const health = await api('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.status, 'ok');
  assert.equal(health.json.db, 'connected');

  const missing = await api('/api/v1/does-not-exist');
  assert.equal(missing.status, 404);
  assert.equal(missing.json.success, false);
  assert.equal(missing.json.code, 'NOT_FOUND');

  const demoLogin = await api('/api/v1/auth/demo-session', {
    method: 'POST',
    body: { email: 'riya.sharma@arogyaclinic.in' },
  });
  assert.equal(demoLogin.status, 404);

  const adminWithoutAuth = await api('/api/v1/admin/dashboard');
  assert.equal(adminWithoutAuth.status, 401);

  const adminLogin = await api('/api/v1/auth/login', {
    method: 'POST',
    body: { email: 'riya.sharma@arogyaclinic.in', password: testPassword },
  });
  assert.equal(adminLogin.status, 200);
  assert.equal((adminLogin.json.user as { role: string }).role, 'ADMIN');
  assert.equal(provisionInitialAdminPassword('DifferentPassword123!'), false);

  const badJson = await api('/api/v1/auth/login', { method: 'POST', rawBody: '{invalid-json' });
  assert.equal(badJson.status, 400);
  assert.equal(badJson.json.code, 'INVALID_JSON');
});

test('CORS preflight allows configured frontend origin and auth headers', async () => {
  const response = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://frontend.example.test',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'authorization,content-type',
    },
  });

  assert.equal(response.status, 204);
  assert.equal(response.headers.get('access-control-allow-origin'), 'https://frontend.example.test');
  assert.match(response.headers.get('access-control-allow-methods') || '', /POST/);
  assert.match(response.headers.get('access-control-allow-headers') || '', /Authorization/i);
  assert.match(response.headers.get('access-control-allow-headers') || '', /Content-Type/i);
});

test('auth registration, password login, logout, single-use reset, and session revocation', async () => {
  resetRateLimiter();
  const reg = await api('/api/v1/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Priya Nair',
      email: 'priya.nair@example.in',
      phone: '+91 98222 12345',
      age: 29,
      gender: 'Female',
      password: 'Password123!',
    },
  });
  assert.equal(reg.status, 201);
  const firstToken = String(reg.json.token);

  const dup = await api('/api/v1/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Priya Nair',
      email: 'priya.nair@example.in',
      phone: '+91 98222 12345',
      password: 'Password123!',
    },
  });
  assert.equal(dup.status, 409);

  const wrongPw = await api('/api/v1/auth/login', {
    method: 'POST',
    body: { email: 'priya.nair@example.in', password: 'WrongPassword!' },
  });
  assert.equal(wrongPw.status, 401);
  assert.equal(wrongPw.json.code, 'INVALID_CREDENTIALS');

  const login = await api('/api/v1/auth/login', {
    method: 'POST',
    body: { email: 'priya.nair@example.in', password: 'Password123!' },
  });
  assert.equal(login.status, 200);
  const secondToken = String(login.json.token);

  const forgot = await api('/api/v1/auth/forgot-password', {
    method: 'POST',
    body: { email: 'priya.nair@example.in' },
  });
  assert.equal(forgot.status, 200);
  const resetToken = String(forgot.json.previewResetToken);
  assert.ok(resetToken.length > 10);

  const reset = await api('/api/v1/auth/reset-password', {
    method: 'POST',
    body: { token: resetToken, newPassword: 'NewPassword123!' },
  });
  assert.equal(reset.status, 200);

  // Reuse of single-use token must fail
  const resetReuse = await api('/api/v1/auth/reset-password', {
    method: 'POST',
    body: { token: resetToken, newPassword: 'AnotherPassword123!' },
  });
  assert.equal(resetReuse.status, 400);
  assert.equal(resetReuse.json.code, 'INVALID_RESET_TOKEN');

  // Prior sessions must be revoked after password reset
  const meOld = await api('/api/v1/auth/me', { token: firstToken });
  assert.equal(meOld.status, 401);
  const meSecond = await api('/api/v1/auth/me', { token: secondToken });
  assert.equal(meSecond.status, 401);

  const loginNew = await api('/api/v1/auth/login', {
    method: 'POST',
    body: { email: 'priya.nair@example.in', password: 'NewPassword123!' },
  });
  assert.equal(loginNew.status, 200);
  const freshToken = String(loginNew.json.token);

  const logout = await api('/api/v1/auth/logout', { method: 'POST', token: freshToken });
  assert.equal(logout.status, 200);

  const afterLogout = await api('/api/v1/auth/me', { token: freshToken });
  assert.equal(afterLogout.status, 401);
});

test('RBAC, staff deactivation revokes active session (AT-13), and multi-tenant isolation', async () => {
  resetRateLimiter();
  const adminToken = await signIn('riya.sharma@arogyaclinic.in');
  const patientToken = await signIn('sameer.kulkarni@example.in');
  const puneAdminToken = await signIn('admin@sahyadriclinic.in', 'sahyadri-pune');

  // Patient blocked from admin routes
  const forbiddenAdmin = await api('/api/v1/admin/dashboard', { token: patientToken });
  assert.equal(forbiddenAdmin.status, 403);

  // Invite a receptionist, sign in as them, then deactivate them
  const invited = await api('/api/v1/admin/staff', {
    method: 'POST',
    token: adminToken,
    body: {
      fullName: 'Kiran Deshpande',
      email: 'kiran.desk@arogyaclinic.in',
      role: 'RECEPTIONIST',
    },
  });
  assert.equal(invited.status, 201);
  const staffId = String(invited.json.id);

  db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(testPasswordHash, staffId);
  const kiranToken = await signIn('kiran.desk@arogyaclinic.in');
  const kiranMe = await api('/api/v1/auth/me', { token: kiranToken });
  assert.equal(kiranMe.status, 200);

  const deactivate = await api(`/api/v1/admin/staff/${staffId}`, {
    method: 'PATCH',
    token: adminToken,
    body: { status: 'DEACTIVATED' },
  });
  assert.equal(deactivate.status, 200);

  const kiranAfter = await api('/api/v1/auth/me', { token: kiranToken });
  assert.equal(kiranAfter.status, 401);

  // Multi-tenant isolation: Pune admin cannot see Nashik patients or bill Nashik patient
  const punePatients = await api('/api/v1/patients', { token: puneAdminToken });
  assert.equal(punePatients.status, 200);
  const items = punePatients.json.items as Array<{ id: string }>;
  assert.ok(items.every((p) => p.id === 'pat_pune_1'));

  const crossTenantBill = await api('/api/v1/bills', {
    method: 'POST',
    token: puneAdminToken,
    body: {
      patientId: 'pat_sameer',
      doctorId: 'doc_arjun',
      lineItems: [{ label: 'Cross-tenant probe', amount: 500 }],
    },
  });
  assert.equal(crossTenantBill.status, 404);
});

test('concurrent double-booking prevention (AT-05), idempotency, reschedule, and cancel', async () => {
  resetRateLimiter();
  const sameerToken = await signIn('sameer.kulkarni@example.in');
  const ananyaToken = await signIn('ananya.verma@example.in');

  // Both patients concurrently try to book Dr. Arjun at 12:30 PM on 2026-12-12
  const [r1, r2] = await Promise.all([
    api('/api/v1/appointments', {
      method: 'POST',
      token: sameerToken,
      body: {
        doctorId: 'doc_arjun',
        aptDate: '2026-12-12',
        slotTime: '12:30 PM',
        reason: 'Fever',
        idempotencyKey: 'idem_sameer_1230',
      },
    }),
    api('/api/v1/appointments', {
      method: 'POST',
      token: ananyaToken,
      body: {
        doctorId: 'doc_arjun',
        aptDate: '2026-12-12',
        slotTime: '12:30 PM',
        reason: 'Cough',
        idempotencyKey: 'idem_ananya_1230',
      },
    }),
  ]);

  const statuses = [r1.status, r2.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [201, 409]);

  const winner = r1.status === 201 ? r1 : r2;
  const winnerToken = r1.status === 201 ? sameerToken : ananyaToken;
  const winnerIdem = r1.status === 201 ? 'idem_sameer_1230' : 'idem_ananya_1230';
  const aptId = String((winner.json.appointment as { id: string }).id);

  // Idempotency retry returns deduplicated response
  const retry = await api('/api/v1/appointments', {
    method: 'POST',
    token: winnerToken,
    body: {
      doctorId: 'doc_arjun',
      aptDate: '2026-12-12',
      slotTime: '12:30 PM',
      idempotencyKey: winnerIdem,
    },
  });
  assert.equal(retry.status, 200);
  assert.equal(retry.json.deduplicated, true);

  // Another patient cannot cancel winner's appointment
  const loserToken = r1.status === 201 ? ananyaToken : sameerToken;
  const crossCancel = await api(`/api/v1/appointments/${aptId}/cancel`, {
    method: 'PATCH',
    token: loserToken,
    body: { reason: 'Malicious cancel' },
  });
  assert.equal(crossCancel.status, 403);

  // Winner reschedules cleanly and cancels idempotently
  const resched = await api(`/api/v1/appointments/${aptId}/reschedule`, {
    method: 'PATCH',
    token: winnerToken,
    body: { aptDate: '2026-12-12', slotTime: '05:00 PM' },
  });
  assert.equal(resched.status, 200);

  const cancel1 = await api(`/api/v1/appointments/${aptId}/cancel`, {
    method: 'PATCH',
    token: winnerToken,
    body: { reason: 'Unable to attend' },
  });
  assert.equal(cancel1.status, 200);

  const cancel2 = await api(`/api/v1/appointments/${aptId}/cancel`, {
    method: 'PATCH',
    token: winnerToken,
    body: { reason: 'Unable to attend' },
  });
  assert.equal(cancel2.status, 200);
  assert.equal(cancel2.json.idempotent, true);
});

test('patient duplicate check (AT-02), idempotent check-in (AT-07), and emergency priority validation', async () => {
  resetRateLimiter();
  const receptionToken = await signIn('neha.patil@arogyaclinic.in');

  const create1 = await api('/api/v1/patients', {
    method: 'POST',
    token: receptionToken,
    body: {
      fullName: 'Rohan Desai',
      phone: '+91 98765 43210',
      age: 35,
      gender: 'Male',
    },
  });
  assert.equal(create1.status, 201);

  const dupWarn = await api('/api/v1/patients', {
    method: 'POST',
    token: receptionToken,
    body: {
      fullName: 'Rohan Desai Duplicate',
      phone: '9876543210',
      age: 35,
      gender: 'Male',
    },
  });
  assert.equal(dupWarn.status, 409);
  assert.equal(dupWarn.json.code, 'POSSIBLE_DUPLICATE');

  // Idempotent check-in for Meera's seeded booked appointment (apt_meera)
  const check1 = await api('/api/v1/queue/check-in', {
    method: 'POST',
    token: receptionToken,
    body: { appointmentId: 'apt_meera' },
  });
  assert.equal(check1.status, 201);
  const qId = String((check1.json.queueEntry as { id: string }).id);

  const check2 = await api('/api/v1/queue/check-in', {
    method: 'POST',
    token: receptionToken,
    body: { appointmentId: 'apt_meera' },
  });
  assert.equal(check2.status, 200);
  assert.equal(check2.json.idempotent, true);

  // Emergency flag without reason rejected
  const badPrio = await api(`/api/v1/queue/${qId}/priority`, {
    method: 'PATCH',
    token: receptionToken,
    body: { emergencyPriority: true, reason: '' },
  });
  assert.equal(badPrio.status, 400);

  const okPrio = await api(`/api/v1/queue/${qId}/priority`, {
    method: 'PATCH',
    token: receptionToken,
    body: { emergencyPriority: true, reason: 'High fever in pediatric patient' },
  });
  assert.equal(okPrio.status, 200);
});

test('consultation release, prescription PDF isolation (AT-06), versioned amendment (AT-10), and billing (AT-11/12)', async () => {
  resetRateLimiter();
  const doctorToken = await signIn('arjun.mehta@arogyaclinic.in');
  const ananyaToken = await signIn('ananya.verma@example.in');
  const sameerToken = await signIn('sameer.kulkarni@example.in');
  const receptionToken = await signIn('neha.patil@arogyaclinic.in');
  const adminToken = await signIn('riya.sharma@arogyaclinic.in');

  // Patient cannot access draft prescription rx_1043
  const draftBlock = await api('/api/v1/prescriptions/rx_1043/pdf', { token: ananyaToken });
  assert.equal(draftBlock.status, 403);
  assert.equal(draftBlock.json.code, 'NOT_RELEASED');

  // Doctor releases Ananya's consultation (apt_ananya)
  const releaseRes = await api('/api/v1/encounters/save', {
    method: 'POST',
    token: doctorToken,
    body: {
      appointmentId: 'apt_ananya',
      diagnosis: 'Acute bronchitis, post-viral',
      clinicalNotes: 'Hydration and rest advised.',
      medications: [{ medicine: 'Tab. Azithromycin 500 mg', dosage: '1-0-0', duration: '3 days' }],
      release: true,
    },
  });
  assert.equal(releaseRes.status, 200);

  // Ananya can download her released PDF
  const pdfOk = await api('/api/v1/prescriptions/rx_1043/pdf', { token: ananyaToken });
  assert.equal(pdfOk.status, 200);
  assert.ok(pdfOk.buf.subarray(0, 5).toString('utf8') === '%PDF-');

  // Sameer CANNOT download Ananya's prescription PDF (AT-06)
  const pdfBlocked = await api('/api/v1/prescriptions/rx_1043/pdf', { token: sameerToken });
  assert.equal(pdfBlocked.status, 403);

  // Doctor amending released prescription without reason fails; with reason increments version
  const amendNoReason = await api('/api/v1/encounters/save', {
    method: 'POST',
    token: doctorToken,
    body: {
      appointmentId: 'apt_ananya',
      diagnosis: 'Acute bronchitis, post-viral',
      medications: [{ medicine: 'Tab. Azithromycin 500 mg', dosage: '1-0-0', duration: '5 days' }],
      release: true,
      amendmentReason: '',
    },
  });
  assert.equal(amendNoReason.status, 400);
  assert.equal(amendNoReason.json.code, 'AMENDMENT_REASON_REQUIRED');

  const amendOk = await api('/api/v1/encounters/save', {
    method: 'POST',
    token: doctorToken,
    body: {
      appointmentId: 'apt_ananya',
      diagnosis: 'Acute bronchitis, post-viral',
      medications: [{ medicine: 'Tab. Azithromycin 500 mg', dosage: '1-0-0', duration: '5 days' }],
      release: true,
      amendmentReason: 'Extended antibiotic course',
    },
  });
  assert.equal(amendOk.status, 200);
  assert.equal((amendOk.json.prescription as { version: number; status: string }).version, 2);
  assert.equal((amendOk.json.prescription as { version: number; status: string }).status, 'AMENDED');

  // Billing: doctor has no access; negative amount returns clean 400
  const docBilling = await api('/api/v1/bills', { token: doctorToken });
  assert.equal(docBilling.status, 403);

  const negBill = await api('/api/v1/bills', {
    method: 'POST',
    token: receptionToken,
    body: {
      patientId: 'pat_ananya',
      doctorId: 'doc_arjun',
      lineItems: [{ label: 'Negative test', amount: -100 }],
    },
  });
  assert.equal(negBill.status, 400);
  assert.equal(negBill.json.code, 'VALIDATION_ERROR');

  // Record manual payment with idempotency (bill_0891)
  const pay1 = await api('/api/v1/bills/bill_0891/payments', {
    method: 'POST',
    token: receptionToken,
    body: {
      amount: 850,
      method: 'UPI / QR (confirmed at desk)',
      referenceNote: 'UPI Ref 123',
      idempotencyKey: 'pay_idem_0891',
    },
  });
  assert.equal(pay1.status, 201);

  const payRetry = await api('/api/v1/bills/bill_0891/payments', {
    method: 'POST',
    token: receptionToken,
    body: {
      amount: 850,
      method: 'UPI / QR (confirmed at desk)',
      idempotencyKey: 'pay_idem_0891',
    },
  });
  assert.equal(payRetry.status, 200);
  assert.equal(payRetry.json.deduplicated, true);

  // Receipt PDF works for owning patient, blocked for other patient
  const receiptOk = await api('/api/v1/bills/bill_0891/receipt.pdf', { token: ananyaToken });
  assert.equal(receiptOk.status, 200);
  assert.ok(receiptOk.buf.subarray(0, 5).toString('utf8') === '%PDF-');

  const receiptCross = await api('/api/v1/bills/bill_0891/receipt.pdf', { token: sameerToken });
  assert.equal(receiptCross.status, 403);

  // Reconciled admin reports: bill_0890 (500) + bill_0891 (850) = 1350
  const reports = await api('/api/v1/admin/reports', { token: adminToken });
  assert.equal(reports.status, 200);
  assert.equal(reports.json.monthlyRevenue, 1350);
  assert.equal(reports.json.paidBillsCount, 2);
});

test('patient profile update, appointment no-show, and bill void are scoped and idempotent', async () => {
  resetRateLimiter();
  const patientToken = await signIn('sameer.kulkarni@example.in');
  const receptionToken = await signIn('neha.patil@arogyaclinic.in');

  const profile = await api('/api/v1/patient/profile', {
    method: 'PATCH',
    token: patientToken,
    body: { address: 'Updated test address' },
  });
  assert.equal(profile.status, 200);
  assert.equal((profile.json.profile as { address: string }).address, 'Updated test address');

  const protectedProfile = await api('/api/v1/patient/profile', {
    method: 'PATCH',
    token: patientToken,
    body: { patientId: 'pat_ananya' },
  });
  assert.equal(protectedProfile.status, 400);

  const noShow = await api('/api/v1/appointments/apt_sameer/no-show', {
    method: 'PATCH',
    token: receptionToken,
    body: { reason: 'Patient did not arrive' },
  });
  assert.equal(noShow.status, 200);
  const noShowAgain = await api('/api/v1/appointments/apt_sameer/no-show', {
    method: 'PATCH', token: receptionToken, body: { reason: 'Retry' },
  });
  assert.equal(noShowAgain.status, 200);
  assert.equal(noShowAgain.json.idempotent, true);

  const voided = await api('/api/v1/bills/bill_0890/void', {
    method: 'POST', token: receptionToken, body: { reason: 'Entered against wrong patient' },
  });
  assert.equal(voided.status, 200);
  const voidedAgain = await api('/api/v1/bills/bill_0890/void', {
    method: 'POST', token: receptionToken, body: { reason: 'Retry' },
  });
  assert.equal(voidedAgain.status, 200);
  assert.equal(voidedAgain.json.idempotent, true);
});
