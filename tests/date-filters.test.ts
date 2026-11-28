import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveDateRange, dateBounds, inDateRange, dateBuckets, shiftMonths, datedKey, type DateSelection } from '../src/lib/date-filters';
import { timeMinutes } from '../src/lib/dates';

const selection = (mode: DateSelection['mode'], anchor = '2026-11-27'): DateSelection => ({ mode, anchor, from: '', to: '' });
test('any historical month includes its full length, including leap years', () => {
  assert.deepEqual(resolveDateRange(selection('month', '2024-02-15'), ''), { start: '2024-02-01', end: '2024-02-29' });
  assert.deepEqual(resolveDateRange(selection('month', '2023-02-15'), ''), { start: '2023-02-01', end: '2023-02-28' });
  assert.equal(shiftMonths('2026-01-31', -1), '2025-12-01');
  assert.equal(shiftMonths('2026-12-31', 1), '2027-01-01');
});
test('weeks run from Monday to Sunday across month and year boundaries', () => {
  assert.deepEqual(resolveDateRange(selection('week', '2027-01-01'), ''), { start: '2026-12-28', end: '2027-01-03' });
  assert.deepEqual(resolveDateRange(selection('week', '2027-01-03'), ''), { start: '2026-12-28', end: '2027-01-03' });
  assert.deepEqual(resolveDateRange(selection('week', '2027-01-04'), ''), { start: '2027-01-04', end: '2027-01-10' });
});
test('custom ranges reject missing, impossible and reversed dates', () => {
  const value = { ...selection('custom'), from: '2024-02-29', to: '2024-03-01' };
  assert.deepEqual(resolveDateRange(value, ''), { start: '2024-02-29', end: '2024-03-01' });
  assert.equal(resolveDateRange({ ...value, to: '' }, '2026-11-27'), null);
  assert.equal(resolveDateRange({ ...value, from: '2024-02-30' }, ''), null);
  assert.equal(resolveDateRange({ ...value, from: '2024-03-02' }, ''), null);
  assert.equal(datedKey('ventas', null, 'fecha', true), null);
});
test('all dates does not silently apply a recent-period limit', () => {
  const range = resolveDateRange(selection('all'), '');
  assert.deepEqual(range, { start: null, end: null });
  assert.ok(inDateRange('2020-01-01', range));
  assert.deepEqual(dateBounds(range!, 'fecha', true), {});
});
test('timestamp queries include the whole last day with an exclusive next-midnight bound', () => {
  const range = { start: '2024-02-29', end: '2024-02-29' };
  assert.deepEqual(dateBounds(range, 'fecha', true), { gte: ['fecha', '2024-02-29T00:00:00-05:00'], lt: ['fecha', '2024-03-01T00:00:00-05:00'] });
  assert.ok(inDateRange('2024-03-01T04:59:59.999999Z', range));
  assert.equal(inDateRange('2024-03-01T05:00:00Z', range), false);
  assert.equal(inDateRange('2024-02-29T04:59:59Z', range), false);
  assert.equal(inDateRange('invalid legacy timestamp', range), false);
});
test('charts adapt to days, months and historical years without clipping older records', () => {
  assert.equal(dateBuckets({ start: '2024-02-28', end: '2024-03-01' }, []).length, 3);
  const months = dateBuckets({ start: '2023-12-15', end: '2024-03-10' }, []);
  assert.equal(months.length, 4);
  assert.equal(months[0].start, '2023-12-15');
  assert.equal(months.at(-1)?.end, '2024-03-10');
  const all = dateBuckets({ start: null, end: null }, ['2020-01-01', '2026-11-27']);
  assert.equal(all[0].label, '2020');
  assert.equal(all.at(-1)?.label, '2026');
});
test('invalid legacy hours sort last without crashing the agenda', () => {
  assert.ok(timeMinutes('bad value') > timeMinutes('11:59 PM'));
});
