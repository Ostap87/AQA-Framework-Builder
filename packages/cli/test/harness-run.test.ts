import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// W5: the real run-harness.mjs with a stub generator, whose projects have a stub Maven Wrapper: the retry, the time limit
// per command, the evidence and results.json work together, not only each on its own.
const SECRET = ['s3cr', 'et-Value9'].join('');
const REPO = join(import.meta.dirname, '..', '..', '..');
// The JDK the harness takes: the one of JAVA_HOME, else the one on PATH.
const home = process.env['JAVA_HOME'];
const java = spawnSync(home ? join(home, 'bin', 'java') : 'java', ['-version'], { encoding: 'utf8' });
const major = /version "(\d+)/.exec(`${java.stderr ?? ''}`)?.[1];

// What the wrapper of each combo does; `n` counts its calls over all attempts.
const WRAPPER = `
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const name = process.argv[2];
const counter = '../' + name + '.calls';
const n = existsSync(counter) ? Number(readFileSync(counter, 'utf8')) + 1 : 1;
writeFileSync(counter, String(n));
console.log('call ' + n + ' of ' + name);
if (name === 'hangs') setInterval(() => {}, 1000);
else if (name === 'broken' || (name === 'flaky' && n === 1)) process.exit(3);
else {
  mkdirSync('target/surefire-reports', { recursive: true });
  writeFileSync('target/surefire-reports/TEST-x.AppTest.xml', '<testsuite name="x.AppTest" tests="2" errors="0" skipped="0" failures="0"/>');
}
`;
const CLI = `
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv;
const name = JSON.parse(readFileSync(args[args.indexOf('--selection') + 1], 'utf8')).project.artifactId;
const dir = join(args[args.indexOf('--out') + 1], name);
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'wrapper.cjs'), ${JSON.stringify(WRAPPER)});
writeFileSync(join(dir, 'mvnw.cmd'), '@node wrapper.cjs ' + name + '\\r\\n');
writeFileSync(join(dir, 'mvnw'), '#!/bin/sh\\nexec node wrapper.cjs ' + name + '\\n');
chmodSync(join(dir, 'mvnw'), 0o755);
`;

let root: string;
let out: string;
let result: ReturnType<typeof spawnSync>;
const read = (file: string): string => readFileSync(join(out, file), 'utf8');

// Only a workstation without a JDK may skip this.
describe.skipIf(major === undefined && !process.env['CI'])('a run of the harness (W5)', () => {
  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'fb-run-'));
    out = join(root, 'out');
    mkdirSync(join(root, 'harness', 'combos'), { recursive: true });
    for (const file of readdirSync(join(REPO, 'harness'))) {
      if (file.endsWith('.mjs') || file === 'hang-hooks') cpSync(join(REPO, 'harness', file), join(root, 'harness', file), { recursive: true });
    }
    // The modules the harness imports from the packages are the real ones, except for the generator CLI.
    for (const file of [
      'generator/src/commands.ts', 'generator/src/python/checks.ts', 'cli/src/fs-catalog.ts', 'engine/src/versions.ts', 'engine/src/nuget.ts',
      'cli/src/nuget-licence.ts',
    ]) {
      const path = join(root, 'packages', file);
      mkdirSync(join(path, '..'), { recursive: true });
      writeFileSync(path, `export * from ${JSON.stringify(pathToFileURL(join(REPO, 'packages', file)).href)};\n`);
    }
    writeFileSync(join(root, 'packages', 'cli', 'src', 'main.ts'), CLI);
    for (const name of ['broken', 'flaky', 'hangs', 'works']) {
      const combo = { project: { name, artifactId: name }, structure: 'single', choices: { build: [`java-${major}`] } };
      writeFileSync(join(root, 'harness', 'combos', `${name}.json`), JSON.stringify(combo));
    }
    // Fails before it writes a log.
    writeFileSync(
      join(root, 'harness', 'combos', 'invalid.json'),
      JSON.stringify({ project: { name: 'invalid', artifactId: 'invalid' }, structure: 'single', choices: { build: [`token=${SECRET}`] } }),
    );
    mkdirSync(out);
    for (const name of ['invalid', 'works']) writeFileSync(join(out, `${name}.log`), 'a log of an earlier run\n');
    result = spawnSync(process.execPath, [join(root, 'harness', 'run-harness.mjs')], {
      encoding: 'utf8',
      env: {
        ...process.env, HARNESS_OUT_DIR: out, HARNESS_LOCK: 'off', HARNESS_COMMAND_TIMEOUT_MINUTES: '0.25', HARNESS_COMBO_TIMEOUT_MINUTES: '5',
        HARNESS_COMBOS: '', HARNESS_SHARD: '', HARNESS_RETRIES: '', HARNESS_GITLEAKS: '', HARNESS_DOCKER: '', MAVEN_ARGS: '', GITHUB_ACTIONS: '', GITHUB_STEP_SUMMARY: '',
      },
    });
  }, 240_000);
  afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }));

  it('retries a failed combo once, never one that hung, and says which is which', () => {
    const document = JSON.parse(read('results.json')) as { complete: boolean; combos: { name: string; result: string; attempts: { result: string; hung: boolean }[] }[] };
    expect(document.complete).toBe(true);
    const short = document.combos.map((c) => [c.name, c.result, c.attempts.map((a) => `${a.result}${a.hung ? ' hung' : ''}`)]);
    expect(short, String(result.stdout)).toEqual([
      ['broken', 'FAIL', ['FAIL', 'FAIL']],
      ['flaky', 'FLAKY', ['FAIL', 'PASS']],
      ['hangs', 'FAIL', ['FAIL hung']],
      ['invalid', 'FAIL', ['FAIL', 'FAIL']],
      ['works', 'PASS', ['PASS']],
    ]);
    expect(result.status).toBe(1);
  });

  it('keeps the log of a failed first attempt, and no log of an earlier run', () => {
    expect(read('flaky.attempt-1.log')).toContain('call 1 of flaky');
    expect(read('flaky.log')).toContain('call 2 of flaky');
    expect(read('works.log')).not.toContain('earlier run');
    expect(existsSync(join(out, 'invalid.attempt-1.log'))).toBe(false);
    expect(existsSync(join(out, 'works.attempt-1.log'))).toBe(false);
  });

  it('masks secrets in the notes', () => {
    expect(read('results.json')).toContain('token=***');
    expect(read('results.json') + String(result.stdout)).not.toContain(SECRET);
  });

  it('writes the start and the end of every command', () => {
    expect(read('flaky.attempt-1.log')).toMatch(/start: .*mvnw.*\ncall 1 of flaky\n--- \[.*\] end \(exit code 3, .* s\): .*mvnw/);
    expect(read('hangs.log')).toMatch(/end \(timeout: .*mvnw.* did not finish/);
  });

  it('leaves the processes and the stacks of the hung command behind, and no temporary folder', () => {
    const evidence = read('hangs.threads.log');
    expect(evidence).toMatch(/wrapper\.cjs hangs/);
    expect(evidence).toMatch(/--- stacks of process \d+ \(node\)/);
    expect(evidence).toContain('Timeout');
    expect(readdirSync(join(out, '.stacks'))).toEqual([]);
  });
});
