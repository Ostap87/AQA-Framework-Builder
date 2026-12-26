import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { defaultSelection, evaluate, resolve } from '@fb/engine';
import type { Catalog, ProjectInfo, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import type { TemplateSource } from '../src/template-source.ts';
import { BASH, gateMismatches, ungatedAfterGate } from './fixtures/docker-gate.ts';

const TEMPLATES = join(import.meta.dirname, '../../../templates/java');
const META = { generatorVersion: '0.1.0' };

const project: ProjectInfo = {
  name: 'Demo Tests',
  artifactId: 'demo-tests',
  groupId: 'com.example',
  basePackage: 'com.example.demo',
  version: '0.1.0-SNAPSHOT',
  description: 'Automated tests for the demo product',
  environments: ['dev', 'stage'],
  includeExamples: true,
};

function fsSource(root: string): TemplateSource {
  return {
    list(folder) {
      const dir = join(root, folder);
      if (!existsSync(dir)) return [];
      return (readdirSync(dir, { recursive: true }) as string[])
        .filter((name) => statSync(join(dir, name)).isFile())
        .map((name) => `${folder}/${name.split(sep).join('/')}`)
        .sort();
    },
    read(path) {
      return readFileSync(join(root, path), 'utf8');
    },
  };
}

let catalog: Catalog;
let templates: TemplateSource;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(import.meta.dirname, '../../../catalog/java'));
  templates = fsSource(TEMPLATES);
});

function selectionOf(choices: Record<string, string[]>, structure: 'single' | 'multi' = 'single'): Selection {
  const base = defaultSelection(catalog, project);
  return { ...base, structure, choices: { ...base.choices, ...choices } };
}
const treeOf = (choices: Record<string, string[]> = {}, structure: 'single' | 'multi' = 'single'): FileTree =>
  generate(resolve(catalog, selectionOf(choices, structure)), templates, META);
const stateOf = (choices: Record<string, string[]>, id: string) => evaluate(catalog, selectionOf(choices))[id];
const text = (tree: FileTree, path: string): string => {
  const entry = tree.get(path);
  if (!entry) throw new Error(`missing ${path}; have:\n${[...tree.keys()].join('\n')}`);
  if (typeof entry.content !== 'string') throw new Error(`${path} is binary`);
  return entry.content;
};

type Yaml = Record<string, any>;
const yamlOf = (tree: FileTree, path: string): Yaml => parse(text(tree, path), { merge: true }) as Yaml;

const CI_FILES: Record<string, string> = {
  'github-actions': '.github/workflows/tests.yml',
  jenkins: 'Jenkinsfile',
  'gitlab-ci': '.gitlab-ci.yml',
  'azure-pipelines': 'azure-pipelines.yml',
  'bitbucket-pipelines': 'bitbucket-pipelines.yml',
  teamcity: '.teamcity/settings.kts',
  circleci: '.circleci/config.yml',
};
const VCS_FOR: Record<string, string> = {
  'gitlab-ci': 'gitlab',
  'azure-pipelines': 'azure-repos',
  'bitbucket-pipelines': 'bitbucket',
  teamcity: 'github',
  circleci: 'github',
};
const QUALITY = ['checkstyle', 'sonar'];

