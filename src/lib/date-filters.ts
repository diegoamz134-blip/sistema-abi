import { addDays, clinicDate, clinicTimestamp, formatDate } from './dates';

export type DateMode = 'all' | 'day' | 'week' | 'month' | 'custom' | 'sixMonths';
export interface DateRange { start: string | null; end: string | null }
export interface DateSelection { mode: DateMode; anchor: string; from: string; to: string }
export const MIN_FILTER_DATE = '1000-01-01';
export const MAX_FILTER_DATE = '9999-12-31';

export function validDate(value: string): boolean {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function shiftMonths(value: string, amount: number): string {
  if (!validDate(value) || !Number.isSafeInteger(amount)) return '';
  const date = new Date(`${value.slice(0, 7)}-01T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + amount);
  if (!Number.isFinite(date.getTime())) return '';
  const result = date.toISOString().split('T')[0];
  return validDate(result) ? result : '';
}

export function shiftDays(value: string, amount: number): string {
  if (!validDate(value) || !Number.isSafeInteger(amount)) return '';
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  if (!Number.isFinite(date.getTime())) return '';
  if (date.getTime() < Date.parse(`${MIN_FILTER_DATE}T12:00:00Z`)) return MIN_FILTER_DATE;
  if (date.getTime() > Date.parse(`${MAX_FILTER_DATE}T12:00:00Z`)) return MAX_FILTER_DATE;
  return date.toISOString().slice(0, 10);
}

function monthEnd(value: string): string {
  const date = new Date(`${value.slice(0, 7)}-01T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + 1, 0);
  return date.toISOString().slice(0, 10);
}

export function resolveDateRange(selection: DateSelection, today: string): DateRange | null {
  if (selection.mode === 'all') return { start: null, end: null };
  const anchor = selection.anchor || today;
  if (selection.mode === 'custom') {
    const start = selection.from;
    const end = selection.to;
    return validDate(start) && validDate(end) && start <= end ? { start, end } : null;
  }
  if (!validDate(anchor)) return null;
  if (selection.mode === 'day') return { start: anchor, end: anchor };
  if (selection.mode === 'week') {
    const weekday = new Date(`${anchor}T12:00:00Z`).getUTCDay();
    return { start: shiftDays(anchor, -((weekday + 6) % 7)), end: shiftDays(anchor, 6 - ((weekday + 6) % 7)) };
  }
  if (selection.mode === 'sixMonths') return { start: shiftMonths(anchor, -5) || MIN_FILTER_DATE, end: anchor };
  const start = `${anchor.slice(0, 7)}-01`;
  return { start, end: monthEnd(start) };
}

export function dateBounds(range: DateRange, column: string, timestamp = false) {
  if (!range.start || !range.end) return {};
  if (timestamp && range.end === MAX_FILTER_DATE) return { gte: [column, `${range.start}T00:00:00-05:00`], lte: [column, `${range.end}T23:59:59.999999-05:00`] };
  return timestamp
    ? { gte: [column, `${range.start}T00:00:00-05:00`], lt: [column, `${addDays(range.end, 1)}T00:00:00-05:00`] }
    : { gte: [column, range.start], lte: [column, range.end] };
}

export function datedKey(table: string, range: DateRange | null, column: string, timestamp = false, options: Record<string, unknown> = {}): string | null {
  return range ? `${table}:${JSON.stringify({ ...options, ...dateBounds(range, column, timestamp) })}` : null;
}

export function inDateRange(value: string | null | undefined, range: DateRange | null): boolean {
  if (!range || !value) return false;
  const timestamp = clinicTimestamp(value);
  if (!Number.isFinite(timestamp)) return false;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : clinicDate(new Date(timestamp));
  return (!range.start || date >= range.start) && (!range.end || date <= range.end);
}

export function dateRangeLabel(range: DateRange | null): string {
  if (!range) return 'Completa un intervalo válido: la fecha inicial no puede ser posterior a la final.';
  if (!range.start || !range.end) return 'Todas las fechas';
  return range.start === range.end ? formatDate(range.start) : `${formatDate(range.start)} — ${formatDate(range.end)}`;
}

export interface DateBucket { key: string; label: string; start: string; end: string }
export function dateBuckets(range: DateRange | null, values: string[]): DateBucket[] {
  if (!range) return [];
  const days = values.filter(value => Number.isFinite(clinicTimestamp(value))).map(value => /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : clinicDate(new Date(clinicTimestamp(value)))).filter(validDate).sort();
  const start = range.start || days[0];
  const end = range.end || days.at(-1);
  if (!start || !end || !validDate(start) || !validDate(end) || start > end) return [];
  const length = Math.round((Date.parse(`${end}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) / 86400000) + 1;
  const result: DateBucket[] = [];
  if (length <= 62) {
    for (let day = start; day <= end;) {
      result.push({ key: day, label: formatDate(day).slice(0, 5), start: day, end: day });
      if (day === end) break;
      day = addDays(day, 1);
    }
  } else if (length <= 365 * 5) {
    for (let month = `${start.slice(0, 7)}-01`; month && month <= end; month = shiftMonths(month, 1)) {
      result.push({ key: month.slice(0, 7), label: `${month.slice(5, 7)}/${month.slice(0, 4)}`, start: month < start ? start : month, end: monthEnd(month) > end ? end : monthEnd(month) });
    }
  } else {
    const lastYear = Number(end.slice(0, 4));
    const step = Math.ceil((lastYear - Number(start.slice(0, 4)) + 1) / 100);
    for (let year = Number(start.slice(0, 4)); year <= lastYear; year += step) {
      const last = Math.min(year + step - 1, lastYear);
      result.push({ key: String(year), label: year === last ? String(year) : `${year}–${last}`, start: `${year}-01-01` < start ? start : `${year}-01-01`, end: `${last}-12-31` > end ? end : `${last}-12-31` });
    }
  }
  return result;
}
