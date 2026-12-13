export interface LockHolder {
  pid: number;
  host?: string;
  cwd: string;
  startedAt: string;
  combos?: number;
}

export interface StaleCheck {
  now: number;
  uptimeSeconds: number;
  isAlive: (pid: number) => boolean;
  maxAgeHours: number;
}

/** The lock file path, or undefined when HARNESS_LOCK is off / 0. */
export function lockPath(env?: Record<string, string | undefined>): string | undefined;
export function processAlive(pid: number): boolean;
/** Whether the lock content `holder` no longer guards a running harness. */
export function isStale(holder: unknown, check: StaleCheck): boolean;
/** One attempt: create the lock, or take over a stale one, or report its live holder. */
export function tryAcquire(
  path: string,
  content: LockHolder,
  check: StaleCheck,
): { acquired: true } | { acquired: false; holder: LockHolder | undefined };
/** Waits until the lock at `path` is free, takes it and returns its release function (also called on exit). */
export function acquireLock(
  path: string,
  opts?: {
    pid?: number;
    cwd?: string;
    combos?: number;
    log?: (message: string) => void;
    isAlive?: (pid: number) => boolean;
    sleep?: (ms: number) => Promise<void>;
    pollMs?: number;
    maxAgeHours?: number;
  },
): Promise<() => void>;