describe('CI systems (plan 3e2)', () => {
  it('offers seven CI systems in the multi-select CI step', () => {
    const ids = catalog.options.filter((o) => o.step === 'ci').map((o) => o.id).sort();
    expect(ids).toEqual(Object.keys(CI_FILES).sort());
  });

  it.each(Object.entries(VCS_FOR))('%s writes only its own file and parses', (ci, vcs) => {
    const tree = treeOf({ vcs: [vcs], ci: [ci], quality: QUALITY });
    for (const [other, path] of Object.entries(CI_FILES)) expect(tree.has(path), path).toBe(other === ci);
    if (ci !== 'teamcity') expect(yamlOf(tree, CI_FILES[ci]!)).toBeTypeOf('object');
    const readme = text(tree, 'README.md');
    expect(readme).toContain('## Continuous integration');
    expect(readme).toContain(CI_FILES[ci]!.replace(/^\.teamcity\/.*/, '.teamcity/settings.kts'));
  });

  it('ties each hosted CI to the hosts it supports, with the VCS step as the fix', () => {
    expect(stateOf({ vcs: ['github'] }, 'gitlab-ci')).toMatchObject({ state: 'disabled', reasons: [{ fixStep: 'vcs' }] });
    expect(stateOf({ vcs: ['gitlab'] }, 'gitlab-ci')?.state).not.toBe('disabled');
    expect(stateOf({ vcs: ['gitlab'] }, 'azure-pipelines')?.state).toBe('disabled');
    for (const vcs of ['github', 'bitbucket', 'azure-repos']) expect(stateOf({ vcs: [vcs] }, 'azure-pipelines')?.state).not.toBe('disabled');
    expect(stateOf({ vcs: ['github'] }, 'bitbucket-pipelines')?.state).toBe('disabled');
    expect(stateOf({ vcs: ['azure-repos'] }, 'circleci')?.state).toBe('disabled');
    for (const vcs of ['github', 'gitlab', 'bitbucket', 'azure-repos']) expect(stateOf({ vcs: [vcs] }, 'teamcity')?.state).not.toBe('disabled');
  });

  it('GitLab CI: merge request, schedule and manual pipelines with the suite and environment variables', () => {
    const tree = treeOf({ vcs: ['gitlab'], ci: ['gitlab-ci'], quality: QUALITY });
    const ci = yamlOf(tree, '.gitlab-ci.yml');
    expect(ci['variables']['TEST_ENV']).toMatchObject({ value: 'dev', options: ['dev', 'stage'] });
    expect(ci['default']['image']).toBe('cimg/openjdk:21.0-browsers');
    expect(ci['tests']['artifacts']['reports']['junit']).toContain('**/target/surefire-reports/TEST-*.xml');
    expect(Object.keys(ci)).toEqual(expect.arrayContaining(['tests', 'quality', 'sonar']));
    expect(ci['sonar']['variables']['GIT_DEPTH']).toBe('0');
    expect(JSON.stringify(ci['sonar']['rules'])).toContain('$SONAR_TOKEN');
  });

  it('uses the image without browsers when nothing drives a browser', () => {
    const tree = treeOf({ vcs: ['gitlab'], ci: ['gitlab-ci'], web: [], mobile: [], desktop: [] });
    expect(yamlOf(tree, '.gitlab-ci.yml')['default']['image']).toBe('cimg/openjdk:21.0');
  });

  it('Azure Pipelines: pull request and nightly triggers, parameters, test results and Sonar', () => {
    const tree = treeOf({ vcs: ['azure-repos'], ci: ['azure-pipelines'], quality: QUALITY });
    const ci = yamlOf(tree, 'azure-pipelines.yml');
    expect(ci['trigger']).toBe('none');
    expect(ci['schedules'][0]).toMatchObject({ cron: '0 2 * * *', always: true });
    expect(ci['parameters'].map((p: Yaml) => p['name'])).toEqual(['env', 'suite']);
    const jobs = ci['jobs'].map((j: Yaml) => j['job']);
    expect(jobs).toEqual(['tests', 'quality', 'sonar', 'docker']);
    const tasks = ci['jobs'][0]['steps'].map((s: Yaml) => s['task']).filter(Boolean);
    expect(tasks).toEqual(['JavaToolInstaller@0', 'Cache@2', 'PublishTestResults@2', 'CopyFiles@2', 'PublishPipelineArtifact@1']);
    expect(ci['jobs'][2]['steps'][0]).toEqual({ checkout: 'self', fetchDepth: 0 });
    expect(text(tree, 'azure-pipelines.yml')).not.toContain('AzureTestPlan');
  });

  it('Bitbucket Pipelines: parallel pull request steps and two custom pipelines', () => {
    const tree = treeOf({ vcs: ['bitbucket'], ci: ['bitbucket-pipelines'], quality: QUALITY });
    const ci = yamlOf(tree, 'bitbucket-pipelines.yml');
    expect(ci['image']).toEqual({ name: 'cimg/openjdk:21.0-browsers', 'run-as-user': 1001 });
    const parallel = ci['pipelines']['pull-requests']['**'][0]['parallel'];
    expect(parallel.map((s: Yaml) => s['step']['name'])).toEqual(['Tests', 'Code checks', 'Sonar']);
    expect(Object.keys(ci['pipelines']['custom'])).toEqual(['run-tests', 'nightly-regression', 'docker']);
    const nightly = ci['pipelines']['custom']['nightly-regression'][0]['step'];
    expect(nightly['script'].at(-1)).toBe('./mvnw -B test -Pregression -Denv=dev');
    expect(nightly['artifacts']).toContain('**/target/surefire-reports/**');
  });

  it('TeamCity: Kotlin DSL with tests, nightly regression, code checks and Sonar build types', () => {
    const kts = text(treeOf({ vcs: ['github'], ci: ['teamcity'], quality: QUALITY }), '.teamcity/settings.kts');
    expect(kts).toContain('version = "2026.03"');
    for (const type of ['Tests', 'NightlyRegression', 'CodeChecks', 'Sonar']) expect(kts).toContain(`buildType(${type})`);
    expect(kts).toContain('options = listOf("dev", "stage")');
    expect(kts).not.toMatch(/\$\{(?!'\$'\})/);
    const plain = text(treeOf({ vcs: ['github'], ci: ['teamcity'], quality: [] }), '.teamcity/settings.kts');
    expect(plain).not.toContain('Sonar');
    expect(plain).not.toContain('CodeChecks');
  });

  it('CircleCI: push and scheduled workflows with pipeline parameters and the Maven cache', () => {
    const tree = treeOf({ vcs: ['github'], ci: ['circleci'], quality: QUALITY });
    const ci = yamlOf(tree, '.circleci/config.yml');
    expect(ci['version']).toBe(2.1);
    expect(ci['parameters']['env']).toMatchObject({ enum: ['dev', 'stage'], default: 'dev' });
    expect(ci['commands']['prepare']['steps'][1]['restore_cache']['keys'][0]).toBe('maven-v1-{{ checksum "pom.xml" }}');
    expect(ci['workflows']['tests']['jobs']).toEqual([
      { tests: { suite: '<< pipeline.parameters.suite >>', env: '<< pipeline.parameters.env >>' } },
      'quality',
      'sonar',
    ]);
    expect(ci['parameters']['nightly']).toEqual({ type: 'boolean', default: false });
    expect(ci['workflows']['tests']['when']).toEqual({ not: '<< pipeline.parameters.nightly >>' });
    expect(ci['workflows']['nightly-regression']['when']).toBe('<< pipeline.parameters.nightly >>');
    expect(ci['workflows']['nightly-regression']['jobs']).toEqual([{ tests: { suite: 'regression', env: 'dev' } }, 'docker']);
    expect(tree.get('.circleci/config.yml')).not.toContain('trigger_source');
  });
});

