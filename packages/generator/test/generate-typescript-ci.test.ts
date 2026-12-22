import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { coreSelection, readCombo } from '../../../harness/combo.mjs';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import { BASH, gateMismatches, ungatedAfterGate } from './fixtures/docker-gate.ts';

// Plan 7a, Task 5: the seven TypeScript CI templates.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'typescript'));
const META = { generatorVersion: '0.1.0' };

let catalog: Catalog;
let defaults: Selection;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'typescript'));
  defaults = coreSelection(readCombo(join(ROOT, 'harness', 'combos', 'ts-defaults-node24-single.json')).selection as Selection);
});

const withChoices = (choices: Record<string, string[]>): Selection => ({
  ...defaults,
  choices: { ...defaults.choices, ...choices },
});
const gen = (selection: Selection): FileTree => generate(resolve(catalog, selection), TEMPLATES, META);
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
const paths = (tree: FileTree): string[] => [...tree.keys()];

/** The CI files per option and whether they are YAML. */
const CI_FILES: Record<string, { file: string; yaml: boolean; vcs: string }> = {
  'github-actions': { file: '.github/workflows/tests.yml', yaml: true, vcs: 'github' },
  'gitlab-ci': { file: '.gitlab-ci.yml', yaml: true, vcs: 'gitlab' },
  jenkins: { file: 'Jenkinsfile', yaml: false, vcs: 'github' },
  'azure-pipelines': { file: 'azure-pipelines.yml', yaml: true, vcs: 'azure-repos' },
  circleci: { file: '.circleci/config.yml', yaml: true, vcs: 'github' },
  teamcity: { file: '.teamcity/settings.kts', yaml: false, vcs: 'github' },
  'bitbucket-pipelines': { file: 'bitbucket-pipelines.yml', yaml: true, vcs: 'bitbucket' },
};

