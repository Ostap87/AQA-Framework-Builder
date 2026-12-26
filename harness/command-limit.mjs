// W5: a time limit per harness command (a Maven, Gradle, npm, uv or dotnet call), next to the limit per combo
// (time-limit.mjs). A hung command used to cost the whole combo limit and left nothing to look at. Now a command that runs
// longer than HARNESS_COMMAND_TIMEOUT_MINUTES (default: half of the combo limit; 0 or off: none) is stopped: the harness
// lists its processes, takes a thread dump of every JVM among them, adds the stacks its Python and Node.js processes wrote
// (hang-evidence.mjs), kills them all, and the combo FAILs. Everything written has its secrets masked.
//
// Only processes the harness started are touched:
// - the command and its descendants by parent id. A child must be younger than its parent: Windows keeps the id of a
//   dead parent, and a reused id would otherwise make a stranger a "child" (`taskkill /T` does not check this);
// - Gradle daemons, which outlive the command that started them. The harness gives Gradle a daemon registry of its own
//   (`gradleEnvironment`), so every daemon found there is one of its own;
// - on Linux also orphans, whose parent is gone: every command runs with HARNESS_PROCESS_MARK in its environment.
//   On Windows an orphan cannot be told from a stranger, so it is listed and left running.
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, readdirSync, readFileSync, readlinkSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { collectStacks, otherProcesses, redact, shortCommand } from './hang-evidence.mjs';
import { killTree } from './time-limit.mjs';

const LIST_TIMEOUT_MS = 30_000;
const DUMP_TIMEOUT_MS = 15_000;
const MAX_DUMPS = 8;
const MAX_OTHERS = 60;
const MAX_KILL_ROUNDS = 5;
const UNWIND_MS = 30_000;
/** A longer timer would fire at once. */
const MAX_TIMER_MS = 2 ** 31 - 1;
/** The clocks of a process list have a resolution of up to a second. */
const CLOCK_TOLERANCE_MS = 2_000;
export const MARK_VARIABLE = 'HARNESS_PROCESS_MARK';
const RUN_MARK = randomUUID();

/** Minutes per command from HARNESS_COMMAND_TIMEOUT_MINUTES; by default half of the combo limit. 0 means no limit. */
export function commandTimeoutMinutes(comboMinutes, env = process.env) {
  const value = env.HARNESS_COMMAND_TIMEOUT_MINUTES?.trim();
  if (!value) return comboMinutes / 2;
  if (value === 'off') return 0;
  const minutes = Number(value);
  if (!Number.isFinite(minutes) || minutes < 0) {
    throw new Error(`HARNESS_COMMAND_TIMEOUT_MINUTES must be a number of minutes (0 or off: no limit), got "${value}"`);
  }
  return minutes;
}

/** `env` with the mark of this harness run, by which its orphans are found on Linux. */
export function markedEnvironment(env = process.env, mark = RUN_MARK) {
  return { ...env, [MARK_VARIABLE]: mark };
}

/** `env` for a Gradle command: its daemons register in `registry`, not in the user's ~/.gradle/daemon. */
export function gradleEnvironment(env, registry) {
  // Forward slashes: gradlew passes GRADLE_OPTS through a shell, which would drop backslashes.
  const option = `"-Dorg.gradle.daemon.registry.base=${registry.replaceAll('\\', '/')}"`;
  return { ...env, GRADLE_OPTS: env.GRADLE_OPTS ? `${env.GRADLE_OPTS} ${option}` : option };
}

/** Every process: `{ pid, ppid, created (ms), name, executable, command }`; empty when the list cannot be read. */
export function listProcesses(platform = process.platform) {
  if (platform === 'win32') {
    const script =
      "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-CimInstance Win32_Process | Where-Object { $_.CreationDate } | ForEach-Object { '{0}|{1}|{2}|{3}|{4}|{5}' -f " +
      "$_.ProcessId, $_.ParentProcessId, ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds(), $_.Name, $_.ExecutablePath, ($_.CommandLine -replace '\\s+', ' ') }";
    const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      encoding: 'utf8', timeout: LIST_TIMEOUT_MS, windowsHide: true, maxBuffer: 64 * 1024 * 1024,
    });
    // A list that was cut off may lack any process.
    if (result.error) return [];
    return (result.stdout ?? '').split(/\r?\n/).flatMap((line) => {
      const match = /^(\d+)\|(\d+)\|(\d+)\|([^|]*)\|([^|]*)\|(.*)$/.exec(line);
      if (!match) return [];
      const [, pid, ppid, created, name, executable, command] = match;
      return [{ pid: Number(pid), ppid: Number(ppid), created: Number(created), name, executable, command }];
    });
  }
  const now = Date.now();
  const result = spawnSync('ps', ['-A', '-ww', '-o', 'pid=,ppid=,etime=,args='], { encoding: 'utf8', timeout: LIST_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 });
  if (result.error) return [];
  return (result.stdout ?? '').split('\n').flatMap((line) => {
    const match = /^\s*(\d+)\s+(\d+)\s+(?:(?:(\d+)-)?(\d+):)?(\d+):(\d+)\s+(.*)$/.exec(line);
    if (!match) return [];
    const [, pid, ppid, days, hours, minutes, seconds, command] = match;
    const age = ((Number(days ?? 0) * 24 + Number(hours ?? 0)) * 60 + Number(minutes)) * 60 + Number(seconds);
    const executable = command.split(' ')[0];
    return [{ pid: Number(pid), ppid: Number(ppid), created: now - age * 1000, name: executable.split('/').pop(), executable, command }];
  });
}

