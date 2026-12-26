// Plan 9i (integration review I-3, R-P642): a time limit per combo. A hung test run (the py-preset-telecom-single
// browser teardown hang) used to burn the whole CI job budget. When a combo runs longer than
// HARNESS_COMBO_TIMEOUT_MINUTES (default 30; 0 or off: no limit), the harness kills the process tree of every command
// the combo is running, refuses to start new ones, marks the combo FAIL and goes on with the next combo.
// The limit cannot interrupt a synchronous probe (spawnSync: version checks, git, test collection), so every probe runs
// through probeSync (review R-2, R-P667): a time limit of its own (5 min, SIGKILL), and none starts once the combo is
// out of time. QA QF-5 (R-P672): a probe killed on its time-out takes its child processes with it; QF-6: a timed-out or
// refused probe is recorded on the combo's guard, and run-harness writes it to the combo log.
// QA 9i follow-ups (R-P660, R-P661): every combo runs in an async context of its own (AsyncLocalStorage), so a command
// that a timed-out combo starts late meets that combo's expired guard, never the next combo's; and cleanup a combo
// deferred (docker rm -f of its container, docker image rm -f) still runs after a time-out.
import { AsyncLocalStorage } from 'node:async_hooks';
import { spawnSync } from 'node:child_process';
import { commandLine as maskedCommandLine, redact } from './hang-evidence.mjs';

export const DEFAULT_COMBO_TIMEOUT_MINUTES = 30;
export const PROBE_TIMEOUT_MS = 5 * 60_000;
const KILL_TIMEOUT_MS = 30_000;
const PROBE_OUTPUT_LINES = 20;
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
 * Kills what a probe that spawnSync killed on its time-out left running (QA QF-5, R-P672): spawnSync kills only the
 * probe itself, not its children (`uv run` -> python, cmd.exe -> node). On Windows those still name the dead probe as
 * their parent, so they are found by parent id; only processes started after the probe (`since`, ms) count, so a
 * reused process id cannot hit an unrelated process. Elsewhere the probe led a process group of its own (`detached` in
 * probeSync), and the group is killed.
 */
export function killProbeLeftovers(pid, since, platform = process.platform) {
  if (!pid) return;
  if (platform !== 'win32') {
    try {
      process.kill(-pid, 'SIGKILL');
    } catch {
      // The group is already gone.
    }
    return;
  }
  const list = spawnSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Get-CimInstance Win32_Process -Filter 'ParentProcessId=${pid}' | ForEach-Object { '{0} {1}' -f $_.ProcessId, ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds() }`,
    ],
    { encoding: 'utf8', timeout: KILL_TIMEOUT_MS, windowsHide: true },
  );
  for (const line of (list.stdout ?? '').split(/\r?\n/)) {
    const [child, created] = line.trim().split(/\s+/).map(Number);
    if (child && created >= since - 1000) killTree(child, platform);
  }
}

/** The last lines of a probe's output for the combo log; empty when there is none. */
function outputTail(label, text) {
  const trimmed = String(text ?? '').trimEnd();
  if (!trimmed) return '';
  const lines = trimmed.split(/\r?\n/).slice(-PROBE_OUTPUT_LINES);
  return `${label} (last ${lines.length} lines):\n${lines.join('\n')}\n`;
}

/**
 * spawnSync for a short probe of a combo (a version check, git, test collection; R-P667): killed with SIGKILL after
 * `timeoutMs`, together with its child processes (R-P672), which then throws, so the combo FAILs instead of blocking the
 * harness. It throws without starting the command when the calling combo's guard has expired (a late probe of a
 * timed-out combo). Either case is recorded on the guard (command line, output so far) for the combo log.
 */
export function probeSync(
  command,
  args,
  options = {},
  { timeoutMs = PROBE_TIMEOUT_MS, spawn = spawnSync, killLeftovers = killProbeLeftovers } = {},
) {
  const guard = currentGuard();
  // Secrets masked (W5): the messages reach the log, the note of the combo and results.json.
  const commandLine = maskedCommandLine(command, args, options.env);
  if (guard?.expired) {
    guard.record(`probe not started, the combo ran out of time: ${commandLine}\n`);
    throw new Error(`${command} not started: the combo ran out of time`);
  }
  const since = Date.now();
  // Outside Windows the probe leads a process group of its own, so its children can be killed with it (R-P672).
  const result = spawn(command, args, {
    ...options,
    ...(process.platform === 'win32' ? {} : { detached: true }),
    timeout: timeoutMs,
    killSignal: 'SIGKILL',
  });
  if (result.error?.code === 'ETIMEDOUT') {
    killLeftovers(result.pid, since);
    if (guard) guard.probeHung = true;
    const message = `${commandLine} did not finish in ${timeoutMs / 1000} s and was killed`;
    guard?.record(`probe timed out: ${message}\n${redact(outputTail('stdout', result.stdout), options.env)}${redact(outputTail('stderr', result.stderr), options.env)}`);
    throw new Error(message);
  }
  return result;
}

/** The child processes one combo is running; once expired, they are killed and no new one may start. */
export function createComboGuard() {
  const children = new Set();
  const cleanups = new Set();
  // Review R-3 (R-P666): cleanup the combo itself started and that is still running; cleanUp() waits for it.
  const inflight = new Set();
  const notes = [];
  let expired = false;
  return {
    /** Messages of the commands that ran into the time limit per command (W5, command-limit.mjs). */
    commandTimeouts: [],
    /** Whether a probe hung (W5): such a combo gets no retry. */
    probeHung: false,
    /** When the combo runs out of time (ms); undefined without a limit (W5). */
    deadline: undefined,
    get expired() {
      return expired;
    },
    /** Notes for the combo log (QA QF-6, R-P672): probes that timed out or were refused. */
    get notes() {
      return [...notes];
    },
    record(note) {
      notes.push(note);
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
  if (ms) guard.deadline = Date.now() + ms;
  const work = run();
  if (!ms) return { timedOut: false, outcome: await work };
  let timer;
  const limit = new Promise((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), Math.min(ms, 2 ** 31 - 1));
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
