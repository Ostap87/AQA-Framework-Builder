import type { ChildProcess } from 'node:child_process';

export const DEFAULT_COMBO_TIMEOUT_MINUTES: number;

export interface ComboGuard {
  readonly expired: boolean;
  track(child: ChildProcess): void;
  expire(kill?: (pid: number) => void): void;
}

/** The time limit per combo in minutes from HARNESS_COMBO_TIMEOUT_MINUTES; 0 means no limit. */
export function comboTimeoutMinutes(env?: Record<string, string | undefined>): number;
/** Kills the process `pid` and all its descendants. */
export function killTree(pid: number, platform?: NodeJS.Platform): void;
/** The child processes one combo is running; once expired, they are killed and no new one may start. */
export function createComboGuard(): ComboGuard;
/** Runs `run()` with a time limit of `ms` (0: none); on time-out kills the combo's processes. */
export function withTimeLimit<T>(
  run: () => Promise<T>,
  opts: { ms: number; guard: ComboGuard; kill?: (pid: number) => void; graceMs?: number },
): Promise<{ timedOut: false; outcome: T } | { timedOut: true }>;
