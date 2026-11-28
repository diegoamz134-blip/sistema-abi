'use client';

import { useSyncExternalStore } from 'react';
import { addDays, clinicDate, clinicTimestamp } from './dates';

function subscribe(onChange: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  const schedule = () => {
    clearTimeout(timer);
    const now = new Date();
    const midnight = clinicTimestamp(addDays(clinicDate(now), 1));
    timer = setTimeout(refresh, Math.min(30_000, Math.max(1, midnight - now.getTime())));
  };
  const refresh = () => { onChange(); schedule(); };
  const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
  schedule();
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', onVisible);
  return () => { clearTimeout(timer); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', onVisible); };
}

// Changes the query keys when the clinic's day changes, including an open overnight tab.
export function useClinicToday() {
  return useSyncExternalStore(subscribe, clinicDate, () => '');
}
