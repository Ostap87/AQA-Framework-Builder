// One harness run at a time per machine. Two full runs in parallel (from two clones, or a second terminal)
// starve each other of CPU and memory, time out and fail combos that pass alone. The lock is a file created
// atomically ('wx'); a second run waits until it is gone. A lock is stale, and is taken over, when its process
// is gone, when it was taken before the last boot (pid reuse after a reboot), or after HARNESS_LOCK_MAX_HOURS.
import { closeSync, openSync, readFileSync, rmSync, writeSync } from 'node:fs';
import { hostname, tmpdir, uptime } from 'node:os';
import { join, resolve } from 'node:path';

const DEFAULT_MAX_AGE_HOURS = 12;

/** The lock file path, or undefined when HARNESS_LOCK is off / 0. */
export function lockPath(env = process.env) {
  const value = env.HARNESS_LOCK?.trim();
  if (value === 'off' || value === '0') return undefined;
  return value ? resolve(value) : join(tmpdir(), 'aqa-framework-builder-harness.lock');
}

export function processAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    // EPERM: the process exists but belongs to another user.
    return e?.code === 'EPERM';
  }
}

/** Whether the lock content `holder` no longer guards a running harness. */
export function isStale(holder, { now, uptimeSeconds, isAlive, maxAgeHours }) {
  const started = Date.parse(holder?.startedAt ?? '');
  if (!Number.isInteger(holder?.pid) || Number.isNaN(started)) return true;
  if (started < now - uptimeSeconds * 1000) return true;
  if (now - started > maxAgeHours * 3_600_000) return true;
  return !isAlive(holder.pid);
}

function readHolder(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    if (e?.code === 'ENOENT') return null;
    return undefined;
  }
}

/** One attempt: create the lock, or take over a stale one, or report its live holder. */
export function tryAcquire(path, content, opts) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const fd = openSync(path, 'wx');
      try {
        writeSync(fd, `${JSON.stringify(content, null, 2)}\n`);
      } finally {
        closeSync(fd);
      }
      return { acquired: true };
    } catch (e) {
      if (e?.code !== 'EEXIST') throw e;
    }
    const holder = readHolder(path);
    if (holder === null) continue; // released between the two calls
    if (!isStale(holder, opts)) return { acquired: false, holder };
    rmSync(path, { force: true });
  }
  return { acquired: false, holder: readHolder(path) ?? undefined };
}

function describeHolder(h) {
  if (!h) return 'another run';
  return `pid ${h.pid}${h.host ? ` on ${h.host}` : ''}, started ${h.startedAt}, in ${h.cwd}`;
}

/**
 * Waits until the lock at `path` is free, takes it and returns its release function (also called on exit).
 * Release removes the file only while it still holds this run's pid.
 */
export async function acquireLock(path, opts = {}) {
  const {
    pid = process.pid,
    cwd = process.cwd(),
    combos,
    log = console.log,
    isAlive = processAlive,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
    pollMs = 30_000,
    maxAgeHours = Number(process.env.HARNESS_LOCK_MAX_HOURS) || DEFAULT_MAX_AGE_HOURS,
  } = opts;
  const content = { pid, host: hostname(), cwd, startedAt: '', ...(combos === undefined ? {} : { combos }) };
  let waitingSince;
  let lastMessage = 0;
  for (;;) {
    const now = Date.now();
    content.startedAt = new Date(now).toISOString();
    const result = tryAcquire(path, content, { now, uptimeSeconds: uptime(), isAlive, maxAgeHours });
    if (result.acquired) break;
    if (waitingSince === undefined || now - lastMessage >= 10 * 60_000) {
      waitingSince ??= now;
      lastMessage = now;
      const waited = Math.round((now - waitingSince) / 60_000);
      log(
        `waiting for the harness lock ${path} (held by ${describeHolder(result.holder)})` +
          (waited ? `, ${waited} min so far` : '') +
          '; HARNESS_LOCK=off skips the lock',
      );
    }
    await sleep(pollMs);
  }
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    if (readHolder(path)?.pid === pid) rmSync(path, { force: true });
  };
  process.once('exit', release);
  return release;
}
