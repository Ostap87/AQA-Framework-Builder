// W5: what the harness leaves behind about a command that hung, next to the process list and the JVM thread dumps of
// command-limit.mjs. A log that ends with the last test does not say whether that command or the next one hung, nor where:
// - every command writes a line with the time at its start and at its end to the combo log;
// - Python and Node.js processes write their own stacks shortly before the time limit. The hooks (hang-hooks/) are loaded
//   through PYTHONPATH and NODE_OPTIONS only, so the generated project stays as it is. There is no memory dump;
// - processes that may belong to the combo but are not in the tree of the command are listed, and left running.
// Command lines can hold secrets, so everything passes through `redact` before it is written.
import {
  appendFileSync, closeSync, copyFileSync, fstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync,
} from 'node:fs';
import { delimiter, join } from 'node:path';

const HOOKS_DIR = join(import.meta.dirname, 'hang-hooks');
const HOOK_FILES = ['sitecustomize.py', 'node-stack.cjs'];
const COMMAND_LENGTH = 300;
const MAX_STACK_BYTES = 200_000;
const CLOCK_TOLERANCE_MS = 2_000;
/** The stacks are taken this long before the limit, at most a quarter of the remaining time. */
const STACK_LEAD_MS = 20_000;

// --- secrets -----------------------------------------------------------------------------------------------------------

const MASK = '***';
const SECRET_NAME =
  '(?:pass(?:word|wd|phrase)|pwd|secret|token|credentials?|api[-_.]?key|access[-_.]?key|account[-_.]?key|private[-_.]?key|authorization|cookie|connection[-_.]?string)';
