import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clinicDate, clinicTime, clinicTimestamp, calendarDate, addDays, formatDate, formatDateTime, parseTime, pickerTime, timeMinutes } from '../src/lib/dates';
import { inDateRange, dateBuckets } from '../src/lib/date-filters';

test('Lima dates do not advance at 19:00 or depend on the computer timezone', () => {
  assert.equal(clinicDate(new Date('2026-11-28T01:00:00Z')), '2026-11-27');
  assert.equal(clinicDate(new Date('2026-11-28T04:59:59Z')), '2026-11-27');
  assert.equal(clinicDate(new Date('2026-11-28T05:00:00Z')), '2026-11-28');
  assert.equal(clinicTime(new Date('2026-11-28T01:30:00Z')), '20:30');
});
test('date-only clinical records keep their calendar day', () => {
  assert.equal(formatDate('2026-11-27'), '27/11/2026');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
});
test('editing restores 12-hour and legacy 24-hour times including noon/midnight', () => {
  assert.deepEqual(parseTime('03:30 PM'), { hora: '03', minuto: '30', amPm: 'PM' });
  assert.deepEqual(parseTime('15:30:00'), { hora: '03', minuto: '30', amPm: 'PM' });
  assert.deepEqual(parseTime('00:00'), { hora: '12', minuto: '00', amPm: 'AM' });
  assert.equal(timeMinutes('12:00 PM'), 720);
  assert.equal(timeMinutes('12:00 AM'), 0);
  assert.equal(pickerTime('3', '5', 'PM'), '03:05 PM');
  assert.throws(() => pickerTime('', '30', 'AM'));
  assert.throws(() => parseTime('13:00 PM'));
  assert.throws(() => parseTime('10:60 AM'));
  assert.throws(() => parseTime('10:00:99'));
});

test('timestamps, receipts and clinical ordering use Lima across browser zones', () => {
  const originalZone = process.env.TZ;
  try {
    for (const zone of ['UTC', 'Asia/Tokyo', 'America/Los_Angeles', 'Pacific/Auckland']) {
      process.env.TZ = zone;
      assert.equal(clinicTimestamp('2024-02-29'), Date.parse('2024-02-29T05:00:00Z'));
      assert.equal(clinicTimestamp('2024-02-29', '11:45 PM'), Date.parse('2024-03-01T04:45:00Z'));
      assert.equal(formatDateTime('2024-03-01T04:59:59Z'), '29/02/2024 23:59:59');
      assert.equal(formatDateTime('2024-03-01T05:00:00Z'), '01/03/2024 00:00:00');
      assert.equal(formatDateTime('2024-02-29T23:59:59'), '29/02/2024 23:59:59');
      assert.equal(formatDateTime('2024-02-29T23:59:59-05:00'), '29/02/2024 23:59:59');
      assert.equal(formatDate('2024-03-01T04:59:59+00:00'), '29/02/2024');
      assert.equal(calendarDate(new Date(Date.UTC(2024, 1, 29))), '2024-02-29');
      assert.equal(clinicTime(new Date('2024-03-01T05:00:00Z')), '00:00');
      assert.equal(inDateRange('2024-02-29T23:59:59', { start: '2024-02-29', end: '2024-02-29' }), true);
      assert.equal(dateBuckets({ start: null, end: null }, ['2024-02-29T23:59:59'])[0].key, '2024-02-29');
      assert.ok(clinicTimestamp('2024-03-01', '12:00 AM') > clinicTimestamp('2024-03-01T04:59:59Z'));
      assert.ok(Number.isNaN(clinicTimestamp('2024-02-30')));
      assert.ok(Number.isNaN(clinicTimestamp('2024-02-29', '99:00')));
      assert.equal(formatDateTime('invalid'), 'Fecha no disponible');
    }
  } finally {
    if (originalZone === undefined) delete process.env.TZ;
    else process.env.TZ = originalZone;
  }
});
