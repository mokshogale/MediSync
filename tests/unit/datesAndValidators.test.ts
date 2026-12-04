import assert from 'node:assert/strict';
import test from 'node:test';
import { computeSlotBucketKeys, isValidIsoDate, parseSlotMinutes } from '../../backend/utils/dates.ts';
import { validateInviteStaffInput, validateUpdateStaffInput } from '../../backend/validators/adminValidator.ts';
import { validateRegisterInput } from '../../backend/validators/authValidator.ts';
import { validateCreateBillInput, validateRecordPaymentInput } from '../../backend/validators/billingValidator.ts';
import { validateSaveEncounterInput } from '../../backend/validators/encounterValidator.ts';
import { validateCreatePatientInput } from '../../backend/validators/patientValidator.ts';

test('parseSlotMinutes parses 12h slots accurately', () => {
  assert.equal(parseSlotMinutes('12:00 AM'), 0);
  assert.equal(parseSlotMinutes('09:30 AM'), 570);
  assert.equal(parseSlotMinutes('12:00 PM'), 720);
  assert.equal(parseSlotMinutes('04:15 PM'), 975);
  assert.equal(parseSlotMinutes('invalid'), null);
});

test('computeSlotBucketKeys prevents overlapping duration intervals', () => {
  const b15 = computeSlotBucketKeys('2026-12-03', '10:30 AM', 15);
  assert.deepEqual(b15, ['2026-12-03|B:630', '2026-12-03|B:635', '2026-12-03|B:640']);

  const b20 = computeSlotBucketKeys('2026-12-03', '10:30 AM', 20);
  assert.deepEqual(b20, [
    '2026-12-03|B:630',
    '2026-12-03|B:635',
    '2026-12-03|B:640',
    '2026-12-03|B:645',
  ]);
  // Adjacent 10:45 AM shares B:645 with a 20-minute 10:30 AM slot
  const next = computeSlotBucketKeys('2026-12-03', '10:45 AM', 15);
  assert.ok(next.includes('2026-12-03|B:645'));
});

test('isValidIsoDate rejects impossible calendar dates', () => {
  assert.equal(isValidIsoDate('2026-12-03'), true);
  assert.equal(isValidIsoDate('2026-02-30'), false);
  assert.equal(isValidIsoDate('12-03-2026'), false);
});

test('validators reject invalid payloads and privilege escalation', () => {
  assert.throws(() =>
    validateRegisterInput({ fullName: 'A', email: 'bad', phone: '123', password: 'short' })
  );
  assert.throws(() =>
    validateInviteStaffInput({ fullName: 'Test Admin', email: 'a@b.com', role: 'ADMIN' })
  );
  assert.throws(() => validateUpdateStaffInput({ role: 'ADMIN' }));
  assert.throws(() =>
    validateCreatePatientInput({ fullName: 'Test', phone: '999', age: 30, gender: 'Male' })
  );
  assert.throws(() =>
    validateCreateBillInput({
      patientId: 'p1',
      doctorId: 'd1',
      lineItems: [{ label: 'Bad', amount: -50 }],
    })
  );
  assert.throws(() => validateRecordPaymentInput({ method: 'StripeOnlineGateway', amount: 100 }));
  assert.throws(() =>
    validateSaveEncounterInput({ appointmentId: 'a1', diagnosis: '', release: true })
  );
});
