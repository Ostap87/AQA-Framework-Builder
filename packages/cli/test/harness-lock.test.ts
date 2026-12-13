import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { acquireLock, isStale, lockPath, tryAcquire } from '../../../harness/lock.mjs';

const NOW = Date.parse('2026-12-13T12:00:00Z');
const HOUR = 3_600_000;
const alive = () => true;
const dead = () => false;

function tempLock() {
  return join(mkdtempSync(join(tmpdir(), 'fb-lock-')), 'harness.lock');
}

function holder(overrides = {}) {
  return { pid: 4242, cwd: 'C:\\other-clone', startedAt: new Date(NOW - HOUR).toISOString(), ...overrides };
}

describe('harness lock path', () => {
  it('defaults to one file in the temp directory, shared by every clone on the machine', () => {
    expect(lockPath({})).toBe(join(tmpdir(), 'aqa-framework-builder-harness.lock'));
  });

  it('HARNESS_LOCK moves it, and off / 0 disable it', () => {
    expect(lockPath({ HARNESS_LOCK: 'D:\\locks\\h.lock' })).toMatch(/h\.lock$/);
    expect(lockPath({ HARNESS_LOCK: 'off' })).toBeUndefined();
    expect(lockPath({ HARNESS_LOCK: '0' })).toBeUndefined();
  });
});

describe('isStale', () => {
  const env = { now: NOW, uptimeSeconds: 10 * 3600, isAlive: alive, maxAgeHours: 12 };

  it('a live holder that started after boot within the maximum age is not stale', () => {
    expect(isStale(holder(), env)).toBe(false);
  });

  it('a holder whose process is gone is stale', () => {
    expect(isStale(holder(), { ...env, isAlive: dead })).toBe(true);
  });

  it('a lock taken before the last boot is stale even if its pid was reused', () => {
    expect(isStale(holder({ startedAt: new Date(NOW - 11 * HOUR).toISOString() }), env)).toBe(true);
  });

  it('a lock older than the maximum age is stale', () => {
    expect(isStale(holder({ startedAt: new Date(NOW - 13 * HOUR).toISOString() }), { ...env, uptimeSeconds: 48 * 3600 })).toBe(true);
  });

  it('an unreadable lock is stale', () => {
    expect(isStale(undefined, env)).toBe(true);
    expect(isStale({ pid: 'x' }, env)).toBe(true);
  });
});

describe('tryAcquire', () => {
  const env = { now: NOW, uptimeSeconds: 10 * 3600, maxAgeHours: 12 };

  it('creates the lock when none exists', () => {
    const path = tempLock();
    const result = tryAcquire(path, holder({ pid: 1 }), { ...env, isAlive: alive });
    expect(result.acquired).toBe(true);
    expect(JSON.parse(readFileSync(path, 'utf8')).pid).toBe(1);
  });

  it('reports the live holder and leaves its lock alone', () => {
    const path = tempLock();
    writeFileSync(path, JSON.stringify(holder()));
    const result = tryAcquire(path, holder({ pid: 1 }), { ...env, isAlive: alive });
    expect(result).toEqual({ acquired: false, holder: holder() });
    expect(JSON.parse(readFileSync(path, 'utf8')).pid).toBe(4242);
  });

  it('takes over a stale lock', () => {
    const path = tempLock();
    writeFileSync(path, JSON.stringify(holder()));
    const result = tryAcquire(path, holder({ pid: 1 }), { ...env, isAlive: dead });
    expect(result.acquired).toBe(true);
    expect(JSON.parse(readFileSync(path, 'utf8')).pid).toBe(1);
  });
});

describe('acquireLock', () => {
  it('waits until the holder finishes, then takes the lock; release removes only its own lock', async () => {
    const path = tempLock();
    writeFileSync(path, JSON.stringify(holder({ startedAt: new Date().toISOString() })));
    const messages: string[] = [];
    let polls = 0;
    const release = await acquireLock(path, {
      pid: 1,
      cwd: 'C:\\this-clone',
      log: (m: string) => messages.push(m),
      isAlive: () => polls < 2,
      sleep: async () => {
        polls++;
      },
      pollMs: 1,
    });
    expect(polls).toBe(2);
    expect(messages[0]).toMatch(/waiting for the harness lock .* pid 4242\b.*C:\\other-clone/);
    expect(JSON.parse(readFileSync(path, 'utf8'))).toMatchObject({ pid: 1, cwd: 'C:\\this-clone' });
    release();
    expect(existsSync(path)).toBe(false);
  });

  it('release does not remove a lock another run took over', async () => {
    const path = tempLock();
    const release = await acquireLock(path, { pid: 1, cwd: 'a', log: () => {}, isAlive: alive, sleep: async () => {}, pollMs: 1 });
    writeFileSync(path, JSON.stringify(holder({ pid: 2 })));
    release();
    expect(JSON.parse(readFileSync(path, 'utf8')).pid).toBe(2);
  });
});