describe('TypeScript CI templates (plan 7a Task 5)', () => {
  const ciProject = (ci: string, extra: Record<string, string[]> = {}): FileTree =>
    gen(withChoices({ vcs: [CI_FILES[ci]!.vcs], ci: [ci], ...extra }));

  it('each CI option writes its file only; YAML parses; smoke, typecheck and the npm install rule are there', () => {
    for (const [ci, { file, yaml }] of Object.entries(CI_FILES)) {
      const tree = ciProject(ci);
      const ciFiles = paths(tree).filter((p) => Object.values(CI_FILES).some((c) => c.file === p));
      expect(ciFiles, ci).toEqual([file]);
      const content = text(tree, file);
      if (yaml) expect(() => parse(content), ci).not.toThrow();
      expect(content, ci).toContain('npm run test:smoke');
      expect(content, ci).toContain('npm test');
      expect(content, ci).toContain('npm run typecheck');
      expect(content, ci).toContain('if [ -f package-lock.json ]; then npm ci; else npm install; fi');
      expect(content, ci).toMatch(/npx playwright install (--with-deps )?chromium/);
      expect(content, ci).toContain('playwright-report');
      expect(content, ci).not.toMatch(/npm run lint|format:check|allure-results|monocart-report|mvnw/);
    }
  });

  it('uses the Node.js major of the build option', () => {
    const node22 = { build: ['node-22'] };
    expect(text(ciProject('github-actions', node22), '.github/workflows/tests.yml')).toContain('node-version-file: .nvmrc');
    expect(text(ciProject('gitlab-ci', node22), '.gitlab-ci.yml')).toContain('image: node:22');
    expect(text(ciProject('circleci', node22), '.circleci/config.yml')).toContain('- image: node:22');
    expect(text(ciProject('bitbucket-pipelines', node22), 'bitbucket-pipelines.yml')).toContain('image: node:22');
    expect(text(ciProject('azure-pipelines', node22), 'azure-pipelines.yml')).toContain("versionSpec: '22.x'");
    expect(text(ciProject('jenkins', node22), 'Jenkinsfile')).toContain('>= 22 ? 0 : 1');
    expect(text(ciProject('teamcity', node22), '.teamcity/settings.kts')).toContain('>= 22 ? 0 : 1');
  });

  it('adds lint, format check and the chosen report folders', () => {
    const extra = { quality: ['eslint', 'prettier'], reports: ['allure-playwright', 'monocart-reporter'] };
    for (const [ci, { file, yaml }] of Object.entries(CI_FILES)) {
      const content = text(ciProject(ci, extra), file);
      if (yaml) expect(() => parse(content), ci).not.toThrow();
      for (const part of ['npm run lint', 'npm run format:check', 'allure-results', 'monocart-report']) {
        expect(content, `${ci}: ${part}`).toContain(part);
      }
    }
  });

  it('the YAML pipelines keep the Java triggers: pull requests, a nightly full run, manual suite and environment', () => {
    const gha = parse(text(ciProject('github-actions'), '.github/workflows/tests.yml')) as Record<string, any>;
    expect(Object.keys(gha['on'])).toEqual(['pull_request', 'schedule', 'workflow_dispatch']);
    expect(gha['on'].workflow_dispatch.inputs.env.options).toEqual(['dev', 'stage']);
    expect(gha['on'].workflow_dispatch.inputs.suite.options).toEqual(['smoke', 'full']);
    const gitlab = parse(text(ciProject('gitlab-ci'), '.gitlab-ci.yml')) as Record<string, any>;
    expect(gitlab['variables'].ENV.options).toEqual(['dev', 'stage']);
    expect(gitlab['tests'].artifacts.reports.junit).toEqual(['test-results/junit.xml']);
    const azure = parse(text(ciProject('azure-pipelines'), 'azure-pipelines.yml')) as Record<string, any>;
    expect(azure['schedules'][0].cron).toBe('0 2 * * *');
    const circle = parse(text(ciProject('circleci'), '.circleci/config.yml')) as Record<string, any>;
    expect(Object.keys(circle['workflows'])).toEqual(['tests', 'nightly-full']);
    const bitbucket = parse(text(ciProject('bitbucket-pipelines'), 'bitbucket-pipelines.yml')) as Record<string, any>;
    expect(Object.keys(bitbucket['pipelines'].custom)).toEqual(['run-tests', 'nightly-full']);
  });

  it('GitHub Actions checks out without persisting the token and keeps artifacts 7 days in every job; Jenkins drops archived files after 7 days', () => {
    const tree = ciProject('github-actions', {
      quality: ['sonar', 'gitleaks'],
      nonfunctional: ['axe-playwright', 'playwright-visual'],
      infrastructure: ['docker', 'hashicorp-vault'],
    });
    const jobs = parse(text(tree, '.github/workflows/tests.yml'))['jobs'] as Record<string, any>;
    expect(Object.keys(jobs)).toEqual(['tests', 'sonar', 'secrets', 'nonfunctional', 'visual', 'docker']);
    for (const [name, job] of Object.entries(jobs)) {
      const uses = (prefix: string) => job['steps'].filter((s: any) => String(s['uses']).startsWith(prefix));
      expect(uses('actions/checkout@').map((s: any) => s['with']['persist-credentials']), name).toEqual([false]);
      expect(uses('actions/upload-artifact@').map((s: any) => s['with']['retention-days']), name).toEqual(
        ['sonar', 'secrets'].includes(name) ? [] : name === 'visual' ? [7, 7] : [7],
      );
    }
    expect(text(ciProject('jenkins'), 'Jenkinsfile')).toContain("buildDiscarder(logRotator(numToKeepStr: '30', artifactDaysToKeepStr: '7'))");
  });

  it('GitHub Actions has a docker job (nightly and manual) only with Docker features: compose and image checks, the @docker tests behind RUN_DOCKER_TESTS', () => {
    const dockerJob = (extra: Record<string, string[]>) => {
      const tree = ciProject('github-actions', extra);
      const jobs = parse(text(tree, '.github/workflows/tests.yml'))['jobs'] as Record<string, any>;
      return { job: jobs['docker'], readme: text(tree, 'README.md') };
    };
    const runs = (job: any) => job['steps'].map((s: any) => s['run']).filter(Boolean) as string[];
    const artifactId = defaults.project.artifactId;

    const none = dockerJob({});
    expect(none.job).toBeUndefined();
    expect(none.readme).not.toContain('RUN_DOCKER_TESTS');

    const both = dockerJob({ infrastructure: ['docker', 'hashicorp-vault'] });
    expect(both.job['if']).toBe("github.event_name != 'pull_request'");
    expect(both.job['runs-on']).toBe('ubuntu-latest');
    expect(runs(both.job)).toEqual(expect.arrayContaining(['docker compose config -q', `docker build -t ${artifactId}:ci .`, 'npm run test:docker']));
    const gate = both.job['steps'].find((s: any) => s['id'] === 'gate');
    expect(gate['env']).toEqual({ RUN_DOCKER_TESTS: '${{ vars.RUN_DOCKER_TESTS }}' });
    expect(both.job['steps'].find((s: any) => s['run'] === 'npm run test:docker')['if']).toBe("steps.gate.outputs.run == 'true'");
    expect(both.readme).toContain('The `docker` job of the GitHub Actions workflow runs nightly and on manual runs');
    expect(both.readme).toContain('`RUN_DOCKER_TESTS`');

    const imageOnly = dockerJob({ infrastructure: ['docker'] }).job;
    expect(runs(imageOnly)).toEqual(['docker compose config -q', `docker build -t ${artifactId}:ci .`]);

    const testsOnly = dockerJob({ infrastructure: ['hashicorp-vault'] }).job;
    expect(runs(testsOnly)).not.toContain('docker compose config -q');
    expect(runs(testsOnly)).toContain('npm run test:docker');

    for (const [ci, { file }] of Object.entries(CI_FILES)) {
      if (ci !== 'github-actions') {
        expect(text(ciProject(ci, { infrastructure: ['docker', 'hashicorp-vault'] }), file), ci).not.toContain('RUN_DOCKER_TESTS');
      }
    }
  });

  const dockerJobOf = (extra: Record<string, string[]>, includeExamples = true): any => {
    const selection = withChoices({ vcs: ['github'], ci: ['github-actions'], ...extra });
    const tree = gen({ ...selection, project: { ...selection.project, includeExamples } });
    return parse(text(tree, '.github/workflows/tests.yml'))['jobs']['docker'];
  };

  it('GitHub Actions: no step after the gate of the docker job runs unless the gate says so; the job stops after 30 minutes', () => {
    const variants: Record<string, string[]>[] = [{ infrastructure: ['docker', 'hashicorp-vault'] }, { buildtool: ['pnpm'], infrastructure: ['hashicorp-vault'] }];
    for (const extra of variants) {
      const job = dockerJobOf(extra);
      expect(job['timeout-minutes']).toBe(30);
      expect(ungatedAfterGate(job['steps'])).toEqual([]);
    }
  });

  it('GitHub Actions: the token stays read-only: contents read at the top and in the docker job, no id-token, no secrets in the docker job', () => {
    const variants: Record<string, string[]>[] = [
      { infrastructure: ['docker', 'hashicorp-vault'] },
      { nonfunctional: ['axe-playwright', 'playwright-visual'], infrastructure: ['docker', 'hashicorp-vault'], reports: ['allure-playwright'] },
    ];
    for (const extra of variants) {
      const source = text(ciProject('github-actions', extra), '.github/workflows/tests.yml');
      const workflow = parse(source) as Record<string, any>;
      const jobs = workflow['jobs'] as Record<string, any>;
      expect(workflow['permissions']).toEqual({ contents: 'read' });
      expect(jobs['docker']['permissions']).toEqual({ contents: 'read' });
      for (const [name, job] of Object.entries(jobs)) expect([undefined, {}, { contents: 'read' }], name).toContainEqual(job['permissions']);
      expect(source).not.toMatch(/id-token/);
      expect(JSON.stringify(jobs['docker'])).not.toMatch(/secrets\./);
    }
  });

  it.skipIf(BASH === null)('GitHub Actions: the gate maps RUN_DOCKER_TESTS: true, 1, yes in any case, trimmed at the ends', () => {
    expect(gateMismatches(dockerJobOf({ infrastructure: ['hashicorp-vault'] })['steps'])).toEqual([]);
  });

  it('GitHub Actions: without examples there are no @docker tests, so the docker job has no gate and no test step', () => {
    const noExamples = dockerJobOf({ infrastructure: ['docker', 'hashicorp-vault'] }, false);
    expect(noExamples['steps'].map((s: any) => s['run']).filter(Boolean)).toEqual(['docker compose config -q', `docker build -t ${defaults.project.artifactId}:ci .`]);
    expect(dockerJobOf({ infrastructure: ['hashicorp-vault'] }, false)).toBeUndefined();
  });

  it('Jenkinsfile and TeamCity settings (snapshot)', () => {
    const extra = { quality: ['eslint', 'prettier'], reports: ['allure-playwright'] };
    expect(text(ciProject('jenkins', extra), 'Jenkinsfile')).toMatchSnapshot();
    expect(text(ciProject('teamcity', extra), '.teamcity/settings.kts')).toMatchSnapshot();
  });
});
