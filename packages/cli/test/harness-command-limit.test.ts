import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  commandTimeoutMinutes, gradleDaemons, gradleEnvironment, listProcesses, MARK_VARIABLE, markedEnvironment, processTree, startedSince, stopCommand, waitForCommand,
} from '../../../harness/command-limit.mjs';
import type { ProcessInfo } from '../../../harness/command-limit.mjs';

let tmp: string;
beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'fb-limit-'));
});
afterAll(() => rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

const started: ChildProcess[] = [];
afterEach(() => {
  for (const child of started.splice(0)) child.kill('SIGKILL');
});

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
async function until(condition: () => boolean, ms = 15_000): Promise<void> {
  const end = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > end) throw new Error('condition not met in time');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}
const firstNumber = (child: ChildProcess): Promise<number> =>
  new Promise((resolve) => child.stdout!.once('data', (data) => resolve(Number(/\d+/.exec(String(data))![0]))));
const IDLE = 'setInterval(()=>{},1000)';

const info = (pid: number, ppid: number, created: number, command = 'x'): ProcessInfo => ({ pid, ppid, created, name: 'x', executable: 'x', command });

describe('the time limit per harness command (W5)', () => {
  it('is half of the combo limit unless HARNESS_COMMAND_TIMEOUT_MINUTES sets it; 0 or off turns it off, nonsense fails', () => {
    expect(commandTimeoutMinutes(20, {})).toBe(10);
    expect(commandTimeoutMinutes(0, {})).toBe(0);
    expect(commandTimeoutMinutes(20, { HARNESS_COMMAND_TIMEOUT_MINUTES: '7' })).toBe(7);
    expect(commandTimeoutMinutes(20, { HARNESS_COMMAND_TIMEOUT_MINUTES: 'off' })).toBe(0);
    for (const value of ['soon', '-1']) {
      expect(() => commandTimeoutMinutes(20, { HARNESS_COMMAND_TIMEOUT_MINUTES: value })).toThrow(/HARNESS_COMMAND_TIMEOUT_MINUTES must be/);
    }
  });

  it('returns the exit code of a command that ends in time and stops nothing', async () => {
    const child = new EventEmitter();
    const stopped: string[] = [];
    const outcome = waitForCommand(child, { ms: 60_000, label: 'mvnw', stop: (reason) => stopped.push(reason) });
    child.emit('close', 3);
    expect(await outcome).toEqual({ code: 3 });
    expect(stopped).toEqual([]);
  });

  it('does not stop a command at once when the limit is longer than a timer can be', async () => {
    const child = new EventEmitter();
    const stopped: string[] = [];
    const outcome = waitForCommand(child, { ms: 2 ** 32, label: 'mvnw', stop: (reason) => stopped.push(reason) });
    setTimeout(() => child.emit('close', 0), 100);
    expect(await outcome).toEqual({ code: 0 });
    expect(stopped).toEqual([]);
  });

  it('stops a command that runs too long, and does not wait for ever when it survives', async () => {
    for (const survives of [false, true]) {
      const child = new EventEmitter();
      const messages: string[] = [];
      const outcome = await waitForCommand(child, {
        ms: 30,
        label: 'gradlew check',
        // Exit code 0 after the kill is no success either.
        stop: () => void (survives || setTimeout(() => child.emit('close', 0), 5)),
        onTimeout: (message) => messages.push(message),
        unwindMs: 30,
      });
      expect(outcome.code).toBe(1);
      expect(outcome.error?.message).toMatch(/^timeout: gradlew check did not finish in .* min \(HARNESS_COMMAND_TIMEOUT_MINUTES\)/);
      expect(messages).toEqual([outcome.error?.message]);
    }
  });
});

