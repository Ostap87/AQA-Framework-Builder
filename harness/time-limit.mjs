// Plan 9i (integration review I-3, R-P642): a time limit per combo. A hung test run (the py-preset-telecom-single
// browser teardown hang) used to burn the whole CI job budget. When a combo runs longer than
// HARNESS_COMBO_TIMEOUT_MINUTES (default 30; 0 or off: no limit), the harness kills the process tree of every command
// the combo is running, refuses to start new ones, marks the combo FAIL and goes on with the next combo.
// The limit cannot interrupt a synchronous probe (spawnSync: version checks, git, test collection), so every probe runs
// through probeSync (review R-2, R-P667): a time limit of its own (5 min, SIGKILL), and none starts once the combo is
// out of time.
// QA 9i follow-ups (R-P660, R-P661): every combo runs in an async context of its own (AsyncLocalStorage), so a command
// that a timed-out combo starts late meets that combo's expired guard, never the next combo's; and cleanup a combo
// deferred (docker rm -f of its container, docker image rm -f) still runs after a time-out.
import { AsyncLocalStorage } from 'node:async_hooks';
import { spawnSync } from 'node:child_process';

export const DEFAULT_COMBO_TIMEOUT_MINUTES = 30;
export const PROBE_TIMEOUT_MS = 5 * 60_000;
const KILL_TIMEOUT_MS = 30_000;
const TIMED_OUT = Symbol('timed out');
const guardStorage = new AsyncLocalStorage();

/** The time limit per combo in minutes from HARNESS_COMBO_TIMEOUT_MINUTES; 0 means no limit. */
export function comboTimeoutMinutes(env = process.env) {
  const value = env.HARNESS_COMBO_TIMEOUT_MINUTES?.trim();
  if (!value) return DEFAULT_COMBO_TIMEOUT_MINUTES;
  if (value === 'off') return 0;
  const minutes = Number(value);
  if (!Number.isFinite(minutes) || minutes < 0) {
    throw new Error(`HARNESS_COMBO_TIMEOUT_MINUTES must be a number of minutes (0 or off: no limit), got "${value}"`);
  }
  return minutes;
}

/** Kills the process `pid` and all its descendants. */
export function killTree(pid, platform = process.platform) {
  if (platform === 'win32') {
    const result = spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', timeout: KILL_TIMEOUT_MS });
    // Review R-5 (R-P669): 128 means the process is already gone; anything else may leave a process running.
    if (result.status !== 0 && result.status !== 128) {
      console.warn(`  warning: taskkill /T /F of process ${pid} failed (${result.error?.message ?? `exit code ${result.status}`})`);
    }
    return;
  }
  const ps = spawnSync('ps', ['-A', '-o', 'pid=,ppid='], { encoding: 'utf8', timeout: KILL_TIMEOUT_MS });
  const children = new Map();
  for (const line of (ps.stdout ?? '').split('\n')) {
    const [child, parent] = line.trim().split(/\s+/).map(Number);
    if (!child || !parent) continue;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(child);
  }
  const tree = [];
  const pending = [pid];
  while (pending.length > 0) {
    const next = pending.pop();
    tree.push(next);
    pending.push(...(children.get(next) ?? []));
  }
  for (const member of tree) {
    try {
      process.kill(member, 'SIGKILL');
    } catch {
      // Already gone.
    }
  }
}

/**
 * spawnSync for a short probe of a combo (a version check, git, test collection; R-P667): killed with SIGKILL after
 * `timeoutMs`, which then throws, so the combo FAILs instead of blocking the harness. It throws without starting the
 * command when the calling combo's guard has expired (a late probe of a timed-out combo).
 */
export function probeSync(command, args, options = {}, { timeoutMs = PROBE_TIMEOUT_MS, spawn = spawnSync } = {}) {
  if (currentGuard()?.expired) throw new Error(`${command} not started: the combo ran out of time`);
  const result = spawn(command, args, { ...options, timeout: timeoutMs, killSignal: 'SIGKILL' });
  if (result.error?.code === 'ETIMEDOUT') {
    throw new Error(`${[command, ...args].join(' ')} did not finish in ${timeoutMs / 1000} s and was killed`);
  }
  return result;
}

/** The child processes one combo is running; once expired, they are killed and no new one may start. */
export function createComboGuard() {
  const children = new Set();
  const cleanups = new Set();
  // Review R-3 (R-P666): cleanup the combo itself started and that is still running; cleanUp() waits for it.
  const inflight = new Set();
  let expired = false;
  return {
    get expired() {
      return expired;
    },
    track(child) {
      children.add(child);
      child.once('close', () => children.delete(child));
    },
    expire(kill = killTree) {
      expired = true;
      for (const child of children) if (child.pid) kill(child.pid);
    },
    /**
     * Registers cleanup that must run even if the combo times out; returns a function that runs it now (once). Cleanup
     * still pending when the combo ends (after a time-out, or if it returned or threw early) runs in `cleanUp()`, which
     * also waits for cleanup the combo started itself and that is still running.
     */
    defer(cleanup) {
      cleanups.add(cleanup);
      return async () => {
        if (!cleanups.delete(cleanup)) return;
        const running = Promise.resolve().then(cleanup);
        inflight.add(running);
        try {
          await running;
        } finally {
          inflight.delete(running);
        }
      };
    },
    /**
     * Runs the pending cleanup, the last registered first, then waits for the cleanup still in flight; a failing step
     * does not stop the others.
     */
    async cleanUp() {
      for (const cleanup of [...cleanups].reverse()) {
        cleanups.delete(cleanup);
        try {
          await cleanup();
        } catch {
          // Best effort: the next cleanup step still runs.
        }
      }
      await Promise.allSettled([...inflight]);
    },
  };
}

/** The guard of the combo whose async context this is (see `withTimeLimit`), or undefined outside a combo. */
export function currentGuard() {
  return guardStorage.getStore();
}

/**
 * Runs `run()` with a time limit of `ms` (0: none), with `guard` as `currentGuard()` in its async context. On time-out
 * the guard kills the combo's processes, then the combo gets up to `graceMs` to unwind (its next commands return at
 * once) so that it never overlaps the next combo. Deferred cleanup still pending at the end then runs, and cleanup the
 * combo started itself is awaited (R-P666).
 */
export async function withTimeLimit(run, { ms, guard, kill = killTree, graceMs = 60_000 }) {
  try {
    return await limited(() => guardStorage.run(guard, run), { ms, guard, kill, graceMs });
  } finally {
    await guard.cleanUp();
  }
}

async function limited(run, { ms, guard, kill, graceMs }) {
  const work = run();
  if (!ms) return { timedOut: false, outcome: await work };
  let timer;
  const limit = new Promise((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), ms);
  });
  try {
    const first = await Promise.race([work.then((outcome) => ({ outcome })), limit]);
    if (first !== TIMED_OUT) return { timedOut: false, outcome: first.outcome };
  } finally {
    clearTimeout(timer);
  }
  guard.expire(kill);
  let grace;
  await Promise.race([
    work.catch(() => undefined),
    new Promise((resolve) => {
      grace = setTimeout(resolve, graceMs);
    }),
  ]);
  clearTimeout(grace);
  return { timedOut: true };
}
