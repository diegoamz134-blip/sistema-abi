import { clinicDate } from './dates';

export type WeightUnit = 'kg' | 'g';

function shiftAgeMonths(date: string, months: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

export function ageParts(birthDate: string, today = clinicDate()) {
  const birth = new Date(`${birthDate}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || !Number.isFinite(birth.getTime()) || birth.toISOString().slice(0, 10) !== birthDate || birthDate > today) return null;
  const [year, month] = today.split('-').map(Number);
  let months = (year - birth.getUTCFullYear()) * 12 + month - birth.getUTCMonth() - 1;
  if (shiftAgeMonths(birthDate, months) > today) months--;
  return { years: Math.floor(months / 12), months: months % 12 };
}

export function birthDateFromAge(years: string, months: string, today = clinicDate()): string | null {
  if (years === '' && months === '') return null;
  if ((years !== '' && !/^\d+$/.test(years)) || (months !== '' && !/^\d+$/.test(months)) || Number(years) > 300 || Number(months) > 11) {
    throw new Error('Ingresa una edad válida: años enteros y meses entre 0 y 11.');
  }
  return shiftAgeMonths(today, -(Number(years) * 12 + Number(months)));
}

export function formatPetAge(birthDate: string, today = clinicDate()): string {
  const age = ageParts(birthDate, today);
  if (!age) return 'Edad no disponible';
  const years = age.years ? `${age.years} año${age.years === 1 ? '' : 's'}` : '';
  const months = age.months ? `${age.months} mes${age.months === 1 ? '' : 'es'}` : '';
  return [years, months].filter(Boolean).join(' y ') || 'Menos de 1 mes';
}

export function weightInKilograms(value: number | '', unit: WeightUnit): number | null {
  if (value === '') return null;
  const kg = unit === 'g' ? value / 1000 : value;
  if (!Number.isFinite(kg) || kg <= 0) throw new Error('Ingresa un peso mayor que cero.');
  return Number(kg.toPrecision(15));
}

export function convertWeight(value: number | '', from: WeightUnit, to: WeightUnit): number | '' {
  if (value === '' || from === to) return value;
  return Number((to === 'g' ? value * 1000 : value / 1000).toPrecision(15));
}

export function formatPetWeight(kg: number): string {
  const unit: WeightUnit = kg < 1 ? 'g' : 'kg';
  const value = convertWeight(kg, 'kg', unit) as number;
  return `${new Intl.NumberFormat('es-PE', { maximumSignificantDigits: 12 }).format(value)} ${unit}`;
}