describe('the processes of a harness command (W5)', () => {
  it('are its descendants; an older process whose dead parent had the same id is a stranger', () => {
    const processes = [info(1, 0, 0), info(10, 1, 100_000), info(11, 10, 101_000), info(12, 11, 102_000), info(20, 10, 5_000), info(21, 20, 103_000), info(30, 1, 100_500)];
    expect(processTree([10], processes).map((p) => p.pid)).toEqual([10, 11, 12]);
    expect(processTree([99], processes)).toEqual([]);
  });

  it('survive a cycle of parent ids', () => {
    expect(processTree([1], [info(1, 2, 0), info(2, 1, 0), info(0, 0, 0)]).map((p) => p.pid)).toEqual([1, 2]);
  });

  it('include the live Gradle daemons of the harness registry, but no other process with the id of a dead one', () => {
    const registry = join(tmp, 'registry');
    mkdirSync(join(registry, '9.9.4'), { recursive: true });
    for (const pid of [40, 41, 42, 43]) writeFileSync(join(registry, '9.9.4', `daemon-${pid}.out.log`), '');
    const now = Date.now();
    const daemon = 'java org.gradle.launcher.daemon.bootstrap.GradleDaemon 9.9.4';
    const processes = [info(40, 1, now - 1000, daemon), info(41, 1, now - 1000, 'notepad'), info(42, 1, now + 60_000, daemon), info(50, 1, now - 1000, daemon)];
    expect(gradleDaemons(registry, processes)).toEqual([40]);
    expect(gradleDaemons(join(tmp, 'none'), processes)).toEqual([]);
    expect(gradleDaemons(undefined, processes)).toEqual([]);
  });

  it('gives Gradle a registry of its own and keeps the GRADLE_OPTS of the user', () => {
    expect(gradleEnvironment({}, 'C:\\h\\.gradle-daemons')['GRADLE_OPTS']).toBe('"-Dorg.gradle.daemon.registry.base=C:/h/.gradle-daemons"');
    expect(gradleEnvironment({ GRADLE_OPTS: '-Xmx1g' }, '/h')['GRADLE_OPTS']).toBe('-Xmx1g "-Dorg.gradle.daemon.registry.base=/h"');
  });

  it('are listed with parent, start time and command line', () => {
    const self = listProcesses().find((p) => p.pid === process.pid)!;
    expect(self.ppid).toBe(process.ppid);
    expect(Math.abs(Date.now() - process.uptime() * 1000 - self.created)).toBeLessThan(5_000);
    expect(self.command).not.toBe('');
  });

  it('are all killed, and a process beside them is not', async () => {
    const tree = `const c=require('node:child_process').spawn(process.execPath,['-e','${IDLE}'],{stdio:'ignore'});console.log(c.pid);${IDLE}`;
    const parent = spawn(process.execPath, ['-e', tree], { stdio: ['ignore', 'pipe', 'ignore'] });
    const stranger = spawn(process.execPath, ['-e', IDLE], { stdio: 'ignore' });
    started.push(parent, stranger);
    const grandchild = await firstNumber(parent);
    const dumpPath = join(tmp, 'tree.log');
    const found = stopCommand(parent.pid!, { reason: 'test', dumpPath, mark: 'no-such-mark' }).map((p) => p.pid);
    expect(found).toEqual(expect.arrayContaining([parent.pid, grandchild]));
    expect(found).not.toContain(stranger.pid);
    await until(() => !alive(parent.pid!) && !alive(grandchild));
    expect(alive(stranger.pid!)).toBe(true);
    expect(readFileSync(dumpPath, 'utf8')).toContain(`${grandchild} (parent ${parent.pid})`);
  }, 60_000);

  it('include what they started while they were being stopped, but no children of a stranger with a reused id', () => {
    const known = [info(10, 1, 100_000), info(11, 10, 101_000)];
    const processes = [
      info(1, 0, 0), info(20, 10, 103_000), info(21, 20, 104_000), info(22, 10, 5_000),
      // Another process has the id 11 now.
      info(11, 1, 105_000), info(30, 11, 106_000),
    ];
    expect(startedSince(known, processes).map((p) => p.pid)).toEqual([20, 21]);
    // A dead process starts nothing: another one had its id meanwhile, and has ended too.
    expect(startedSince([{ ...known[0]!, killed: 104_000 }], [info(20, 10, 103_000), info(40, 10, 160_000)]).map((p) => p.pid)).toEqual([20]);
  });

  it('are killed too when they start during the stop', async () => {
    const spawning = `const {spawn}=require('node:child_process');setInterval(()=>spawn(process.execPath,['-e','${IDLE}','--','${tmp.replaceAll('\\', '/')}'],{stdio:'ignore',detached:true}).unref(),200);console.log(1)`;
    const parent = spawn(process.execPath, ['-e', spawning], { stdio: ['ignore', 'pipe', 'ignore'] });
    started.push(parent);
    await firstNumber(parent);
    stopCommand(parent.pid!, { reason: 'test', mark: 'no-such-mark' });
    const own = (p: ProcessInfo) => p.command.includes(tmp.replaceAll('\\', '/'));
    const left = listProcesses().filter(own);
    for (const p of left) process.kill(p.pid, 'SIGKILL');
    // On Linux an orphan loses the id of its parent; there the mark finds it (the next test).
    if (process.platform === 'win32') expect(left).toEqual([]);
  }, 90_000);

  it('are killed when each list shows only the next one, and when the list lacks the command itself', async () => {
    const idle = [1, 2, 3].map(() => spawn(process.execPath, ['-e', IDLE], { stdio: 'ignore' }));
    started.push(...idle);
    const [root, child, grandchild] = idle.map((p) => p.pid!) as [number, number, number];
    // The parents are made up; all three processes belong to this test.
    const now = Date.now();
    const lists = [[], [info(child, root, now)], [info(grandchild, child, now)]];
    lists[0] = [info(root, 1, now)];
    stopCommand(root, { reason: 'test', mark: 'no-such-mark', list: () => lists.shift() ?? [] });
    await until(() => idle.every((p) => !alive(p.pid!)));

    const parent = spawn(process.execPath, ['-e', IDLE], { stdio: 'ignore' });
    started.push(parent);
    stopCommand(parent.pid!, { reason: 'test', mark: 'no-such-mark', list: () => [info(process.pid, 1, 0)] });
    await until(() => !alive(parent.pid!));
  }, 60_000);

  it('are killed as a tree by the system when the process list is not available', async () => {
    const tree = `const c=require('node:child_process').spawn(process.execPath,['-e','${IDLE}'],{stdio:'ignore'});console.log(c.pid);${IDLE}`;
    const parent = spawn(process.execPath, ['-e', tree], { stdio: ['ignore', 'pipe', 'ignore'] });
    started.push(parent);
    const child = await firstNumber(parent);
    const dumpPath = join(tmp, 'no-list.log');
    stopCommand(parent.pid!, { reason: 'test', dumpPath, mark: 'no-such-mark', list: () => [] });
    await until(() => !alive(parent.pid!) && !alive(child));
    expect(readFileSync(dumpPath, 'utf8')).toContain('the process list is not available');
  }, 60_000);

  it.runIf(process.platform === 'linux')('include orphans on Linux, found by the mark in their environment', async () => {
    const orphaning = `const c=require('node:child_process').spawn(process.execPath,['-e','${IDLE}'],{stdio:'ignore',detached:true});c.unref();console.log(c.pid)`;
    const env = markedEnvironment(process.env, 'test-mark');
    expect(env[MARK_VARIABLE]).toBe('test-mark');
    const orphan = Number(spawnSync(process.execPath, ['-e', orphaning], { env, encoding: 'utf8' }).stdout);
    expect(alive(orphan)).toBe(true);
    stopCommand(2 ** 22 + 1, { reason: 'test', mark: 'test-mark' });
    await until(() => !alive(orphan));
  });

  // A real JVM; only a workstation without a JDK may skip it.
  const javaHome = process.env['JAVA_HOME'];
  const exe = process.platform === 'win32' ? '.exe' : '';
  const java = [javaHome ? join(javaHome, 'bin') : '', ...(process.env['PATH'] ?? '').split(delimiter)].filter(Boolean).map((dir) => join(dir, `java${exe}`)).find((path) => existsSync(path));
  it.skipIf(java === undefined && !process.env['CI'])('leave the thread dump of a hung JVM behind', async () => {
    const source = join(tmp, 'Hang.java');
    writeFileSync(source, 'public class Hang { public static void main(String[] a) throws Exception { System.out.println(ProcessHandle.current().pid()); waitForNothing(); }\n static void waitForNothing() throws Exception { Thread.sleep(600000); } }\n');
    // Started by another process, as a wrapper script starts Maven.
    const wrapper = `const c=require('node:child_process').spawn(${JSON.stringify(java)},[${JSON.stringify(source)}],{stdio:['ignore','inherit','ignore']});${IDLE}`;
    const parent = spawn(process.execPath, ['-e', wrapper], { stdio: ['ignore', 'pipe', 'ignore'] });
    started.push(parent);
    const jvm = await firstNumber(parent);
    const dumpPath = join(tmp, 'jvm.log');
    stopCommand(parent.pid!, { reason: 'the command hung', dumpPath, mark: 'no-such-mark' });
    const text = readFileSync(dumpPath, 'utf8');
    expect(text).toContain('=== the command hung');
    expect(text).toContain(`--- thread dump of process ${jvm}`);
    expect(text).toContain('Hang.waitForNothing');
    await until(() => !alive(jvm));
  }, 90_000);
});
