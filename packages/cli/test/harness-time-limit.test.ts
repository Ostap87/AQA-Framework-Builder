import { spawn, spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  comboTimeoutMinutes, createComboGuard, currentGuard, DEFAULT_COMBO_TIMEOUT_MINUTES, killTree, probeSync, PROBE_TIMEOUT_MS,
  withTimeLimit,
} from '../../../harness/time-limit.mjs';
import { processAlive } from '../../../harness/lock.mjs';

function fakeChild(pid: number) {
  return Object.assign(new EventEmitter(), { pid }) as unknown as import('node:child_process').ChildProcess;
}

async function waitFor(condition: () => boolean, ms = 10_000) {
  const end = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > end) throw new Error('condition not met in time');
    await new Promise((r) => setTimeout(r, 50));
  }
}

describe('harness time limit per combo (plan 9i, R-P642)', () => {
  it('defaults to 30 min; HARNESS_COMBO_TIMEOUT_MINUTES sets it, 0 or off turns it off, nonsense fails', () => {
    expect(comboTimeoutMinutes({})).toBe(DEFAULT_COMBO_TIMEOUT_MINUTES);
    expect(DEFAULT_COMBO_TIMEOUT_MINUTES).toBe(30);
    expect(comboTimeoutMinutes({ HARNESS_COMBO_TIMEOUT_MINUTES: '45' })).toBe(45);
    expect(comboTimeoutMinutes({ HARNESS_COMBO_TIMEOUT_MINUTES: '0' })).toBe(0);
    expect(comboTimeoutMinutes({ HARNESS_COMBO_TIMEOUT_MINUTES: 'off' })).toBe(0);
    expect(() => comboTimeoutMinutes({ HARNESS_COMBO_TIMEOUT_MINUTES: 'soon' })).toThrow(/HARNESS_COMBO_TIMEOUT_MINUTES/);
    expect(() => comboTimeoutMinutes({ HARNESS_COMBO_TIMEOUT_MINUTES: '-5' })).toThrow(/HARNESS_COMBO_TIMEOUT_MINUTES/);
  });

  it('returns the outcome of a combo that finishes in time and kills nothing', async () => {
    const guard = createComboGuard();
    const killed: number[] = [];
    const result = await withTimeLimit(async () => 'PASS', { ms: 1000, guard, kill: (pid) => killed.push(pid) });
    expect(result).toEqual({ timedOut: false, outcome: 'PASS' });
    expect(guard.expired).toBe(false);
    expect(killed).toEqual([]);
  });

  it('does not end at once when the limit is longer than a timer can be (W5)', async () => {
    const slow = () => new Promise((resolve) => setTimeout(() => resolve('PASS'), 100));
    expect(await withTimeLimit(slow, { ms: 2 ** 32, guard: createComboGuard(), kill: () => {} })).toEqual({ timedOut: false, outcome: 'PASS' });
  });

  it('on time-out kills the running commands, refuses new ones and waits for the combo to unwind', async () => {
    const guard = createComboGuard();
    const running = fakeChild(4242);
    const finished = fakeChild(4343);
    guard.track(running);
    guard.track(finished);
    finished.emit('close', 0);
    const killed: number[] = [];
    let unwound = false;
    const combo = async () => {
      // A hung command: it ends only once the guard has killed it.
      await new Promise<void>((resolve) => running.once('close', () => resolve()));
      unwound = guard.expired;
      return 'never used';
    };
    const kill = (pid: number) => {
      killed.push(pid);
      if (pid === 4242) running.emit('close', null);
    };
    const result = await withTimeLimit(combo, { ms: 20, guard, kill, graceMs: 1000 });
    expect(result).toEqual({ timedOut: true });
    expect(killed).toEqual([4242]);
    expect(guard.expired).toBe(true);
    expect(unwound).toBe(true);
  });

  it('runs deferred cleanup after a time-out, even if the combo never unwinds (R-P660)', async () => {
    const guard = createComboGuard();
    const steps: string[] = [];
    const combo = async () => {
      currentGuard()!.defer(() => steps.push('image rm'));
      currentGuard()!.defer(() => {
        steps.push('container rm');
        throw new Error('docker is gone');
      });
      await new Promise(() => {});
    };
    const result = await withTimeLimit(combo, { ms: 20, guard, kill: () => {}, graceMs: 20 });
    expect(result).toEqual({ timedOut: true });
    // The last registered first; a failing step does not stop the others.
    expect(steps).toEqual(['container rm', 'image rm']);
  });

  it('runs a deferred cleanup once: now when the combo asks, otherwise when the combo ends (R-P660)', async () => {
    const guard = createComboGuard();
    const steps: string[] = [];
    const result = await withTimeLimit(
      async () => {
        const removeContainer = guard.defer(() => steps.push('container'));
        guard.defer(() => steps.push('left over'));
        await removeContainer();
        await removeContainer();
        steps.push('combo done');
        return 'PASS';
      },
      { ms: 1000, guard },
    );
    expect(result).toEqual({ timedOut: false, outcome: 'PASS' });
    expect(steps).toEqual(['container', 'combo done', 'left over']);
    await expect(withTimeLimit(async () => {
      guard.defer(() => steps.push('after throw'));
      throw new Error('boom');
    }, { ms: 0, guard })).rejects.toThrow('boom');
    expect(steps.at(-1)).toBe('after throw');
  });

  it('waits for a cleanup the combo started itself and that outlasts the grace period (R-P666)', async () => {
    const guard = createComboGuard();
    let finishRemove!: () => void;
    let removed = false;
    let settled = false;
    const combo = async () => {
      const remove = guard.defer(async () => {
        // A slow docker rm -f, still running when the time limit and the grace period are over.
        await new Promise<void>((resolve) => {
          finishRemove = resolve;
        });
        removed = true;
      });
      await remove();
    };
    const limited = withTimeLimit(combo, { ms: 20, guard, kill: () => {}, graceMs: 20 }).then((r) => {
      settled = true;
      return r;
    });
    await new Promise((r) => setTimeout(r, 200));
    expect(settled).toBe(false);
    finishRemove();
    expect(await limited).toEqual({ timedOut: true });
    expect(removed).toBe(true);
  });

  it('gives every combo its own guard, so a late command of a timed-out combo meets its own expired guard (R-P661)', async () => {
    expect(currentGuard()).toBeUndefined();
    const first = createComboGuard();
    const second = createComboGuard();
    let wakeFirst!: () => void;
    let seenLate: ReturnType<typeof currentGuard>;
    let lateDone!: () => void;
    const late = new Promise<void>((resolve) => {
      lateDone = resolve;
    });
    const timedOut = await withTimeLimit(
      async () => {
        expect(currentGuard()).toBe(first);
        // Hangs past the time limit and the grace period, then starts its next command.
        await new Promise<void>((resolve) => {
          wakeFirst = resolve;
        });
        seenLate = currentGuard();
        lateDone();
      },
      { ms: 20, guard: first, kill: () => {}, graceMs: 20 },
    );
    expect(timedOut).toEqual({ timedOut: true });
    const next = await withTimeLimit(
      async () => {
        wakeFirst();
        await late;
        return currentGuard();
      },
      { ms: 1000, guard: second },
    );
    expect(next).toEqual({ timedOut: false, outcome: second });
    expect(seenLate).toBe(first);
    expect(first.expired).toBe(true);
    expect(second.expired).toBe(false);
  });

  it('gives a synchronous probe a time limit of its own: killed, then it throws, so the combo FAILs (R-P667)', () => {
    expect(PROBE_TIMEOUT_MS).toBe(5 * 60_000);
    expect(probeSync(process.execPath, ['-p', '6*7'], { encoding: 'utf8' }).stdout.trim()).toBe('42');
    const started = Date.now();
    expect(() => probeSync(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { encoding: 'utf8' }, { timeoutMs: 500 }))
      .toThrow(/-e setInterval.* did not finish in 0.5 s and was killed/);
    expect(Date.now() - started).toBeLessThan(10_000);
  });

  it('masks secrets in what it says about a hung probe, and tells the combo when its time ends (W5)', async () => {
    const guard = createComboGuard();
    const secret = ['s3cr', 'et-Value9'].join('');
    const spawn = (() => ({ error: { code: 'ETIMEDOUT' }, stdout: `password=${secret}`, stderr: '' })) as unknown as typeof spawnSync;
    let error: unknown;
    await withTimeLimit(
      async () => {
        expect(guard.deadline).toBeGreaterThan(Date.now() + 50_000);
        try {
          probeSync('tool', ['--token', secret], { encoding: 'utf8' }, { spawn, killLeftovers: () => {} });
        } catch (thrown) {
          error = thrown;
        }
      },
      { ms: 60_000, guard },
    );
    expect(String(error)).toContain('tool --token *** did not finish');
    expect(guard.notes.join()).toContain('password=***');
    expect(guard.notes.join()).not.toContain(secret);
    expect(guard.probeHung).toBe(true);
  });

  it('starts no probe for a combo that ran out of time (R-P667)', async () => {
    const guard = createComboGuard();
    const started: string[] = [];
    const spawn = ((command: string) => {
      started.push(command);
      return { status: 0, stdout: '', stderr: '' };
    }) as unknown as typeof spawnSync;
    let late: unknown;
    const result = await withTimeLimit(
      async () => {
        probeSync('uv', ['--version'], { encoding: 'utf8' }, { spawn });
        await new Promise((r) => setTimeout(r, 100));
        try {
          probeSync('pytest', ['--collect-only'], { encoding: 'utf8' }, { spawn });
        } catch (error) {
          late = error;
        }
      },
      { ms: 20, guard, kill: () => {}, graceMs: 1000 },
    );
    expect(result).toEqual({ timedOut: true });
    expect(started).toEqual(['uv']);
    expect(String(late)).toContain('pytest not started: the combo ran out of time');
    expect(guard.notes).toEqual(['probe not started, the combo ran out of time: pytest --collect-only\n']);
  });

  it('kills the child processes of a timed-out probe and records the probe and its output for the combo log (R-P672)', async () => {
    // A shell starts a node grandchild that inherits the probe's pipes, like python under `uv run`; spawnSync alone kills
    // only the shell. (A node probe would not do: Node puts its own children in a job object that dies with it.)
    const node = `"${process.execPath}" -e "console.log('grandchild '+process.pid);setInterval(()=>{},1000)"`;
    const [shell, args, options] =
      process.platform === 'win32'
        ? ['cmd.exe', ['/d', '/s', '/c', `"${node}"`], { windowsVerbatimArguments: true }] as const
        : ['sh', ['-c', `${node}; true`], {}] as const;
    const guard = createComboGuard();
    let error: unknown;
    await withTimeLimit(
      async () => {
        try {
          probeSync(shell, args, { ...options, encoding: 'utf8' }, { timeoutMs: 4000 });
        } catch (thrown) {
          error = thrown;
        }
      },
      { ms: 0, guard },
    );
    expect(String(error)).toMatch(/did not finish in 4 s and was killed/);
    const [note] = guard.notes;
    expect(note).toMatch(/^probe timed out: .+ did not finish in 4 s and was killed\nstdout \(last 1 lines\):\ngrandchild \d+\n$/);
    // W5: such a combo hung, so it gets no retry.
    expect(guard.probeHung).toBe(true);
    const grandchild = Number(/grandchild (\d+)/.exec(note!)![1]);
    await waitFor(() => !processAlive(grandchild));
  });

  it('makes run-harness stop with a one-line error and exit code 2 on an invalid HARNESS_COMBO_TIMEOUT_MINUTES (R-P662)', () => {
    const harness = join(import.meta.dirname, '..', '..', '..', 'harness', 'run-harness.mjs');
    const result = spawnSync(process.execPath, [harness, 'defaults-multi'], {
      env: { ...process.env, HARNESS_COMBO_TIMEOUT_MINUTES: 'soon', HARNESS_SHARD: '', HARNESS_LOCK: 'off' },
      encoding: 'utf8',
    });
    expect(result.status).toBe(2);
    expect(result.stderr.trim()).toBe(
      'run-harness: HARNESS_COMBO_TIMEOUT_MINUTES must be a number of minutes (0 or off: no limit), got "soon"',
    );
    expect(result.stdout).toBe('');
  });

  it('kills a real process tree (parent and grandchild)', async () => {
    const script =
      "const c=require('node:child_process').spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});" +
      "console.log(c.pid);setInterval(()=>{},1000);";
    const parent = spawn(process.execPath, ['-e', script], { stdio: ['ignore', 'pipe', 'ignore'] });
    const grandchild = await new Promise<number>((resolve) => parent.stdout!.once('data', (d) => resolve(Number(String(d).trim()))));
    expect(processAlive(grandchild)).toBe(true);
    killTree(parent.pid!);
    await waitFor(() => !processAlive(parent.pid!) && !processAlive(grandchild));
  });
});
