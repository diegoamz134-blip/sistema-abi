'use client';

import { useId } from 'react';
import { dateRangeLabel, MIN_FILTER_DATE, MAX_FILTER_DATE, type DateMode } from '@/lib/date-filters';
import type { DateFilterControl } from '@/lib/use-date-filter';

export default function DateFilter({ filter, label = 'Fecha', onChange }: { filter: DateFilterControl; label?: string; onChange?: () => void }) {
  const id = useId();
  const field = 'min-w-0 w-full rounded-xl border border-[var(--color-border)] bg-white px-3 py-2 text-sm text-[var(--color-ink)]';
  return <section aria-label={`Filtrar por ${label.toLowerCase()}`} className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-accent-light)]/60 p-4 space-y-3">
    <div className="flex flex-wrap gap-3 items-end">
      <label htmlFor={`${id}-mode`} className="space-y-1 text-xs font-medium text-[var(--color-muted)] flex-1 min-w-[150px]">
        <span className="block">{label}: período</span>
        <select id={`${id}-mode`} disabled={!filter.today} value={filter.mode} className={field} onChange={event => { filter.changeMode(event.target.value as DateMode); onChange?.(); }}>
          <option value="all">Todas las fechas</option><option value="day">Por día</option><option value="week">Por semana</option><option value="month">Por mes</option><option value="custom">Rango personalizado</option><option value="sixMonths">Últimos seis meses</option>
        </select>
      </label>
      {['day', 'week', 'month', 'sixMonths'].includes(filter.mode) && <label htmlFor={`${id}-anchor`} className="space-y-1 text-xs font-medium text-[var(--color-muted)] flex-1 min-w-[150px]">
        <span className="block">{filter.mode === 'month' ? 'Mes y año' : filter.mode === 'week' ? 'Fecha de la semana' : 'Fecha de referencia'}</span>
        <input id={`${id}-anchor`} disabled={!filter.today} min={filter.mode === 'month' ? MIN_FILTER_DATE.slice(0, 7) : MIN_FILTER_DATE} max={filter.mode === 'month' ? MAX_FILTER_DATE.slice(0, 7) : MAX_FILTER_DATE} type={filter.mode === 'month' ? 'month' : 'date'} value={filter.mode === 'month' ? filter.anchor.slice(0, 7) : filter.anchor} className={field} onChange={event => { filter.setAnchor(event.target.value && filter.mode === 'month' ? `${event.target.value}-01` : event.target.value); onChange?.(); }} />
      </label>}
      {filter.mode === 'custom' && <>
        <label htmlFor={`${id}-from`} className="space-y-1 text-xs font-medium text-[var(--color-muted)] flex-1 min-w-[150px]"><span className="block">Desde</span><input id={`${id}-from`} type="date" value={filter.from} className={field} onChange={event => { filter.setFrom(event.target.value); onChange?.(); }} /></label>
        <label htmlFor={`${id}-to`} className="space-y-1 text-xs font-medium text-[var(--color-muted)] flex-1 min-w-[150px]"><span className="block">Hasta</span><input id={`${id}-to`} type="date" value={filter.to} className={field} onChange={event => { filter.setTo(event.target.value); onChange?.(); }} /></label>
      </>}
      {['day', 'week', 'month'].includes(filter.mode) && <div className="flex gap-2"><button type="button" aria-label="Período anterior" className={field} onClick={() => { filter.shift(-1); onChange?.(); }}>←</button><button type="button" aria-label="Período siguiente" className={field} onClick={() => { filter.shift(1); onChange?.(); }}>→</button></div>}
      <button type="button" onClick={() => { filter.reset(); onChange?.(); }} className="rounded-xl border border-[var(--color-border)] bg-white px-3 py-2 text-sm font-medium">Restablecer</button>
    </div>
    <p role={filter.range || !filter.today ? 'status' : 'alert'} className={`text-xs ${filter.range ? 'text-[var(--color-muted)]' : 'text-[var(--color-danger)]'}`}>{filter.today ? dateRangeLabel(filter.range) : 'Preparando fechas…'}{filter.mode === 'week' && ' · Lunes a domingo'}</p>
  </section>;
}
