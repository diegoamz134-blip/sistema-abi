'use client';

import { useMemo, useState } from 'react';
import { type DateMode, type DateSelection, resolveDateRange, shiftMonths, shiftDays } from './date-filters';
import { useClinicToday } from './use-clinic-today';

export function useDateFilter(initialMode: DateMode = 'all') {
  const today = useClinicToday();
  const [selection, setSelection] = useState<DateSelection>({ mode: initialMode, anchor: '', from: '', to: '' });
  const range = useMemo(() => resolveDateRange(selection, today), [selection, today]);
  const anchor = selection.anchor || today;
  const changeMode = (mode: DateMode) => setSelection(current => ({
    ...current, mode,
    from: current.from || range?.start || today,
    to: current.to || range?.end || today,
  }));
  return {
    ...selection, range, anchor, today,
    from: selection.from, to: selection.to,
    changeMode,
    setAnchor: (value: string) => setSelection(current => ({ ...current, anchor: value })),
    setFrom: (value: string) => setSelection(current => ({ ...current, from: value })),
    setTo: (value: string) => setSelection(current => ({ ...current, to: value })),
    reset: () => setSelection({ mode: initialMode, anchor: '', from: '', to: '' }),
    shift: (direction: number) => {
      if (!anchor) return;
      const next = selection.mode === 'month' ? shiftMonths(anchor, direction) : shiftDays(anchor, direction * (selection.mode === 'week' ? 7 : 1));
      if (next) setSelection(current => ({ ...current, anchor: next }));
    },
  };
}

export type DateFilterControl = ReturnType<typeof useDateFilter>;