describe('CI hardening: checkout token and report retention', () => {
  it('GitHub Actions checks out without persisting the token and keeps artifacts 7 days in every job; Jenkins drops archived files after 7 days', () => {
    const tree = treeOf({ ci: ['github-actions', 'jenkins'], quality: ['checkstyle', 'sonar', 'gitleaks'], reports: ['allure'], nonfunctional: ['gatling'], infrastructure: ['docker', 'hashicorp-vault'] });
    const jobs = yamlOf(tree, CI_FILES['github-actions']!)['jobs'] as Record<string, Yaml>;
    expect(Object.keys(jobs)).toEqual(['tests', 'quality', 'sonar', 'secrets', 'nonfunctional', 'docker']);
    const steps: Yaml[] = Object.values(jobs).flatMap((job) => job['steps']);
    const checkouts = steps.filter((s) => String(s['uses']).startsWith('actions/checkout@'));
    const uploads = steps.filter((s) => String(s['uses']).startsWith('actions/upload-artifact@'));
    expect(checkouts).toHaveLength(6);
    expect(uploads.map((s) => s['with']['name'])).toEqual(['allure-results', 'test-logs', 'nonfunctional-reports', 'docker-test-logs']);
    for (const step of checkouts) expect(step['with']['persist-credentials']).toBe(false);
    for (const step of uploads) expect(step['with']['retention-days']).toBe(7);
    expect(text(tree, 'Jenkinsfile')).toContain("buildDiscarder(logRotator(numToKeepStr: '30', artifactDaysToKeepStr: '7'))");
  });
});

