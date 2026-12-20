import type { ChildProcess } from 'node:child_process';

export const DEFAULT_COMBO_TIMEOUT_MINUTES: number;

export interface ComboGuard {
  readonly expired: boolean;
  track(child: ChildProcess): void;
  expire(kill?: (pid: number) => void): void;
  /** Registers cleanup that runs even after a time-out; the returned function runs it now (once). */
  defer(cleanup: () => Promise<unknown> | unknown): () => Promise<void>;
  /** Runs the pending cleanup, the last registered first, then waits for cleanup still in flight. */
  cleanUp(): Promise<void>;
}

/** The time limit per combo in minutes from HARNESS_COMBO_TIMEOUT_MINUTES; 0 means no limit. */
export function comboTimeoutMinutes(env?: Record<string, string | undefined>): number;
/** Kills the process `pid` and all its descendants. */
export function killTree(pid: number, platform?: NodeJS.Platform): void;
/** The child processes one combo is running; once expired, they are killed and no new one may start. */
export function createComboGuard(): ComboGuard;
/** The guard of the combo whose async context this is, or undefined outside a combo. */
export function currentGuard(): ComboGuard | undefined;
/**
 * Runs `run()` with a time limit of `ms` (0: none) and `guard` as `currentGuard()`; on time-out kills the combo's
 * processes; pending deferred cleanup runs at the end.
 */
export function withTimeLimit<T>(
  run: () => Promise<T>,
  opts: { ms: number; guard: ComboGuard; kill?: (pid: number) => void; graceMs?: number },
): Promise<{ timedOut: false; outcome: T } | { timedOut: true }>;