const VALUE = `(?:"[^"]*"|'[^']*'|[^\\s;&,"']+)`;
const PATTERNS = [
  [/\b(bearer|basic)\s+[\w.~+/=-]{6,}/gi, `$1 ${MASK}`],
  // https://user:password@host and https://token@host
  [/(\w:\/\/)[^\s/@"']+@/g, `$1${MASK}@`],
  // curl -u user:password
  [/(\s(?:-u|--user)[=\s]\s*["']?[^\s:"']+:)[^\s"']+/g, `$1${MASK}`],
  // name=value and name: value
  [new RegExp(`([\\w.-]*${SECRET_NAME}[\\w.-]*["']?\\s*=\\s*|[\\w.-]*${SECRET_NAME}["']?:\\s+)${VALUE}`, 'gi'), `$1${MASK}`],
  // --name value
  [new RegExp(`((?:^|[\\s"'])--?[\\w.-]*${SECRET_NAME}["']?\\s+)(?!-)${VALUE}`, 'gi'), `$1${MASK}`],
  // Well-known token shapes: GitHub, GitLab, Slack, AWS, JWT.
  [/\b(?:gh[pousr]_\w{20,}|github_pat_\w{20,}|glpat-[\w-]{16,}|xox[abeprs]-[\w-]{10,}|AKIA[0-9A-Z]{16}|eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*)/g, MASK],
];
const SECRET_VARIABLE = new RegExp(SECRET_NAME, 'i');

/** `text` with secrets masked: by the names and shapes they usually have, and by the values of secret variables of `env`. */
export function redact(text, env = process.env) {
  let result = String(text);
  const values = Object.entries(env).flatMap(([name, value]) => (value && value.length >= 6 && SECRET_VARIABLE.test(name) ? [value] : []));
  // The longest first: one value may contain another.
  for (const value of values.sort((a, b) => b.length - a.length)) result = result.replaceAll(value, MASK);
  for (const [pattern, replacement] of PATTERNS) result = result.replace(pattern, replacement);
  return result;
}

// --- the combo log -----------------------------------------------------------------------------------------------------

/** One line for a command: whitespace collapsed, secrets masked, cut to a readable length. */
export function commandLine(command, args, env = process.env) {
  return redact([command, ...args].join(' ').replace(/\s+/g, ' '), env).slice(0, COMMAND_LENGTH);
}

export function startLine(line, at) {
  return `--- [${new Date(at).toISOString()}] start: ${line}`;
}

export function endLine(line, { code, error }, startedAt, at, env = process.env) {
  const how = error ? redact(error instanceof Error ? error.message : error, env) : `exit code ${code}`;
  return `--- [${new Date(at).toISOString()}] end (${how}, ${((at - startedAt) / 1000).toFixed(1)} s): ${line}`;
}

/** Appends `line`, on a line of its own even after output without a line break at its end. */
export function writeLogLine(logPath, line) {
  const fd = openSync(logPath, 'a+');
  try {
    const { size } = fstatSync(fd);
    const last = Buffer.alloc(1);
    if (size > 0) readSync(fd, last, 0, 1, size - 1);
    appendFileSync(fd, `${size > 0 && last[0] !== 10 ? '\n' : ''}${line}\n`);
  } finally {
    closeSync(fd);
  }
}

// --- stacks of Python and Node.js ----------------------------------------------------------------------------------------

/** Copies the hooks to `dir`, so that Python leaves no `__pycache__` in the repository; returns `dir`. */
export function installHooks(dir) {
  mkdirSync(dir, { recursive: true });
  for (const file of HOOK_FILES) copyFileSync(join(HOOKS_DIR, file), join(dir, file));
  return dir;
}

/** When the processes of a command that starts at `now` write their stacks (ms); undefined when it has no limit. */
export function stackTime(now, commandLimitMs, comboDeadline) {
  const left = Math.min(commandLimitMs > 0 ? commandLimitMs : Infinity, comboDeadline === undefined ? Infinity : comboDeadline - now);
  if (!Number.isFinite(left) || left <= 0) return undefined;
  return Math.round(now + left - Math.min(STACK_LEAD_MS, left / 4));
}

/** `env` with the hooks of the folder `hooks` loaded; they write to `dir` at the time `at`. No `stacks`: `env` itself. */
export function stackEnvironment(env, stacks) {
  if (!stacks) return env;
  const { hooks, dir, at } = stacks;
  // In NODE_OPTIONS a backslash inside quotes is an escape character.
  const nodeOption = `--require "${join(hooks, 'node-stack.cjs').replaceAll('\\', '/')}"`;
  return {
    ...env,
    HARNESS_STACKS_DIR: dir,
    HARNESS_STACKS_AT: String(at),
    PYTHONPATH: env.PYTHONPATH ? `${hooks}${delimiter}${env.PYTHONPATH}` : hooks,
    NODE_OPTIONS: env.NODE_OPTIONS ? `${env.NODE_OPTIONS} ${nodeOption}` : nodeOption,
  };
}

const RUNTIME = /^(python[\d.]*|node)(\.exe)?$/i;

/** The stacks the processes of a command wrote to `dir`, and which of `tree` wrote none; empty when there is nothing to say. */
export function collectStacks(dir, tree, env = process.env) {
  if (!dir) return '';
  let files;
  try {
    files = readdirSync(dir);
  } catch {
    files = [];
  }
  const seen = new Set();
  const parts = files.sort().flatMap((file) => {
    const match = /^(python|node)-(\d+)\.txt$/.exec(file);
    if (!match) return [];
    let text;
    try {
      text = readFileSync(join(dir, file), 'utf8').slice(0, MAX_STACK_BYTES).trimEnd();
    } catch {
      return [];
    }
    // Python opens its file at start: an empty one belongs to a process that ended, or was stopped, before the time.
    if (!text) return [];
    seen.add(Number(match[2]));
    return [`\n--- stacks of process ${match[2]} (${match[1]})\n${redact(text, env)}\n`];
  });
  // On Windows the python.exe of a virtual environment only starts the real one.
  const launcher = (p) => /^python/i.test(p.name) && tree.some((child) => child.ppid === p.pid && /^python/i.test(child.name) && seen.has(child.pid));
  for (const p of tree) {
    if (RUNTIME.test(p.name) && !seen.has(p.pid) && !launcher(p)) {
      parts.push(`\n--- no stacks of process ${p.pid} (${p.name}): started without the hook or too late, or its main thread was blocked\n`);
    }
  }
  return parts.join('');
}

// --- processes beside the command ----------------------------------------------------------------------------------------

const TEST_RUN_NAME = /^(msedge|chrome|chromium|firefox|msedgedriver|chromedriver|geckodriver|node|python[\d.]*|javaw?|dotnet|testhost)(\.exe)?$/i;

/**
 * The processes outside `tree` that started after `since` and may belong to the combo: their parent has ended (`orphan`;
 * Windows keeps its id, which a younger process may have taken), or a test run uses programs of that name. This is a
 * hint, not a proof, so the harness never stops them.
 */
export function otherProcesses(processes, tree, since) {
  const own = new Set(tree.map((p) => p.pid));
  const byPid = new Map(processes.map((p) => [p.pid, p]));
  return processes.flatMap((p) => {
    if (own.has(p.pid) || p.pid === process.pid || p.created < since - CLOCK_TOLERANCE_MS) return [];
    const parent = byPid.get(p.ppid);
    const orphan = parent === undefined || parent.created > p.created + CLOCK_TOLERANCE_MS;
    return orphan || TEST_RUN_NAME.test(p.name) ? [{ ...p, orphan }] : [];
  });
}