describe('the docker job of GitHub Actions (F2)', () => {
  const dockerJob = (choices: Record<string, string[]>) => {
    const tree = treeOf({ ci: ['github-actions'], ...choices });
    return { job: (yamlOf(tree, CI_FILES['github-actions']!)['jobs'] as Record<string, Yaml>)['docker'] as Yaml, readme: text(tree, 'README.md') };
  };
  const runs = (job: Yaml): string[] => job['steps'].map((s: Yaml) => s['run']).filter(Boolean);
  const MAVEN_DOCKER = "./mvnw -B test -Pdocker -Denv=${{ inputs.env || 'dev' }}";

  it('exists only with Docker features: nightly and manual, compose and image checks, the docker tests behind RUN_DOCKER_TESTS', () => {
    const none = dockerJob({ infrastructure: [] });
    expect(none.job).toBeUndefined();
    expect(none.readme).not.toContain('RUN_DOCKER_TESTS');

    const both = dockerJob({ infrastructure: ['docker', 'hashicorp-vault'] });
    expect(both.job['if']).toBe("github.event_name != 'pull_request'");
    expect(runs(both.job)).toEqual(
      expect.arrayContaining(['docker compose config -q', 'docker build -t demo-tests:ci .', MAVEN_DOCKER]),
    );
    expect(both.job['steps'].find((s: Yaml) => s['id'] === 'gate')['env']).toEqual({ RUN_DOCKER_TESTS: '${{ vars.RUN_DOCKER_TESTS }}' });
    expect(both.job['steps'].find((s: Yaml) => s['run'] === MAVEN_DOCKER)['if']).toBe("steps.gate.outputs.run == 'true'");
    expect(both.readme).toContain('The `docker` job runs nightly and on manual runs, not on pull requests.');

    expect(runs(dockerJob({ infrastructure: ['docker'] }).job)).toEqual(['docker compose config -q', 'docker build -t demo-tests:ci .']);
    const testsOnly = runs(dockerJob({ infrastructure: ['hashicorp-vault'] }).job);
    expect(testsOnly).not.toContain('docker compose config -q');
    expect(testsOnly).toContain(MAVEN_DOCKER);
    expect(runs(dockerJob({ buildtool: ['gradle'], infrastructure: ['hashicorp-vault'] }).job)).toContain("./gradlew test -Pdocker -Denv=${{ inputs.env || 'dev' }}");

    const toxiproxy = 'the CI configuration runs the profiles in a separate nightly job, except `docker`';
    expect(dockerJob({ nonfunctional: ['toxiproxy'] }).readme).toContain(
      `${toxiproxy}: the scheduled and manual \`docker\` job of GitHub Actions runs it only when the repository or organisation variable \`RUN_DOCKER_TESTS\` is true, 1 or yes, and otherwise the CI runs none of the \`docker\` tests.`,
    );
    expect(text(treeOf({ ci: ['jenkins'], nonfunctional: ['toxiproxy'] }), 'README.md')).toContain(
      `${toxiproxy}: the CI runs the \`docker\` tests on their own, never for a pull request, and only when the variable \`RUN_DOCKER_TESTS\` is true, 1 or yes`,
    );
    expect(text(treeOf({ ci: ['bitbucket-pipelines'], vcs: ['bitbucket'], nonfunctional: ['toxiproxy'] }), 'README.md')).toContain(`${toxiproxy}, which the CI does not run.`);
  });

  it('runs no step after the gate unless the gate says so, within 30 minutes', () => {
    const variants: Record<string, string[]>[] = [{ infrastructure: ['docker', 'hashicorp-vault'] }, { web: ['playwright'], nonfunctional: ['toxiproxy'] }];
    for (const choices of variants) {
      const job = dockerJob(choices).job;
      expect(job['timeout-minutes']).toBe(30);
      expect(ungatedAfterGate(job['steps'])).toEqual([]);
    }
  });

  it('keeps the token read-only: contents read at the top and in the docker job, no id-token, no secrets in the docker job', () => {
    const variants: Record<string, string[]>[] = [
      { infrastructure: ['docker', 'hashicorp-vault'] },
      { web: ['playwright'], nonfunctional: ['toxiproxy'], reports: ['allure'] },
    ];
    for (const choices of variants) {
      const tree = treeOf({ ci: ['github-actions'], ...choices });
      const source = text(tree, CI_FILES['github-actions']!);
      const workflow = yamlOf(tree, CI_FILES['github-actions']!);
      const jobs = workflow['jobs'] as Record<string, Yaml>;
      expect(workflow['permissions']).toEqual({ contents: 'read' });
      expect(jobs['docker']!['permissions']).toEqual({ contents: 'read' });
      for (const [name, job] of Object.entries(jobs)) expect([undefined, {}, { contents: 'read' }], name).toContainEqual(job['permissions']);
      expect(source).not.toMatch(/id-token/);
      expect(JSON.stringify(jobs['docker'])).not.toMatch(/secrets\./);
    }
  });

  it.skipIf(BASH === null)('maps RUN_DOCKER_TESTS like the visual baselines variable: true, 1, yes in any case, trimmed at the ends', () => {
    expect(gateMismatches(dockerJob({ infrastructure: ['hashicorp-vault'] }).job['steps'])).toEqual([]);
  });

  it('has no gate and no test step without docker-tagged tests (no examples, Cucumber): only the compose and image checks', () => {
    const withoutExamples = (choices: Record<string, string[]>) => {
      const selection = selectionOf({ ci: ['github-actions'], ...choices });
      const tree = generate(resolve(catalog, { ...selection, project: { ...project, includeExamples: false } }), templates, META);
      return { job: (yamlOf(tree, CI_FILES['github-actions']!)['jobs'] as Record<string, Yaml>)['docker'] as Yaml, readme: text(tree, 'README.md') };
    };
    const noExamples = withoutExamples({ infrastructure: ['docker', 'hashicorp-vault'] });
    expect(runs(noExamples.job)).toEqual(['docker compose config -q', 'docker build -t demo-tests:ci .']);
    expect(noExamples.readme).not.toContain('RUN_DOCKER_TESTS');
    expect(JSON.stringify(noExamples.job)).not.toContain('RUN_DOCKER_TESTS');
    expect(withoutExamples({ infrastructure: ['hashicorp-vault'] }).job).toBeUndefined();

    const cucumber = dockerJob({ approach: ['cucumber'], infrastructure: ['docker', 'hashicorp-vault'] });
    expect(runs(cucumber.job)).toEqual(['docker compose config -q', 'docker build -t demo-tests:ci .']);
    expect(dockerJob({ approach: ['cucumber'], infrastructure: ['hashicorp-vault'] }).job).toBeUndefined();
  });
});

