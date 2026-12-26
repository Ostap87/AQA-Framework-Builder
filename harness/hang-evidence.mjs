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
/** Longer command lines are cut before they are masked: only their beginning is shown. */
const RAW_COMMAND_LENGTH = 4_000;
const MAX_STACK_BYTES = 200_000;
const CLOCK_TOLERANCE_MS = 2_000;
/** The stacks are taken this long before the limit, at most a quarter of the remaining time. */
const STACK_LEAD_MS = 20_000;

// --- secrets -----------------------------------------------------------------------------------------------------------

const MASK = '***';
const SECRET_PART =
  /password|passwd|passphrase|pwd|secret|token|credential|authorization|cookie|signature|jsessionid|phpsessid|(?:api|access|account|private|signing|encryption|ssh|master|shared)[-_.]?key|connection[-_.]?string/i;
const SECRET_WORDS = new Set(['pass', 'auth', 'sig', 'pat', 'otp']);

const SIZE_WORDS = new Set(['length', 'count', 'size', 'limit', 'max', 'min']);
/** The end of a plain value or a list; a comma or semicolon may also be a part of a secret. */
const VALUE_ENDS = /^(?:$|[\s"')}\]]|[,;](?:$|[\s"']))/;

/** The words of `name`: ADMIN_TOKEN, admin-token and adminToken have two. */
const wordsOf = (name) => name.split(/[-_.]|(?<=[a-z])(?=[A-Z])/).map((word) => word.toLowerCase());

/** Whether a parameter, variable or header of this name usually holds a secret. */
function isSecretName(name) {
  if (/password[-_]store/i.test(name)) return false;
  if (SECRET_PART.test(name) || /(?:store|key|user|db)pass$/i.test(name)) return true;
  return wordsOf(name).some((word) => SECRET_WORDS.has(word));
}

/** Whether `value` (the start of it) under a secret name is a plain setting: auth: true, max_tokens=512, pass: 12. */
function isPlainValue(name, value) {
  const [plain, number] = /^(?:true|false|null|none|undefined|(\d+))/i.exec(value) ?? [];
  if (plain === undefined || !VALUE_ENDS.test(value.slice(plain.length))) return false;
  if (number === undefined) return true;
  const words = wordsOf(name);
  return words.some((word) => SIZE_WORDS.has(word)) || words.at(-1) === 'tokens' || (number.length <= 3 && !SECRET_PART.test(name));
}

/** Rules for shapes that need no parameter name. All of them are bounded, so a long text costs linear time. */
const SHAPES = [
  [/-----BEGIN [A-Z ]{0,30}PRIVATE KEY-----[\s\S]{0,10000}?(?:-----END [A-Z ]{0,30}PRIVATE KEY-----|$)/g, MASK],
  // The whole rest of a header: "Authorization: token x", "Cookie: a=x; b=y".
  [/(\b(?:proxy-)?(?:authorization|(?:set-)?cookie)\\?["']?\s{0,3}[:=]\s{0,3}\\?["']?)[^"'\r\n]+/gi, `$1${MASK}`],
  [/\bbearer\s{1,3}[\w.~+/=-]{6,}/gi, `Bearer ${MASK}`],
  // Base64, not a word: "Basic Authentication".
  [/\b([Bb]asic|BASIC)\s{1,3}(?=[A-Za-z+/]{0,200}(?:[\d=]|[a-z][A-Z]))[A-Za-z\d+/]{8,}={0,2}/g, `$1 ${MASK}`],
  // https://token@host, https://user:password@host, also with / or @ in the password; not http://localhost:8080/@vite.
  [/(\w:\/\/)(?:[^\s/:@"'<>]{0,200}:(?!\d{1,5}\/)[^\s"'<>]{0,300}@|[^\s/@"'<>]{1,300}@)/g, `$1${MASK}@`],
  [/\b(jdbc:oracle:\w{1,10}:[^\s/"'@]{1,100}\/)[^\s"']{1,200}@/g, `$1${MASK}@`],
  [/(hooks\.slack\.com\/services\/)[^\s"']+/g, `$1${MASK}`],
  // curl -u user:password; docker run -u 1000:1000 and python -u C:/x.py hold none.
  [/((?:^|\s)(?:-[uU]\s{0,3}|--(?:proxy-)?user[=\s]\s{0,3})"(?![A-Za-z]:[\\/])[^:"\r\n]{0,100}:)[^"\r\n]+/g, `$1${MASK}`],
  [/((?:^|\s)["']?(?:-[uU]\s{0,3}|--(?:proxy-)?user[=\s]\s{0,3})(?!\s)["']?(?!\d+:\d+(?:\s|$)|[A-Za-z]:[\\/])[^:"'\\/\r\n-]{0,100}:)[^"'\r\n\s]+/g, `$1${MASK}`],
  // Short options that mean a password or a key only for these programs.
  [/(\b(?:docker|podman|nerdctl|helm|oras|az)\b[^\r\n]{0,100}?\slogin\b[^\r\n]{0,300}?\s-p\s{0,3})["']?[^\s"']+/g, `$1${MASK}`],
  [/(\b(?:mysql|mysqldump|mysqladmin|mariadb)(?:\.exe)?["']?\s(?:[^\r\n]{0,300}?\s)?-p(?!ort\b))[^\s"']+/g, `$1${MASK}`],
  [/(\b(?:sqlcmd|bcp)(?:\.exe)?["']?\s(?:[^\r\n]{0,300}?\s)?-P\s{0,3})["']?[^\s"']+/g, `$1${MASK}`],
  [/(\bredis-cli(?:\.exe)?["']?\s(?:[^\r\n]{0,300}?\s)?-a\s{0,3})["']?[^\s"']+/g, `$1${MASK}`],
  [/(\bcurl(?:\.exe)?["']?\s(?:[^\r\n]{0,300}?\s)?-b\s{0,3})(?:"[^"\r\n]+|'[^'\r\n]+|[^\s"']+)/g, `$1${MASK}`],
  [/((?:\bsetx\s{1,3}|SetEnvironmentVariable\()["']?[\w.-]{0,60}(?:pass|pwd|secret|token|key|credential)[\w.-]{0,60}["']?[\s,]{1,4})["']?[^\s"',)]+/gi, `$1${MASK}`],
  [/(\bsshpass["']?\s{1,3}-p\s{0,3})["']?[^\s"']+/g, `$1${MASK}`],
  [/(\bnuget["']?\s[^\r\n]{0,300}?\s-[kp]\s{1,3})["']?[^\s"']+/g, `$1${MASK}`],
  [/(\buser-secrets["']?\s{1,3}set\s{1,3}["']?[^\s"']{1,200}["']?\s{1,3}["']?)[^"'\r\n]+/g, `$1${MASK}`],
  [/(\bConvertTo-SecureString\s{1,3}(?:-String\s{1,3})?["']?)[^\s"']+/gi, `$1${MASK}`],
  [/([?&]key=|\b(?:D|P)?sonar\.login=)[^\s"'&]+/gi, `$1${MASK}`],
  [/(<[\w.-]{0,60}(?:password|passphrase|token|secret)[\w.-]{0,60}>)[^<\r\n]+/gi, `$1${MASK}`],
  // Tokens of GitHub, GitLab, Slack, AWS, npm, PyPI, Docker Hub, OpenAI, Anthropic, Stripe, Google, Hugging Face, SendGrid
  // and Vault, and JWTs.
  [/\b(?:gh[pousr]_\w{20,}|github_pat_\w{20,}|glpat-[\w-]{16,}|xox[abeprs]-[\w-]{10,}|A(?:KIA|SIA)[0-9A-Z]{16}|npm_\w{20,}|pypi-[\w-]{16,}|dckr_pat_[\w-]{16,}|sk-[\w-]{20,}|[rs]k_live_\w{16,}|AIza[\w-]{30,}|hf_\w{20,}|SG\.[\w-]{16,}\.[\w-]{16,}|hvs\.[\w-]{20,}|eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*)/g, MASK],
];

/** The index just after the quoted text that starts at `from` (`quote`: how it is quoted), at most the end of the line. */
function quotedEnd(text, from, quote) {
  for (let at = from + quote.length; at < text.length; at += 1) {
    if (text[at] === '\n') return at;
    if (text.startsWith(quote, at)) return at + quote.length;
    // An escaped character does not end the text.
    if (text[at] === '\\') at += 1;
  }
  return text.length;
}

/**
 * The end of the value that starts at `from`. `outer` is the quote around the whole argument, if there is one: the value
 * ends there. Otherwise it ends at white space outside its own quotes, also when these start in the middle ("a""b", r"x").
 */
function valueEnd(text, from, outer) {
  if (/^\\["']/.test(text.slice(from, from + 2))) return quotedEnd(text, from, text.slice(from, from + 2));
  // A list: every item of it.
  const list = /^\[[^\]\r\n]{0,2000}\]/.exec(text.slice(from, from + 2002))?.[0];
  if (list && VALUE_ENDS.test(text.slice(from + list.length, from + list.length + 2))) return from + list.length;
  let at = from;
  while (at < text.length && !/[\r\n]/.test(text[at])) {
    const char = text[at];
    if (char === outer) return at;
    if ((char === '"' || char === "'") && (at === from || outer === undefined)) {
      // An apostrophe inside a word is no quote.
      at = char === "'" && at > from && /\w/.test(text[at - 1]) && !text.includes("'", at + 1) ? at + 1 : quotedEnd(text, at, char);
      // {"password":"x","user":"y"}
      if (/[\s,;)}\]&>]/.test(text[at] ?? ' ')) return at;
    } else if (/\s/.test(char) && outer === undefined) return at;
    else at += 1;
  }
  return at;
}

/** The quote around the argument in which `at` is, or undefined. Only the last part of the line is read. */
function quoteAround(text, at) {
  let quote;
  for (let i = Math.max(text.lastIndexOf('\n', at - 1) + 1, at - RAW_COMMAND_LENGTH); i < at; i += 1) {
    const char = text[i];
    if (char === '\\') i += 1;
    else if (char === quote) quote = undefined;
    else if (quote === undefined && (char === '"' || (char === "'" && !/\w/.test(text[i - 1] ?? ' ')))) quote = char;
  }
  return quote;
}

/** Masks the value after every name that means a secret: name=value, name: value, "name":"value", --name value, /name:value. */
function maskNamedValues(text) {
  // Starts only at the beginning of a word, so a long word is read once.
  const names = /(?<![\w.-])(--?|)([\w.-]{1,200})(\\?["']?\]?\s{0,20}(?:=>|[=:])\s{0,20}|["'],\s{0,3}(?=["'])|["']?[ \t]{1,3}(?!--))/g;
  let result = '';
  let done = 0;
  for (let match = names.exec(text); match; match = names.exec(text)) {
    const [, dashes, name, separator] = match;
    const next = names.lastIndex;
    // The separator may be the start of the next word.
    const option = !/[=:]/.test(separator);
    if (next >= text.length || (option && dashes === '') || !isSecretName(name)) {
      names.lastIndex = option ? match.index + dashes.length + name.length : next;
      continue;
    }
    // A position in a source file (Token.java:33, token.ts:12:5) or a scope (Token::get) is no value.
    if (/:$/.test(separator) && (text[next] === ':' || /^\d+(?!\w)/.test(text.slice(next, next + 8)) && /\.\w{1,5}$/.test(name))) continue;
    if (!option && isPlainValue(name, text.slice(next, next + 40))) continue;
    const before = text[match.index - 1];
    let end;
    // Password=a b;Encrypt=true
    if (before === ';' && !/["']/.test(text[next])) end = next + text.slice(next).search(/[;"'\r\n]|$/);
    else {
      // In {"name":"value"} the quote before the name ends right after it.
      const quotedName = (before === '"' || before === "'") && separator.startsWith(before);
      end = valueEnd(text, next, option ? undefined : quoteAround(text, match.index - (quotedName ? 1 : 0)));
      // The end of a path ("C:\dir\") is no escaped quote, so the quote is the one of the value.
      if (end === next) end = valueEnd(text, next);
    }
    if (end === next) continue;
    result += text.slice(done, next) + MASK;
    done = end;
    names.lastIndex = end;
  }
  return result + text.slice(done);
}

/** `text` with secrets masked: by the names and shapes they usually have, and by the values of secret variables of `env`. */
export function redact(text, env = process.env) {
  let result = String(text);
  const values = Object.entries(env).flatMap(([name, value]) =>
    // PWD and OLDPWD are the working directory.
    value && value.length >= 6 && !/^(OLD)?PWD$/.test(name) && isSecretName(name) ? [value] : [],
  );
  // The longest first: one value may contain another.
  for (const value of values.sort((a, b) => b.length - a.length)) result = result.replaceAll(value, MASK);
  for (const [pattern, replacement] of SHAPES) result = result.replace(pattern, replacement);
  return maskNamedValues(result);
}

// --- the combo log -----------------------------------------------------------------------------------------------------

/** One line for a command: arguments with white space in quotes, secrets masked, cut to a readable length. */
export function commandLine(command, args, env = process.env) {
  const words = [command, ...args].map((arg) => {
    const word = String(arg).slice(0, RAW_COMMAND_LENGTH).replace(/\s+/g, ' ');
    // The quotes tell `redact` where a value ends.
    return word.includes(' ') ? `"${word.replaceAll('"', "'")}"` : word;
  });
  return shortCommand(words.join(' '), env);
}

/** The command line `text` of a process, secrets masked and cut to a readable length. */
export function shortCommand(text, env = process.env) {
  return redact(text.slice(0, RAW_COMMAND_LENGTH), env).slice(0, COMMAND_LENGTH);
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
  const armed = new Set();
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
    if (!text) {
      armed.add(Number(match[2]));
      return [];
    }
    seen.add(Number(match[2]));
    return [`\n--- stacks of process ${match[2]} (${match[1]})\n${redact(text, env)}\n`];
  });
  // On Windows the python.exe of a virtual environment only starts the real one.
  const launcher = (p) => /^python/i.test(p.name) && tree.some((child) => child.ppid === p.pid && /^python/i.test(child.name) && seen.has(child.pid));
  for (const p of tree) {
    if (RUNTIME.test(p.name) && !seen.has(p.pid) && !launcher(p)) {
      const blocked = armed.has(p.pid)
        ? 'stopped before the time, or a native call held the interpreter lock'
        : /^node/i.test(p.name)
          ? 'started without the hook or too late, or a synchronous call blocked it'
          : 'started without the hook or too late';
      parts.push(`\n--- no stacks of process ${p.pid} (${p.name}): ${blocked}\n`);
    }
  }
  return parts.join('');
}

// --- processes beside the command ----------------------------------------------------------------------------------------

// Browsers, their drivers and the runtimes of the generated projects.
const TEST_RUN_NAME = /^(msedge|chrome|chrome-headless-shell|headless_shell|chromium|firefox|playwright|webkit\w*|msedgedriver|chromedriver|geckodriver|node|python[\d.]*|javaw?|dotnet|testhost)(\.exe)?$/i;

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
