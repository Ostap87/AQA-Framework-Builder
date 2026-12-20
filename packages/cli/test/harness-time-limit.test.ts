import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import {
  comboTimeoutMinutes, createComboGuard, DEFAULT_COMBO_TIMEOUT_MINUTES, killTree, withTimeLimit,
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

  it('kills a real process tree (parent and grandchild)', async () => {
    const script =
      "const c=require('node:child_process').spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});" +
      "console.log(c.pid);setInterval(()=>{},1000);";
    const parent = spawn(process.execPath, ['-e', script], { stdio: ['ignore', 'pipe', 'ignore'] });
    const grandchild = await new Promise<number>((resolve) => parent.stdout!.once('data', (d) => resolve(Number(String(d).trim()))));
    expect(processAlive(grandchild)).toBe(true);
    killTree(parent.pid!);
    await waitFor(() => !processAlive(parent.pid!) && !processAlive(grandchild));
  }, 30_000);
});
