export const CLINIC_TIME_ZONE = 'America/Lima';

export function clinicDate(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: CLINIC_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function calendarDate(date: Date): string {
  // Calendar arithmetic uses UTC components; actual instants use clinicDate instead.
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

export function addDays(date: string, amount: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + amount);
  return value.toISOString().slice(0, 10);
}

export function formatDate(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value.split('-').reverse().join('/');
  const timestamp = clinicTimestamp(value);
  return Number.isFinite(timestamp)
    ? new Intl.DateTimeFormat('es-PE', { timeZone: CLINIC_TIME_ZONE, day: '2-digit', month: '2-digit', year: 'numeric' }).format(timestamp)
    : 'Fecha no disponible';
}

// Date-only values and appointment hours describe Lima wall time, never UTC midnight.
// Explicit offsets (including PostgreSQL timestamptz in UTC) retain the same instant.
export function clinicTimestamp(value: string, appointmentTime?: string): number {
  if (typeof value !== 'string') return NaN;
  const date = value.slice(0, 10);
  const calendar = new Date(`${date}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(calendar.getTime()) || calendar.toISOString().slice(0, 10) !== date) return NaN;
  if (value === date) {
    let time = '00:00';
    if (appointmentTime) {
      try {
        const parsed = parseTime(appointmentTime);
        time = `${String(Number(parsed.hora) % 12 + (parsed.amPm === 'PM' ? 12 : 0)).padStart(2, '0')}:${parsed.minuto}`;
      } catch { return NaN; }
    }
    return Date.parse(`${date}T${time}:00-05:00`);
  }
  // Legacy timestamps lacking an offset are also interpreted in the clinic's zone.
  const noOffset = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(value);
  return Date.parse(noOffset ? `${value.replace(' ', 'T')}-05:00` : value);
}

export function formatDateTime(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return formatDate(value);
  const timestamp = clinicTimestamp(value);
  if (!Number.isFinite(timestamp)) return 'Fecha no disponible';
  const time = new Intl.DateTimeFormat('es-PE', { timeZone: CLINIC_TIME_ZONE, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(timestamp);
  return `${formatDate(value)} ${time}`;
}

export function clinicTime(now = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: CLINIC_TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
}

export function parseTime(value: string) {
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i.exec(value.trim());
  if (!match) throw new Error('La hora no es válida.');
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const period = match[4]?.toUpperCase();
  if (minute > 59 || Number(match[3] ?? 0) > 59 || hour > (period ? 12 : 23) || (period && hour < 1)) throw new Error('La hora no es válida.');
  if (period) hour = (hour % 12) + (period === 'PM' ? 12 : 0);
  return { hora: String(hour % 12 || 12).padStart(2, '0'), minuto: String(minute).padStart(2, '0'), amPm: hour >= 12 ? 'PM' : 'AM' };
}

export function pickerTime(hora: string, minuto: string, amPm: string): string {
  if (!/^\d{1,2}$/.test(hora) || !/^\d{1,2}$/.test(minuto) || !['AM', 'PM'].includes(amPm)) throw new Error('Completa una hora válida.');
  const time = parseTime(`${hora}:${minuto.padStart(2, '0')} ${amPm}`);
  return `${time.hora}:${time.minuto} ${time.amPm}`;
}

export function timeMinutes(value: string): number {
  try {
    const { hora, minuto, amPm } = parseTime(value);
    return (Number(hora) % 12 + (amPm === 'PM' ? 12 : 0)) * 60 + Number(minuto);
  } catch {
    // A malformed legacy appointment must not crash the entire agenda.
    return Number.MAX_SAFE_INTEGER;
  }
}
