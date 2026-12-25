/**
 * The `docker` job of the generated GitHub Actions workflows (F2): its gate step reads the repository variable
 * RUN_DOCKER_TESTS, and every later step runs only when the gate says so.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type Step = Record<string, any>;
export const GATED = "steps.gate.outputs.run == 'true'";

/** The steps after the gate step whose `if:` does not hold the gate's condition. */
export function ungatedAfterGate(steps: Step[]): Step[] {
  const gate = steps.findIndex((step) => step['id'] === 'gate');
  if (gate < 0) throw new Error('the job has no gate step');
  return steps.slice(gate + 1).filter((step) => !String(step['if'] ?? '').includes(GATED));
}

/** A bash like the runner's: Git Bash on Windows (never WSL's `bash.exe` of System32), `bash` elsewhere. */
function findBash(): string | null {
  const candidates =
    process.platform === 'win32' ? [join(process.env['ProgramFiles'] ?? 'C:\\Program Files', 'Git', 'bin', 'bash.exe')] : ['bash'];
  for (const bash of candidates) {
    if (process.platform === 'win32' && !existsSync(bash)) continue;
    const probe = spawnSync(bash, ['--noprofile', '--norc', '-c', "printf ok | tr a-z A-Z | sed 's/K/k/'"], { encoding: 'utf8' });
    if (probe.status === 0 && probe.stdout === 'Ok') return bash;
  }
  return null;
}
export const BASH = findBash();

export interface GateRun {
  run: string;
  warned: boolean;
  summary: string;
  stdout: string;
}

/** Runs the gate's script as GitHub Actions does (`bash --noprofile --norc -eo pipefail`) with RUN_DOCKER_TESTS = `value`. */
export function runGate(script: string, value: string): GateRun {
  if (BASH === null) throw new Error('no bash');
  const dir = mkdtempSync(join(tmpdir(), 'fb-docker-gate-'));
  try {
    const output = join(dir, 'output');
    const summary = join(dir, 'summary');
    writeFileSync(output, '');
    writeFileSync(summary, '');
    const result = spawnSync(BASH, ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script], {
      encoding: 'utf8',
      env: { ...process.env, RUN_DOCKER_TESTS: value, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary },
    });
    if (result.status !== 0) throw new Error(`the gate failed (${result.status}): ${result.stderr}`);
    return {
      run: readFileSync(output, 'utf8').trim(),
      warned: result.stdout.includes('::warning title=RUN_DOCKER_TESTS::'),
      summary: readFileSync(summary, 'utf8'),
      stdout: result.stdout,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The values of RUN_DOCKER_TESTS and what the gate makes of them: `run`, and whether it warns of an unknown value. */
export const GATE_CASES: Array<[value: string, run: boolean, warned: boolean]> = [
  ['true', true, false],
  ['TRUE', true, false],
  [' Yes\n', true, false],
  ['1', true, false],
  ['', false, false],
  ['false', false, false],
  ['0', false, false],
  ['No', false, false],
  ['t r u e', false, true],
  ['maybe', false, true],
  // A value that tries to inject a workflow command of its own: the warning shows a sanitised copy, on one line.
  ['true\n::error::injected', false, true],
];

/** Checks the gate's script of a docker job against `GATE_CASES`; the mismatches, empty when it maps them all. */
export function gateMismatches(steps: Step[]): string[] {
  const script = String(steps.find((step) => step['id'] === 'gate')?.['run']);
  return GATE_CASES.flatMap(([value, run, warned]) => {
    const got = runGate(script, value);
    const ok =
      got.run === `run=${run}` &&
      got.warned === warned &&
      !got.stdout.includes('::error') &&
      (run ? got.summary.includes('RUN_DOCKER_TESTS is true') : got.summary.includes('variable RUN_DOCKER_TESTS to true'));
    return ok ? [] : [`${JSON.stringify(value)}: ${JSON.stringify(got)}`];
  });
}

/** Where each CI file keeps the job of the docker-tagged tests: its first line and the first line of what follows. */
const DOCKER_TESTS_JOB: Record<string, { start: string; next: RegExp }> = {
  'github-actions': { start: '\n  docker:\n', next: /\n {2}[\w-]+:\n/ },
  'gitlab-ci': { start: '\ndocker-tests:\n', next: /\n[\w-]+:\n/ },
  'azure-pipelines': { start: '\n  - job: docker_tests\n', next: /\n {2}- job: / },
  circleci: { start: '\n  docker-tests:\n', next: /\n {2}[\w-]+:\n|\n\w/ },
  jenkins: { start: "\n    stage('Docker tests') {\n", next: /\n {4}stage\(|\n {2}\w/ },
  teamcity: { start: '\nobject Docker : BuildType({\n', next: /\nobject / },
};

/** Splits a CI file into the job of the docker-tagged tests ('' when it has none, as Bitbucket Pipelines) and the rest. */
export function splitDockerTestsJob(ci: string, content: string): { job: string; rest: string } {
  const marks = DOCKER_TESTS_JOB[ci];
  const at = marks ? content.indexOf(marks.start) : -1;
  if (!marks || at < 0) return { job: '', rest: content };
  const body = content.slice(at + marks.start.length);
  const length = body.search(marks.next);
  const end = length < 0 ? content.length : at + marks.start.length + length;
  return { job: content.slice(at, end), rest: content.slice(0, at) + content.slice(end) };
}
