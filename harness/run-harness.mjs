#!/usr/bin/env node
// Generates a project for each combo in harness/combos and runs its smoke suite with the Maven Wrapper.
//
// Usage: node harness/run-harness.mjs [comboName...]   (no names: every combo)
//
// - Output goes to harness/.out/<combo>/ (deleted first); Maven output to harness/.out/<combo>.log.
// - The JDK must match the combo's build option (java-17 -> 17). The current JDK (JAVA_HOME, else `java`
//   on PATH) is used when it matches; otherwise JAVA_HOME_<N>_X64 (set by actions/setup-java); otherwise SKIP.
// - Extra Maven arguments: MAVEN_ARGS, honoured natively by Maven 3.9+ (the wrapper passes the environment on).
// - Exit code 1 if any combo FAILs. With HARNESS_REQUIRE_ALL=1 (set in CI) a combo that would SKIP FAILs instead.
import { spawn, spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { delimiter, join } from 'node:path';

const HARNESS_DIR = import.meta.dirname;
const REPO_ROOT = join(HARNESS_DIR, '..');
const COMBOS_DIR = join(HARNESS_DIR, 'combos');
const OUT_DIR = join(HARNESS_DIR, '.out');
const CLI = join(REPO_ROOT, 'packages', 'cli', 'src', 'main.ts');
const IS_WINDOWS = process.platform === 'win32';
const MAVEN_GOALS = ['-B', '-q', 'test', '-Psmoke', '-Denv=dev'];
const LOG_TAIL_LINES = 80;
const REQUIRE_ALL = process.env.HARNESS_REQUIRE_ALL === '1';

/** Major version printed by `<javaBin> -version`, or undefined if it cannot run. */
function javaMajor(javaBin) {
  const result = spawnSync(javaBin, ['-version'], { encoding: 'utf8' });
  if (result.error || result.status !== 0) return undefined;
  const match = /version "(\d+)(?:\.(\d+))?/.exec(`${result.stderr}${result.stdout}`);
  if (!match) return undefined;
  // Java 8 and older report "1.8.0_x".
  return Number(match[1] === '1' ? match[2] : match[1]);
}

const javaBinIn = (home) => join(home, 'bin', IS_WINDOWS ? 'java.exe' : 'java');

/** The environment to run Maven with for `needed`, or a reason to skip. */
function javaEnvFor(needed) {
  const currentHome = process.env.JAVA_HOME;
  const current = javaMajor(currentHome ? javaBinIn(currentHome) : 'java');
  if (current === needed) return { env: process.env };
  const varName = `JAVA_HOME_${needed}_X64`;
  const home = process.env[varName];
  if (home && existsSync(javaBinIn(home))) {
    const path = `${join(home, 'bin')}${delimiter}${process.env.PATH ?? ''}`;
    // Windows env names are case-insensitive but Node keeps the original key ("Path"); replace whichever exists.
    const pathKey = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
    return { env: { ...process.env, JAVA_HOME: home, [pathKey]: path } };
  }
  return { skip: `JDK ${needed} not found (current JDK: ${current ?? 'none'}; ${varName} ${home ? 'has no bin/java' : 'not set'})` };
}

/** Runs a command with stdout and stderr appended to `logPath`; resolves to the exit code. */
function runLogged(command, args, options, logPath) {
  const fd = openSync(logPath, 'a');
  return new Promise((resolve) => {
    const child = spawn(command, args, { ...options, stdio: ['ignore', fd, fd] });
    // The child holds its own copy of the descriptor.
    closeSync(fd);
    // 'close' may follow 'error'; the first settles the promise.
    child.on('error', (error) => resolve({ code: 1, error }));
    child.on('close', (code) => resolve({ code: code ?? 1 }));
  });
}

function logTail(logPath) {
  if (!existsSync(logPath)) return '';
  const lines = readFileSync(logPath, 'utf8').trimEnd().split(/\r?\n/);
  return lines.slice(-LOG_TAIL_LINES).join('\n');
}

async function runCombo(name) {
  const selectionPath = join(COMBOS_DIR, `${name}.json`);
  const selection = JSON.parse(readFileSync(selectionPath, 'utf8'));
  const buildOption = selection.choices?.build?.[0] ?? '';
  const needed = Number(/^java-(\d+)$/.exec(buildOption)?.[1]);
  if (!needed) return { result: 'FAIL', note: `cannot read the Java version from build option "${buildOption}"` };
  // The CLI writes <out>/<artifactId>/; with artifactId = combo name the project lands in harness/.out/<combo>
  // without an extra directory level (Windows cmd cannot start in a directory longer than 260 characters).
  if (selection.project?.artifactId !== name) {
    return { result: 'FAIL', note: `project.artifactId must equal the combo name "${name}"` };
  }

  const java = javaEnvFor(needed);
  if (java.skip) {
    return REQUIRE_ALL
      ? { result: 'FAIL', note: `would SKIP, but HARNESS_REQUIRE_ALL=1 requires every combo to run: ${java.skip}` }
      : { result: 'SKIP', note: java.skip };
  }

  const projectDir = join(OUT_DIR, name);
  const logPath = join(OUT_DIR, `${name}.log`);
  rmSync(projectDir, { recursive: true, force: true });
  rmSync(logPath, { force: true });
  mkdirSync(OUT_DIR, { recursive: true });

  const generated = await runLogged(
    process.execPath,
    [CLI, 'generate', '--selection', selectionPath, '--out', OUT_DIR],
    { cwd: REPO_ROOT },
    logPath,
  );
  if (generated.code !== 0) return { result: 'FAIL', note: 'generation failed', logPath };

  // `.\` because cmd skips the current directory when NoDefaultCurrentDirectoryInExePath is set.
  const [command, args] = IS_WINDOWS ? ['cmd', ['/c', '.\\mvnw.cmd', ...MAVEN_GOALS]] : ['./mvnw', MAVEN_GOALS];
  const maven = await runLogged(command, args, { cwd: projectDir, env: java.env }, logPath);
  if (maven.code !== 0) {
    return { result: 'FAIL', note: maven.error ? String(maven.error) : `Maven exit code ${maven.code}`, logPath };
  }
  return { result: 'PASS' };
}

function allCombos() {
  return readdirSync(COMBOS_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.slice(0, -'.json'.length))
    .sort();
}

async function main() {
  const available = allCombos();
  const requested = process.argv.slice(2);
  const unknown = requested.filter((n) => !available.includes(n));
  if (unknown.length > 0) {
    console.error(`Unknown combo(s): ${unknown.join(', ')}. Available: ${available.join(', ')}`);
    return 1;
  }
  const names = requested.length > 0 ? requested : available;
  if (process.env.MAVEN_ARGS) console.log(`MAVEN_ARGS: ${process.env.MAVEN_ARGS}`);

  const rows = [];
  for (const name of names) {
    console.log(`> ${name} ...`);
    const started = performance.now();
    let outcome;
    try {
      outcome = await runCombo(name);
    } catch (error) {
      outcome = { result: 'FAIL', note: error instanceof Error ? error.message : String(error) };
    }
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    rows.push({ name, ...outcome, seconds });
    console.log(`  ${outcome.result}${outcome.note ? ` (${outcome.note})` : ''} in ${seconds}s`);
    if (outcome.result === 'FAIL' && outcome.logPath) {
      console.log(`--- last ${LOG_TAIL_LINES} lines of ${outcome.logPath} ---\n${logTail(outcome.logPath)}\n---`);
    }
  }

  const width = Math.max('combo'.length, ...rows.map((r) => r.name.length));
  console.log(`\n${'combo'.padEnd(width)} | result | seconds`);
  console.log(`${'-'.repeat(width)}-|--------|--------`);
  for (const r of rows) {
    console.log(`${r.name.padEnd(width)} | ${r.result.padEnd(6)} | ${r.seconds.padStart(7)}${r.note ? `  ${r.note}` : ''}`);
  }
  return rows.some((r) => r.result === 'FAIL') ? 1 : 0;
}

process.exitCode = await main();
