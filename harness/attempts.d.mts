export type Result = 'PASS' | 'FLAKY' | 'FAIL' | 'SKIP';
export interface Attempt {
  result: Result;
  note?: string;
  seconds: string;
  /** A time limit stopped the combo. */
  hung?: boolean;
}
export interface Row extends Attempt {
  name: string;
  attempts: Attempt[];
}
export const MAX_RETRIED_COMBOS: number;
export const RESULTS: Result[];
export function comboRetries(env?: Record<string, string | undefined>): number;
export function withCommandTimeouts<T extends { result: string; note?: string }>(outcome: T, timeouts: readonly string[]): T;
export function combineAttempts<T extends Attempt>(attempts: readonly T[]): T & { attempts: readonly T[] };
export function retryBudget(retries: number, limit?: number): { take(attempt: { result: string; hung?: boolean }): boolean };
export function countResults(rows: readonly { result: string }[]): Record<Result, number>;
export interface ResultsOptions {
  planned: number;
  shard?: { index: number; count: number } | undefined;
  complete: boolean;
}
export interface ResultsDocument {
  schemaVersion: 1;
  os: string;
  shard: string | null;
  complete: boolean;
  planned: number;
  totals: Record<Result, number>;
  combos: { name: string; result: Result; note: string; seconds: number; attempts: { result: Result; note: string; seconds: number; hung: boolean }[] }[];
}
export function resultsDocument(rows: readonly Row[], options: ResultsOptions): ResultsDocument;
export function writeResults(path: string, rows: readonly Row[], options: ResultsOptions): void;
export function reportToGitHub(rows: readonly Row[], env?: Record<string, string | undefined>, log?: (line: string) => void): void;
