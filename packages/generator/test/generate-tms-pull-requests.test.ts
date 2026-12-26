import { stripTypeScriptTypes } from 'node:module';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { applyRequiredDefaults, resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { readCombo } from '../../../harness/combo.mjs';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';

// Plan v5 (R-T780, R-T789): a run started by a pull request sends no results to Qase, Allure TestOps, ReportPortal or Azure Test
// Plans, in every CI system.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const COMBOS = { java: 'tms-testrail-junit6-single', typescript: 'ts-xray-single', python: 'py-9e-uv-reportportal-requests-single' } as const;
type Lang = keyof typeof COMBOS;
const VCS: Record<string, string> = { 'gitlab-ci': 'gitlab', 'bitbucket-pipelines': 'bitbucket' };
/** The command that runs the suite of a pull request, and the smoke suite of a Bitbucket step per browser. */
const TEST_RUN = /\.\/(mvnw|gradlew) .*(\btest\b|smoke)|test:smoke; fi|pytest -m smoke; fi/;
const NIGHTLY_OR_MANUAL = "(github.event_name == 'schedule' || github.event_name == 'workflow_dispatch')";

const catalogs = {} as Record<Lang, Catalog>;
beforeAll(async () => {
  for (const language of Object.keys(COMBOS) as Lang[]) catalogs[language] = await loadCatalogFromDir(join(ROOT, 'catalog', language));
});

function treeOf(language: Lang, ci: string, choices: Record<string, string[]>): FileTree {
  const { expect: _expect, ...rest } = readCombo(join(ROOT, 'harness', 'combos', `${COMBOS[language]}.json`)).selection as Selection & { expect?: unknown };
  const merged = { ...rest.choices, vcs: [VCS[ci] ?? 'github'], ci: [ci], ...choices };
  const selection = applyRequiredDefaults(catalogs[language], { ...rest, choices: merged } as Selection);
  return generate(resolve(catalogs[language], selection), fsTemplateSource(join(ROOT, 'templates', language)), { generatorVersion: '0.1.0' });
}
const text = (tree: FileTree, path: string): string => tree.get(path)!.content as string;
const flat = (value: string): string => value.replace(/\s+/g, ' ');

const builds: [string, Lang, Record<string, string[]>][] = [
  ['Java, Maven', 'java', {}],
  ['Java, Gradle', 'java', { buildtool: ['gradle'] }],
  ['TypeScript', 'typescript', { reports: ['allure-playwright'] }],
];
/** The shell condition that recognises a pull request, per CI system with one. */
const GUARDS = [
  ['gitlab-ci', '.gitlab-ci.yml', 'if [ "$CI_PIPELINE_SOURCE" = "merge_request_event" ]; then export QASE_MODE=off; fi'],
  ['bitbucket-pipelines', 'bitbucket-pipelines.yml', 'if [ -n "${BITBUCKET_PR_ID:-}" ]; then export QASE_MODE=off; fi'],
  ['azure-pipelines', 'azure-pipelines.yml', 'if [ "$BUILD_REASON" = "PullRequest" ]; then export QASE_MODE=off; fi'],
  ['jenkins', 'Jenkinsfile', 'if [ -n "${CHANGE_ID:-}" ]; then export QASE_MODE=off; fi'],
] as const;

describe.each(builds)('%s: a pull request sends nothing (plan v5)', (_name, language, build) => {
  interface Job { env?: Record<string, string>; steps: { name?: string; if?: string; env?: Record<string, string>; run?: string }[] }
  const githubJob = (tms: string): Job =>
    (parse(text(treeOf(language, 'github-actions', { ...build, tms: [tms] }), '.github/workflows/tests.yml')) as { jobs: { tests: Job } }).jobs.tests;

  it('GitHub Actions, Qase: mode and token only on the nightly and manual runs', () => {
    const env = githubJob('qase').steps.find(({ name }) => name?.startsWith('Run the'))!.env!;
    expect(env['QASE_MODE']).toBe(`\${{ ${NIGHTLY_OR_MANUAL} && secrets.QASE_TESTOPS_API_TOKEN != '' && 'testops' || 'off' }}`);
    expect(env['QASE_TESTOPS_API_TOKEN']).toBe(`\${{ ${NIGHTLY_OR_MANUAL} && secrets.QASE_TESTOPS_API_TOKEN || '' }}`);
  });

  it('GitHub Actions, Allure TestOps: allurectl and the token only on the nightly and manual runs', () => {
    const job = githubJob('allure-testops');
    expect(job.env!['HAS_ALLURE_TOKEN']).toBe(`\${{ ${NIGHTLY_OR_MANUAL} && secrets.ALLURE_TOKEN != '' }}`);
    expect(job.steps.find(({ name }) => name === 'Install allurectl')!.if).toBe("env.HAS_ALLURE_TOKEN == 'true'");
    const run = job.steps.find(({ name }) => name?.startsWith('Run the'))!;
    expect(run.env!['ALLURE_TOKEN']).toBe("${{ env.HAS_ALLURE_TOKEN == 'true' && secrets.ALLURE_TOKEN || '' }}");
    expect(run.run).toMatch(/env\.HAS_ALLURE_TOKEN == 'true' && 'allurectl watch|if \[ -n "\$ALLURE_TOKEN" \]; then allurectl watch/);
  });

  it.each(GUARDS)('%s, Qase: switched off before the tests of a pull request', (ci, file, guard) => {
    const lines = text(treeOf(language, ci, { ...build, tms: ['qase'] }), file).split('\n').filter((line) => !/^\s*(#|\/\/)/.test(line));
    const first = lines.findIndex((line) => TEST_RUN.test(line));
    const at = lines.findIndex((line) => line.includes(guard));
    expect(first).toBeGreaterThan(-1);
    expect(at).toBeGreaterThan(-1);
    // Jenkins: every sh step is its own shell, so the guard stands in the step that runs the tests.
    if (ci === 'jenkins') expect(lines[at]).toMatch(TEST_RUN);
    else expect(at).toBeLessThan(first);
    // Azure Pipelines: a script step is its own shell too.
    if (ci === 'azure-pipelines') {
      const steps: string[] = [];
      const collect = (node: unknown): void => {
        if (typeof node !== 'object' || node === null) return;
        for (const [key, value] of Object.entries(node)) if (typeof value === 'string' && (key === 'bash' || key === 'script')) steps.push(value); else collect(value);
      };
      collect(parse(lines.join('\n')));
      expect(steps.find((step) => TEST_RUN.test(step))).toContain(guard);
    }
    if (file.endsWith('.yml')) expect(() => parse(lines.join('\n'))).not.toThrow();
  });

  it('CircleCI, Qase: off for a push, on for the nightly run and on request', () => {
    const config = parse(text(treeOf(language, 'circleci', { ...build, tms: ['qase'] }), '.circleci/config.yml')) as {
      parameters: Record<string, unknown>;
      jobs: { tests: { parameters: Record<string, unknown>; steps: (string | { run?: { command: string } })[] } };
      workflows: Record<string, { jobs: (string | { tests?: Record<string, unknown> })[] }>;
    };
    expect(config.parameters['qase']).toMatchObject({ type: 'enum', enum: ['off', 'on'], default: 'off' });
    expect(config.jobs.tests.parameters['qase']).toEqual({ type: 'string' });
    const commands = config.jobs.tests.steps.flatMap((step) => (typeof step === 'object' && step.run ? [step.run.command] : []));
    const run = commands.find((command) => TEST_RUN.test(command))!;
    expect(run.split('\n')[0]).toBe('if [ "<< parameters.qase >>" != "on" ]; then export QASE_MODE=off; fi');
    const qaseOf = (name: string): unknown =>
      config.workflows[name]!.jobs.flatMap((job) => (typeof job === 'object' && job.tests ? [job.tests['qase']] : []))[0];
    expect(qaseOf('tests')).toBe('<< pipeline.parameters.qase >>');
    expect(qaseOf(language === 'java' ? 'nightly-regression' : 'nightly-full')).toBe('on');
  });

  it('TeamCity, Qase: off by default in the build of every commit, not in the nightly one', () => {
    const settings = text(treeOf(language, 'teamcity', { ...build, tms: ['qase'] }), '.teamcity/settings.kts');
    const [, tests, nightly] = settings.split(/^object (?:Tests|Nightly\w+) : BuildType/m);
    expect(tests).toMatch(/select\("env\.QASE_MODE", "off", .*options = listOf\("off", "testops"\)\)/);
    expect(nightly).not.toContain('QASE_MODE');
  });

  it('the README names the rule, and no other system gets the lines', () => {
    for (const ci of ['github-actions', 'circleci', 'teamcity', ...GUARDS.map(([id]) => id)]) {
      for (const tms of ['qase', 'allure-testops']) {
        const readme = flat(text(treeOf(language, ci, { ...build, tms: [tms] }), 'README.md'));
        expect(readme, `${ci}, ${tms}`).toMatch(/never for a pull request|results of a pull request are never sent/);
      }
      const plain = treeOf(language, ci, { ...build, tms: [] });
      for (const [path, file] of plain) if (!path.endsWith('.md')) expect(String(file.content), `${ci}: ${path}`).not.toMatch(/QASE_MODE/);
    }
  });
});

const jenkinsBuilds: [string, Lang, Record<string, string[]>, number][] = [
  ['Java, Maven', 'java', {}, 2],
  ['Java, Gradle', 'java', { buildtool: ['gradle'] }, 2],
  ['Java, a stage per browser', 'java', { browsers: ['firefox', 'webkit'] }, 2],
  ['TypeScript', 'typescript', {}, 2],
];
it.each(jenkinsBuilds)('Jenkins, non-functional checks, %s: every step that runs tests switches Qase off', (_name, language, build, count) => {
  // "Build Now" on the job of a pull request starts the Non-functional stage with CHANGE_ID set.
  const web: Record<string, string[]> = language === 'java' ? { web: ['playwright'] } : {};
  const jenkinsfile = (tms: string[]): string => text(treeOf(language, 'jenkins', { ...web, ...build, nonfunctional: ['axe-playwright'], tms }), 'Jenkinsfile');
  const runs = jenkinsfile(['qase']).split('\n').filter((line) => /^\s*sh '.*(\btest\b|test:)/.test(line) && !line.includes('process.versions'));
  expect(runs.some((line) => line.includes('a11y'))).toBe(true);
  expect(runs).toHaveLength(count);
  for (const line of runs) expect(line).toContain(`sh '${GUARDS[3][2]}; `);
  expect(jenkinsfile([])).not.toContain('QASE_MODE');
});

it.each([['qase', false], ['allure-testops', false], ['testrail', true]] as const)('Java README, %s: "call the command after the tests" is said: %s', (tms, said) => {
  const readme = flat(text(treeOf('java', 'gitlab-ci', { tms: [tms] }), 'README.md'));
  expect(readme.includes('call the command shown in "Test management" after the tests')).toBe(said);
});

it('Bitbucket, a step per browser: every pull request step switches Qase off', () => {
  const tree = treeOf('java', 'bitbucket-pipelines', { tms: ['qase'], web: ['playwright'], browsers: ['firefox', 'webkit'] });
  const config = parse(text(tree, 'bitbucket-pipelines.yml')) as { pipelines: { 'pull-requests': { '**': { parallel: { step: { name: string; script: string[] } }[] }[] } } };
  const steps = config.pipelines['pull-requests']['**'][0]!.parallel.map(({ step }) => step).filter(({ name }) => name.startsWith('Tests ('));
  expect(steps).toHaveLength(2);
  for (const { script } of steps) expect(script.findIndex((line) => line.includes('export QASE_MODE=off'))).toBe(script.length - 2);
});

interface Service { choice: Record<string, string[]>; off: string; param: string; team: RegExp }
const SERVICES = {
  qase: { choice: { tms: ['qase'], reports: [] }, off: 'QASE_MODE=off', param: 'qase', team: /select\("env\.QASE_MODE", "off", .*options = listOf\("off", "testops"\)\)/ },
  reportportal: { choice: { reports: ['reportportal'], tms: [] }, off: 'RP_ENABLE=false', param: 'reportportal', team: /select\("env\.RP_ENABLE", "false", .*options = listOf\("false", "true"\)\)/ },
  'azure-test-plans': { choice: { tms: ['azure-test-plans'], reports: [] }, off: 'AZURE_TEST_PLAN_ID=none', param: 'test_plans', team: /text\("env\.AZURE_TEST_PLAN_ID", "none", .*allowEmpty = false\)/ },
} satisfies Record<string, Service>;
const SERVICE_CASES: [Lang, keyof typeof SERVICES][] = [
  ['java', 'reportportal'],
  ['typescript', 'reportportal'],
  ['typescript', 'azure-test-plans'],
  ['python', 'reportportal'],
  ['python', 'qase'],
];

describe.each(SERVICE_CASES)('%s, %s: a pull request sends nothing outside GitHub Actions (R-T789, R-P883, R-J665)', (language, name) => {
  const { choice, off, param, team } = SERVICES[name];

  it.each(GUARDS)('%s: switched off before the tests of a pull request', (ci, file, qaseGuard) => {
    const guard = qaseGuard.replace('QASE_MODE=off', off);
    const lines = text(treeOf(language, ci, choice), file).split('\n').filter((line) => !/^\s*(#|\/\/)/.test(line));
    const runs = lines.flatMap((line, index) => (TEST_RUN.test(line) ? [index] : []));
    expect(runs.length).toBeGreaterThan(0);
    const at = lines.findIndex((line) => line.includes(guard));
    expect(at).toBeGreaterThan(-1);
    if (ci === 'jenkins') for (const run of runs) expect(lines[run]).toContain(`sh '${guard}; `);
    else expect(at).toBeLessThan(runs[0]!);
    if (file.endsWith('.yml')) expect(() => parse(lines.join('\n'))).not.toThrow();
  });

  it('CircleCI: off for a push, on for the nightly run and on request', () => {
    const source = text(treeOf(language, 'circleci', choice), '.circleci/config.yml');
    const config = parse(source) as { parameters: Record<string, unknown>; jobs: { tests: { parameters: Record<string, unknown> } }; workflows: Record<string, { jobs: (string | { tests?: Record<string, unknown> })[] }> };
    expect(config.parameters[param]).toMatchObject({ type: 'enum', enum: ['off', 'on'], default: 'off' });
    expect(config.jobs.tests.parameters[param]).toEqual({ type: 'string' });
    const lines = source.split('\n');
    const guard = lines.findIndex((line) => line.trim() === `if [ "<< parameters.${param} >>" != "on" ]; then export ${off}; fi`);
    expect(guard).toBeGreaterThan(-1);
    expect(lines[guard + 1]).toMatch(TEST_RUN);
    const values = Object.values(config.workflows).flatMap(({ jobs }) => jobs.flatMap((job) => (typeof job === 'object' && job.tests ? [job.tests[param]] : [])));
    expect(values).toEqual([`<< pipeline.parameters.${param} >>`, 'on']);
  });

  it('TeamCity: off by default in the build of every commit, not in the nightly one', () => {
    const [, tests, nightly] = text(treeOf(language, 'teamcity', choice), '.teamcity/settings.kts').split(/^object (?:Tests|Nightly\w+) : BuildType/m);
    expect(tests).toMatch(team);
    expect(nightly).not.toContain(off.split('=')[0]);
  });

  it('the README names the rule, and a project without the service has none of the lines', () => {
    for (const ci of ['circleci', 'teamcity', ...GUARDS.map(([id]) => id)]) {
      const readme = flat(text(treeOf(language, ci, choice), 'README.md'));
      if (!(ci === 'azure-pipelines' && name === 'azure-test-plans')) expect(readme, ci).toContain('The results of a pull request are never sent');
      expect(readme.includes('CI builds every push, so there only the nightly run sends') || readme.includes('TeamCity builds every push, so there only the nightly run sends'), ci).toBe(ci === 'circleci' || ci === 'teamcity');
      const plain = treeOf(language, ci, { tms: [], reports: [] });
      for (const [, file, ] of GUARDS) if (plain.has(file)) expect(text(plain, file), ci).not.toMatch(/QASE_MODE|RP_ENABLE|AZURE_TEST_PLAN_ID/);
    }
  });
});

it('Python: the property run has the guard in every step of its own', () => {
  const choice = { tms: ['qase'], reports: ['reportportal'], api: ['requests', 'schemathesis'] };
  const both = 'QASE_MODE=off RP_ENABLE=false';
  for (const [ci, file, qaseGuard] of GUARDS.filter(([id]) => id === 'jenkins' || id === 'azure-pipelines')) {
    const source = text(treeOf('python', ci, choice), file);
    expect(source).toContain('pytest -m property');
    expect(source.split(qaseGuard.replace('QASE_MODE=off', both)).length - 1, ci).toBe(2);
  }
  expect(text(treeOf('python', 'circleci', choice), '.circleci/config.yml').split('then export RP_ENABLE=false; fi').length - 1).toBe(2);
});

it.each([['none', ''], ['NONE', ''], ['', '42'], ['7', '7']])('TypeScript: AZURE_TEST_PLAN_ID "%s" with the plan 42 in the settings file gives "%s"', (value, expected) => {
  // The rule of the generated src/config/env.ts itself: "none" beats the file, a blank variable does not (.env.example has one).
  for (const config of ['node-config', 'convict']) {
    const source = text(treeOf('typescript', 'jenkins', { tms: ['azure-test-plans'], config: [config] }), 'src/config/env.ts');
    const reader = /^function read\([\s\S]*?^}/m.exec(source)![0];
    const plan = /planId: (.*),\n/.exec(source)![1]!;
    const run = new Function('process', 'fileSetting', `${stripTypeScriptTypes(reader)}; return ${plan};`) as (process: unknown, fileSetting: (key: string) => string) => string;
    expect(run({ env: { AZURE_TEST_PLAN_ID: value } }, (key) => (key === 'azureTestPlanId' ? '42' : '')), config).toBe(expected);
  }
});

it('TypeScript: the CI files keep the single quotes Prettier wants, so format:check of a new project passes', () => {
  for (const [ci, file] of [['gitlab-ci', '.gitlab-ci.yml'], ['circleci', '.circleci/config.yml']] as const) {
    const source = text(treeOf('typescript', ci, { tms: ['qase'], reports: ['reportportal'], db: ['postgresql'], infrastructure: ['docker'] }), file);
    // A double-quoted scalar without a quote or an escape inside; block scalars (shell lines) are not scalars of their own.
    const lines = source.split('\n').filter((line) => /^\s*(- )?[\w-]+: ("[^"'\\]*"|\[.*"[^"'\\]*".*\])$/.test(line));
    expect(lines, file).toEqual([]);
  }
});

it('TeamCity: the README warns about a nightly build started by hand on the branch of a pull request', () => {
  for (const [language, service] of [...SERVICE_CASES, ['java', 'qase'], ['typescript', 'qase']] as [Lang, keyof typeof SERVICES][]) {
    const readme = (ci: string): string => flat(text(treeOf(language, ci, SERVICES[service].choice), 'README.md'));
    expect(readme('teamcity'), `${language}, ${service}`).toMatch(/always use the variables of the project(, so|:) start them by hand only on the default branch/);
    expect(readme('circleci'), `${language}, ${service}`).not.toContain('start them by hand only on the default branch');
  }
});

it('Azure Pipelines, TypeScript: the non-functional job has no token, so it never names a test plan', () => {
  const source = text(treeOf('typescript', 'azure-pipelines', { tms: ['azure-test-plans'], nonfunctional: ['axe-playwright'] }), 'azure-pipelines.yml');
  const steps = source.split(/\n {6}- /).filter((step) => step.includes('displayName: Run the non-functional checks'));
  expect(steps).toHaveLength(1);
  expect(steps[0]).toContain('export AZURE_TEST_PLAN_ID=none\n');
});
