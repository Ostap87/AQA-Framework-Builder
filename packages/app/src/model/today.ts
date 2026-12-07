import { createContext } from 'react';

/** `date` as a local `YYYY-MM-DD` (the calendar day the user sees). */
export function isoDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Today's date for the freshness badges, provided by the app root. Only the wizard reads the clock; the engine and the
 * generator receive dates, so generation stays deterministic.
 */
export const TodayContext = createContext<string>(isoDay(new Date()));