describe('Sonar (plan 3e2)', () => {
  it('declares the scanner in the root build without executions', () => {
    const pom = text(treeOf({ quality: ['sonar'] }), 'pom.xml');
    expect(pom).toMatch(/<artifactId>sonar-maven-plugin<\/artifactId>\s*<version>\$\{sonar-maven-plugin.version\}<\/version>/);
    expect(pom).toContain('<sonar-maven-plugin.version>5.9.0.7382</sonar-maven-plugin.version>');
    expect(pom.slice(pom.indexOf('sonar-maven-plugin</artifactId>'))).not.toMatch(/^[^]*?<executions>[^]*?<\/plugin>/);
    expect(text(treeOf({ quality: [] }), 'pom.xml')).not.toContain('sonar');
  });

  it('adds a sonar job to GitHub Actions and a stage to Jenkins that skip without a token', () => {
    const tree = treeOf({ ci: ['github-actions', 'jenkins'], quality: ['sonar'] });
    const gha = yamlOf(tree, '.github/workflows/tests.yml');
    expect(gha['jobs']['sonar']['if']).toBe("github.event_name != 'schedule'");
    const sonar = gha['jobs']['sonar'];
    expect(sonar['env']).toMatchObject({ HAS_SONAR_TOKEN: "${{ secrets.SONAR_TOKEN != '' }}" });
    expect(sonar['env']).not.toHaveProperty('SONAR_TOKEN');
    for (const step of sonar['steps'].slice(1)) expect(step['if']).toBe("env.HAS_SONAR_TOKEN == 'true'");
    // FU-4: the token reaches the analysis step alone.
    const withToken = sonar['steps'].filter((s: Yaml) => JSON.stringify(s).includes('secrets.SONAR_TOKEN }}'));
    expect(withToken.map((s: Yaml) => s['name'])).toEqual(['Run the Sonar analysis']);
    expect(withToken[0]['env']).toEqual({ SONAR_TOKEN: '${{ secrets.SONAR_TOKEN }}' });
    expect(gha['jobs']['quality']).toBeUndefined();
    const jenkins = text(tree, 'Jenkinsfile');
    expect(jenkins).toContain("stage('Sonar')");
    expect(jenkins).toContain('expression { env.SONAR_CREDENTIALS_ID }');
    // FU-5: a pull request build, possibly from a fork, never binds the token.
    const sonarStage = jenkins.slice(jenkins.indexOf("stage('Sonar')"), jenkins.indexOf('withCredentials'));
    expect(sonarStage).toContain("not { triggeredBy 'TimerTrigger' }\n          not { changeRequest() }\n          expression { env.SONAR_CREDENTIALS_ID }");
    const matrix = text(treeOf({ ci: ['jenkins'], quality: ['sonar'], browsers: ['chrome', 'firefox'] }), 'Jenkinsfile');
    expect(matrix.slice(matrix.indexOf("stage('Sonar')"))).toMatch(/^[^]*?beforeAgent true[^]*?not \{ changeRequest\(\) \}[^]*?withCredentials/);
    expect(text(tree, 'README.md')).toContain('### Sonar');
  });
});

