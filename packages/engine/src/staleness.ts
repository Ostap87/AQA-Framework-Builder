/** A catalog fact older than this many days is shown as stale (one quarter, the G11 re-verification cadence). */
export const STALE_AFTER_DAYS = 90;

export interface Staleness {
  /** Whole days from `verifiedAt` to `today` (negative when `verifiedAt` is in the future). */
  ageDays: number;
  stale: boolean;
}

const DAY_MS = 86_400_000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function utcDay(date: string): number {
  const m = ISO_DATE.exec(date);
  if (m === null) throw new Error(`Expected a YYYY-MM-DD date, got "${date}".`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY_MS;
}

/**
 * How old a `verifiedAt` date is on `today` (both `YYYY-MM-DD`). Pure: the caller passes today's date, so the engine
 * never reads the clock and generation stays deterministic.
 */
export function staleness(verifiedAt: string, today: string, maxAgeDays: number = STALE_AFTER_DAYS): Staleness {
  const ageDays = utcDay(today) - utcDay(verifiedAt);
  return { ageDays, stale: ageDays > maxAgeDays };
}

/** The earliest and the latest `verifiedAt` of `dates` (`YYYY-MM-DD` strings compare as text); `null` when empty. */
export function verifiedRange(dates: readonly string[]): { from: string; to: string } | null {
  if (dates.length === 0) return null;
  const sorted = [...dates].sort();
  return { from: sorted[0]!, to: sorted[sorted.length - 1]! };
}
