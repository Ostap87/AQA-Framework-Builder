import type { ChildProcess } from 'node:child_process';

export const DEFAULT_COMBO_TIMEOUT_MINUTES: number;
export const PROBE_TIMEOUT_MS: number;

export interface ComboGuard {
  readonly expired: boolean;
  /** Messages of the commands that ran into the time limit per command (W5). */
  readonly commandTimeouts: string[];
  /** Whether a probe hung (W5). */
  probeHung: boolean;
  /** When the combo runs out of time (ms); undefined without a limit (W5). */
  deadline: number | undefined;
  /** Notes for the combo log: probes that timed out or were refused (R-P672). */
  readonly notes: string[];
  record(note: string): void;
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
/** Kills the child processes a probe left running after spawnSync killed it on its time-out (R-P672). */
export function killProbeLeftovers(pid: number | undefined, since: number, platform?: NodeJS.Platform): void;
/**
 * spawnSync for a short probe of a combo: killed with SIGKILL after `timeoutMs` (default 5 min), with its child
 * processes, which then throws; throws without starting the command once the calling combo's guard has expired. Either
 * case is recorded on the combo's guard.
 */
export function probeSync(
  command: string,
  args: readonly string[],
  options?: import('node:child_process').SpawnSyncOptionsWithStringEncoding,
  opts?: {
    timeoutMs?: number;
    spawn?: typeof import('node:child_process').spawnSync;
    killLeftovers?: (pid: number | undefined, since: number) => void;
  },
): import('node:child_process').SpawnSyncReturns<string>;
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