/** The processes `roots` and their descendants among `processes`, parents first; a child is never older than its parent. */
export function processTree(roots, processes) {
  const byPid = new Map(processes.map((p) => [p.pid, p]));
  const found = new Map();
  const pending = roots.flatMap((pid) => byPid.get(pid) ?? []);
  while (pending.length > 0) {
    const parent = pending.shift();
    if (found.has(parent.pid)) continue;
    found.set(parent.pid, parent);
    pending.push(...processes.filter((p) => p.ppid === parent.pid && p.pid !== parent.pid && p.created >= parent.created - CLOCK_TOLERANCE_MS));
  }
  return [...found.values()];
}

/**
 * The processes that `known` ones, killed meanwhile, started after they were listed, with their descendants. They still
 * name the dead parent. A process that now has the id of a known one but started later is a stranger, and so are its children,
 * also when it has ended itself: nothing that started after `killed` (ms, when the known one was dead) is a child of it.
 */
export function startedSince(known, processes) {
  const byPid = new Map(processes.map((p) => [p.pid, p]));
  const roots = processes.filter((p) =>
    known.some((parent) => {
      if (p.ppid !== parent.pid || p.pid === parent.pid || p.created < parent.created - CLOCK_TOLERANCE_MS) return false;
      if (p.created > (parent.killed ?? Infinity) + CLOCK_TOLERANCE_MS) return false;
      const holder = byPid.get(parent.pid);
      return holder === undefined || holder.created <= parent.created + CLOCK_TOLERANCE_MS;
    }),
  );
  return processTree(roots.map((p) => p.pid), processes);
}

/**
 * The live Gradle daemons of `registry` (<registry>/<Gradle version>/daemon-<pid>.out.log). The log of a daemon that has
 * ended stays there and its id may be reused, so the process must be a Gradle daemon that is not younger than its log.
 */
export function gradleDaemons(registry, processes) {
  if (!registry || !existsSync(registry)) return [];
  const byPid = new Map(processes.map((p) => [p.pid, p]));
  return readdirSync(registry, { recursive: true, encoding: 'utf8' }).flatMap((file) => {
    const pid = Number(/(?:^|[\\/])daemon-(\d+)\.out\.log$/.exec(file)?.[1]);
    const daemon = byPid.get(pid);
    if (!daemon || !daemon.command.includes('GradleDaemon')) return [];
    return daemon.created <= statSync(join(registry, file)).birthtimeMs + CLOCK_TOLERANCE_MS ? [pid] : [];
  });
}

/** Linux: the processes that carry the mark of this harness run, orphans included; none elsewhere. */
export function markedProcesses(processes, mark = RUN_MARK, platform = process.platform) {
  if (platform !== 'linux') return [];
  return processes.flatMap(({ pid }) => {
    try {
      return readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0').includes(`${MARK_VARIABLE}=${mark}`) ? [pid] : [];
    } catch {
      // Gone, or a process of another user.
      return [];
    }
  });
}

/** The jcmd of the JDK that runs `jvm`, else the one of JAVA_HOME, else the one on PATH. */
function jcmdFor(jvm) {
  const exe = process.platform === 'win32' ? 'jcmd.exe' : 'jcmd';
  let java = jvm.executable;
  try {
    java = readlinkSync(`/proc/${jvm.pid}/exe`);
  } catch {
    // Not Linux: the process list has the path.
  }
  const candidates = [java ? join(dirname(java), exe) : undefined, process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', exe) : undefined];
  return candidates.find((path) => path !== undefined && existsSync(path)) ?? exe;
}

/** The thread dump of the JVM `jvm` as text, or the reason why there is none. */
export function threadDump(jvm, timeoutMs = DUMP_TIMEOUT_MS) {
  const result = spawnSync(jcmdFor(jvm), [String(jvm.pid), 'Thread.print', '-l'], {
    encoding: 'utf8', timeout: timeoutMs, killSignal: 'SIGKILL', windowsHide: true, maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status === 0) return result.stdout;
  const reason = result.error?.message ?? `exit code ${result.status}: ${(result.stderr || result.stdout || '').trim()}`;
  return `no thread dump: ${reason}\n${result.stdout ?? ''}`;
}

const isJvm = (p) => /^javaw?(\.exe)?$/i.test(p.name);

function killAll(processes, platform = process.platform) {
  if (processes.length === 0) return;
  if (platform === 'win32') {
    // By id, without /T: the tree was computed above.
    const result = spawnSync('taskkill', ['/F', ...processes.flatMap((p) => ['/PID', String(p.pid)])], { stdio: 'ignore', timeout: LIST_TIMEOUT_MS });
    // 128: one of them had already ended.
    if (result.status !== 0 && result.status !== 128) {
      console.warn(`  warning: taskkill of ${processes.length} processes failed (${result.error?.message ?? `exit code ${result.status}`})`);
    }
    return;
  }
  for (const { pid } of processes) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // Already gone.
    }
  }
}