describe('Azure Test Plans (plan 3e2)', () => {
  it('needs Azure Pipelines, fixed in the CI step', () => {
    expect(stateOf({ vcs: ['azure-repos'], ci: ['github-actions'] }, 'azure-test-plans')).toMatchObject({ state: 'disabled', reasons: [{ fixStep: 'ci' }] });
    expect(stateOf({ vcs: ['azure-repos'], ci: ['azure-pipelines'] }, 'azure-test-plans')?.state).not.toBe('disabled');
  });

  it('adds the test plan parameters and an AzureTestPlan job that replaces the tests job', () => {
    const tree = treeOf({ vcs: ['azure-repos'], ci: ['azure-pipelines'], tms: ['azure-test-plans'] });
    const source = text(tree, 'azure-pipelines.yml');
    const ci = parse(source) as Yaml;
    expect(ci['parameters'].map((p: Yaml) => p['name'])).toEqual(['env', 'suite', 'testPlan', 'testSuite', 'testConfiguration']);
    expect(ci['jobs'][0]['condition']).toBe("eq('${{ parameters.testPlan }}', 'none')");
    const insert = ci['jobs'][1]["${{ if ne(parameters.testPlan, 'none') }}"];
    const task = insert[0]['steps'].find((s: Yaml) => s['task'] === 'AzureTestPlan@0');
    expect(task['inputs']).toMatchObject({ testSelector: 'automatedTests', testLanguageInput: 'JavaMaven', pomFilePath: 'pom.xml' });
    const readme = text(tree, 'README.md');
    expect(readme).toContain('### Azure Test Plans');
    expect(readme).not.toContain('written for GitHub Actions only');
  });
});