/** The list of `others`. Their command lines only on CI: on a workstation they may be programs of the user. */
function othersText(others, since, env) {
  if (others.length === 0) return '';
  const lines = others.slice(0, MAX_OTHERS).map((p) => {
    const line = `${p.pid} (parent ${p.ppid}${p.orphan ? ', ended' : ''}) ${p.name}, started ${((p.created - since) / 1000).toFixed(0)} s after the combo`;
    return env.CI ? `${line}: ${shortCommand(p.command, env)}` : line;
  });
  if (others.length > MAX_OTHERS) lines.push(`${others.length - MAX_OTHERS} more`);
  return `\n--- other processes started since the combo began, not proven to be its own, left running:\n${lines.join('\n')}\n`;
}

/**
 * Stops the command whose process is `pid`: writes `reason`, its processes, a thread dump of every JVM among them and
 * the stacks its Python and Node.js processes left in `stacks` to `dumpPath`, then kills them. Processes that appeared
 * meanwhile (a JVM forks while it is being dumped) are killed too. With `since` (ms, the start of the combo) it also
 * lists the processes started since then that may belong to the combo; those keep running. Returns the processes found.
 */
export function stopCommand(pid, { reason, dumpPath, registry, mark = RUN_MARK, stacks, since, env = process.env, list = listProcesses }) {
  const find = (processes) => processTree([pid, ...gradleDaemons(registry, processes), ...markedProcesses(processes, mark)], processes);
  const all = list();
  const tree = find(all);
  const write = (text) => {
    if (dumpPath) appendFileSync(dumpPath, redact(text, env));
  };
  write(`=== ${reason}\n${tree.map((p) => `${p.pid} (parent ${p.ppid}) ${p.name}: ${shortCommand(p.command, env)}`).join('\n') || (all.length === 0 ? 'the process list is not available' : 'no process found')}\n`);
  if (since !== undefined) write(othersText(otherProcesses(all, tree, since), since, env));
  const jvms = tree.filter(isJvm);
  for (const jvm of jvms.slice(0, MAX_DUMPS)) write(`\n--- thread dump of process ${jvm.pid}\n${threadDump(jvm)}\n`);
  if (jvms.length > MAX_DUMPS) write(`\n${jvms.length - MAX_DUMPS} more JVMs not dumped\n`);
  write(collectStacks(stacks, tree, env));
  killAll(tree);
  // A list without the command itself does not show its tree; `killTree` lets the system find it.
  if (!tree.some((p) => p.pid === pid)) killTree(pid);
  const dead = (processes) => processes.map((p) => ({ ...p, killed: Date.now() }));
  const known = dead(tree);
  for (let round = 0; round < MAX_KILL_ROUNDS; round += 1) {
    const processes = list();
    const left = [...new Map([...find(processes), ...startedSince(known, processes)].map((p) => [p.pid, p])).values()];
    if (left.length === 0) break;
    killAll(left);
    known.push(...dead(left));
  }
  return tree;
}

/**
 * Waits for `child`, a command the harness has just started, at most `ms` (0: no limit). Resolves to its exit code, or,
 * after stopping it with `stop`, to code 1 with an error that names the limit.
 */
export function waitForCommand(child, { ms, label, stop, onTimeout = () => {}, unwindMs = UNWIND_MS }) {
  return new Promise((resolve) => {
    let error;
    let timer;
    // 'close' may follow 'error'; the first settles the promise.
    const settle = (outcome) => {
      clearTimeout(timer);
      resolve(outcome);
    };
    child.on('error', (failure) => settle({ code: 1, error: failure }));
    child.on('close', (code) => settle(error ? { code: 1, error } : { code: code ?? 1 }));
    if (!ms) return;
    timer = setTimeout(() => {
      const reason = `${label} did not finish in ${ms / 60_000} min (HARNESS_COMMAND_TIMEOUT_MINUTES)`;
      error = new Error(`timeout: ${reason}, its processes were killed`);
      onTimeout(error.message);
      stop(reason);
      // A process that survives its kill must not hold up the harness.
      timer = setTimeout(() => settle({ code: 1, error }), unwindMs);
    }, Math.min(ms, MAX_TIMER_MS));
  });
}
