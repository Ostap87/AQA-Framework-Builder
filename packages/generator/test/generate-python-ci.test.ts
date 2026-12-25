import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { resolve } from '@fb/engine';
import type { Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import { BASH, gateMismatches, ungatedAfterGate } from './fixtures/docker-gate.ts';
import { PYTHON_CATALOG, PYTHON_DEFAULTS } from './fixtures/python-catalog.ts';

// Plan 9a, stream C: the seven Python CI templates.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'python'));
const META = { generatorVersion: '0.1.0' };

const gen = (choices: Record<string, string[]>): FileTree =>
  generate(resolve(PYTHON_CATALOG, { ...PYTHON_DEFAULTS, choices: { ...PYTHON_DEFAULTS.choices, ...choices } }), TEMPLATES, META);
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};

/** The CI files per option, whether they are YAML and the VCS they pair with. */
const CI_FILES: Record<string, { file: string; yaml: boolean; vcs: string }> = {
  'github-actions': { file: '.github/workflows/tests.yml', yaml: true, vcs: 'github' },
  'gitlab-ci': { file: '.gitlab-ci.yml', yaml: true, vcs: 'gitlab' },
  jenkins: { file: 'Jenkinsfile', yaml: false, vcs: 'github' },
  'azure-pipelines': { file: 'azure-pipelines.yml', yaml: true, vcs: 'azure-repos' },
  circleci: { file: '.circleci/config.yml', yaml: true, vcs: 'github' },
  teamcity: { file: '.teamcity/settings.kts', yaml: false, vcs: 'github' },
  'bitbucket-pipelines': { file: 'bitbucket-pipelines.yml', yaml: true, vcs: 'bitbucket' },
};
const CI_PATHS = new Set(Object.values(CI_FILES).map((c) => c.file));
const uploadsOf = (job: Record<string, any>): Record<string, any>[] =>
  job.steps.filter((s: Record<string, any>) => typeof s.uses === 'string' && s.uses.startsWith('actions/upload-artifact@'));

describe('Python CI templates (plan 9a)', () => {
  const ciProject = (ci: string, extra: Record<string, string[]> = {}): FileTree => gen({ vcs: [CI_FILES[ci]!.vcs], ci: [ci], ...extra });

  it('each CI option writes its file only; YAML parses; uv, the suites and the browser install are there', () => {
    for (const [ci, { file, yaml }] of Object.entries(CI_FILES)) {
      const tree = ciProject(ci);
      expect([...tree.keys()].filter((p) => CI_PATHS.has(p)), ci).toEqual([file]);
      const content = text(tree, file);
      if (yaml) expect(() => parse(content), ci).not.toThrow();
      expect(content, ci).toContain('0.13.15');
      expect(content, ci).toContain('uv sync --locked');
      expect(content, ci).toContain('uv run pytest -m smoke');
      expect(content, ci).toMatch(/uv run pytest(?! -m)/);
      expect(content, ci).toMatch(/uv run playwright install (--with-deps )?chromium/);
      expect(content, ci).toContain('test-results');
      expect(content, ci).not.toMatch(/ruff|mypy|allure-results|reports\/|npm |mvnw/);
    }
  });

  it('installs no browser for an API-only project', () => {
    for (const [ci, { file }] of Object.entries(CI_FILES)) {
      expect(text(ciProject(ci, { web: [] }), file), ci).not.toContain('playwright install');
    }
  });

  it('quotes the environment names, so YAML 1.1 reads no and true as strings', () => {
    const booleans = (node: unknown): number =>
      typeof node === 'boolean' ? 1 : node !== null && typeof node === 'object' ? Object.values(node).reduce<number>((n, v) => n + booleans(v), 0) : 0;
    for (const [ci, { file, yaml, vcs }] of Object.entries(CI_FILES)) {
      if (!yaml) continue;
      const project = (environments: string[]): string =>
        text(
          generate(
            resolve(PYTHON_CATALOG, {
              ...PYTHON_DEFAULTS,
              project: { ...PYTHON_DEFAULTS.project, environments },
              choices: { ...PYTHON_DEFAULTS.choices, vcs: [vcs], ci: [ci] },
            }),
            TEMPLATES,
            META,
          ),
          file,
        );
      const tricky = project(['no', 'true']);
      for (const version of ['1.1', '1.2'] as const) {
        expect(booleans(parse(tricky, { version })), `${ci} YAML ${version}`).toBe(booleans(parse(project(['dev', 'stage']), { version })));
      }
      expect(tricky, ci).toContain("'no'");
      expect(tricky, ci).toContain("'true'");
    }
  });

  it('adds lint, format check, type check and the chosen report folders', () => {
    const extra = { quality: ['ruff', 'mypy'], reports: ['pytest-html', 'allure-pytest'] };
    for (const [ci, { file, yaml }] of Object.entries(CI_FILES)) {
      const content = text(ciProject(ci, extra), file);
      if (yaml) expect(() => parse(content), ci).not.toThrow();
      for (const part of ['uv run ruff check .', 'uv run ruff format --check .', 'uv run mypy', 'allure-results', 'reports']) {
        expect(content, `${ci}: ${part}`).toContain(part);
      }
    }
  });

  it('the YAML pipelines keep the TypeScript triggers: pull requests, a nightly full run, manual suite and environment', () => {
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

  it('GitHub Actions: the checkout keeps no git token and the uploaded reports expire after 7 days', () => {
    const extras: Record<string, string[]>[] = [{}, { quality: ['ruff', 'mypy'], reports: ['pytest-html', 'allure-pytest'] }, { web: [] }];
    for (const extra of extras) {
      const steps = (parse(text(ciProject('github-actions', extra), '.github/workflows/tests.yml')) as Record<string, any>).jobs.tests.steps as Record<string, any>[];
      const uses = (action: string): Record<string, any>[] => steps.filter((s) => typeof s.uses === 'string' && s.uses.startsWith(`${action}@`));
      expect(uses('actions/checkout').map((s) => s.with)).toEqual([{ 'persist-credentials': false }]);
      const uploads = uses('actions/upload-artifact');
      expect(uploads.length).toBeGreaterThan(0);
      for (const upload of uploads) expect(upload.with['retention-days']).toBe(7);
    }
  });

  it('GitHub Actions: the docker job exists only with Docker features and runs the docker tests only behind RUN_DOCKER_TESTS', async () => {
    // The Docker options live in the real catalog, not in the fixture.
    const catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'python'));
    const real = (ci: string, extra: Record<string, string[]> = {}): FileTree =>
      generate(resolve(catalog, { ...PYTHON_DEFAULTS, choices: { ...PYTHON_DEFAULTS.choices, vcs: [CI_FILES[ci]!.vcs], ci: [ci], ...extra } }), TEMPLATES, META);
    const workflow = (extra: Record<string, string[]>) => parse(text(real('github-actions', extra), '.github/workflows/tests.yml')) as Record<string, any>;
    const runs = (job: Record<string, any>): string[] => job.steps.map((s: Record<string, any>) => s.run).filter(Boolean);
    expect(workflow({}).jobs.docker).toBeUndefined();
    expect(text(real('github-actions'), 'README.md')).not.toContain('RUN_DOCKER_TESTS');

    const both = workflow({ infrastructure: ['docker', 'hashicorp-vault'] }).jobs.docker;
    expect(both.if).toBe("github.event_name != 'pull_request'");
    expect(runs(both)).toEqual(expect.arrayContaining(['docker compose config -q', 'uv run pytest -m docker --junitxml=test-results/junit-docker.xml']));
    expect(runs(both).some((r) => /^docker build -t \S+:ci \.$/.test(r))).toBe(true);
    const gate = both.steps.find((s: Record<string, any>) => s.id === 'gate');
    expect(gate.env).toEqual({ RUN_DOCKER_TESTS: '${{ vars.RUN_DOCKER_TESTS }}' });
    expect(both.steps.find((s: Record<string, any>) => s.name === 'Run the docker tests').if).toBe("steps.gate.outputs.run == 'true'");
    expect(uploadsOf(both).map((s) => s.with)).toEqual([expect.objectContaining({ name: 'docker-reports', 'retention-days': 7 })]);
    expect(both.steps.find((s: Record<string, any>) => String(s.uses).startsWith('actions/checkout@')).with).toEqual({ 'persist-credentials': false });

    const imageOnly = runs(workflow({ infrastructure: ['docker'] }).jobs.docker);
    expect(imageOnly).toHaveLength(2);
    expect(imageOnly[0]).toBe('docker compose config -q');
    const testsOnly = runs(workflow({ infrastructure: ['hashicorp-vault'] }).jobs.docker);
    expect(testsOnly).not.toContain('docker compose config -q');
    expect(testsOnly).toContain('uv run pytest -m docker --junitxml=test-results/junit-docker.xml');

    const envExample = (ci: string): string => text(real(ci, { infrastructure: ['hashicorp-vault'] }), '.env.example');
    expect(envExample('github-actions')).toContain(
      '# ones (pytest -m docker) only when the repository or organisation variable RUN_DOCKER_TESTS is true, 1 or yes;\n# otherwise the CI runs none of them.',
    );
    expect(envExample('github-actions')).not.toContain('runs neither');
    expect(envExample('gitlab-ci')).toContain('only when the variable RUN_DOCKER_TESTS is true, 1 or yes (see "Continuous integration" in the');
    expect(envExample('bitbucket-pipelines')).toContain('# The generated CI runs neither the cloud checks (pytest -m cloud) nor the Docker ones');

    const variants: Record<string, string[]>[] = [
      { infrastructure: ['docker', 'hashicorp-vault'] },
      { infrastructure: ['docker', 'hashicorp-vault'], reports: ['pytest-html', 'allure-pytest'], nonfunctional: ['toxiproxy'] },
    ];
    for (const extra of variants) {
      const source = text(real('github-actions', extra), '.github/workflows/tests.yml');
      const parsed = parse(source) as Record<string, any>;
      expect(parsed['permissions']).toEqual({ contents: 'read' });
      expect(parsed['jobs']['docker']['permissions']).toEqual({ contents: 'read' });
      for (const [name, job] of Object.entries(parsed['jobs'] as Record<string, any>)) {
        expect([undefined, {}, { contents: 'read' }], name).toContainEqual(job['permissions']);
      }
      expect(source).not.toMatch(/id-token/);
      expect(JSON.stringify(parsed['jobs']['docker'])).not.toMatch(/secrets\./);
    }

    // Only Playwright writes traces; without it the reports of the docker job hold logs.
    const retention = (extra: Record<string, string[]>) => {
      const source = text(real('github-actions', { infrastructure: ['hashicorp-vault'], ...extra }), '.github/workflows/tests.yml');
      return source.slice(source.indexOf('name: docker-reports'));
    };
    expect(retention({ web: [] })).toContain('# Logs and test reports can hold');
    expect(retention({ web: [] })).not.toContain('Traces');
    expect(retention({ web: ['playwright-web'] })).toContain('# Traces can hold');
  });

  describe('GitHub Actions: the gate of the docker job', () => {
    const real = async (extra: Record<string, string[]>, includeExamples = true): Promise<Record<string, any> | undefined> => {
      const catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'python'));
      const selection = {
        ...PYTHON_DEFAULTS,
        project: { ...PYTHON_DEFAULTS.project, includeExamples },
        choices: { ...PYTHON_DEFAULTS.choices, vcs: ['github'], ci: ['github-actions'], ...extra },
      };
      const tree = generate(resolve(catalog, selection), TEMPLATES, META);
      return (parse(text(tree, '.github/workflows/tests.yml')) as Record<string, any>).jobs.docker;
    };

    it('runs no step after it (uv, Poetry, pip setup included) unless it says so; the job stops after 30 minutes', async () => {
      for (const buildtool of [[], ['poetry'], ['pip']]) {
        const job = (await real({ buildtool, infrastructure: ['docker', 'hashicorp-vault'] }))!;
        expect(job['timeout-minutes'], buildtool.join()).toBe(30);
        expect(ungatedAfterGate(job.steps), buildtool.join()).toEqual([]);
      }
    });

    it.skipIf(BASH === null)('maps RUN_DOCKER_TESTS: true, 1, yes in any case, trimmed at the ends', async () => {
      expect(gateMismatches((await real({ infrastructure: ['hashicorp-vault'] }))!.steps)).toEqual([]);
    });

    it('is not there without docker tests (no examples), but Toxiproxy always has them', async () => {
      const noExamples = (await real({ infrastructure: ['docker', 'hashicorp-vault'] }, false))!;
      expect(noExamples.steps.map((s: Record<string, any>) => s.run).filter(Boolean)).toEqual([
        'docker compose config -q',
        expect.stringMatching(/^docker build -t \S+:ci \.$/),
      ]);
      expect(await real({ infrastructure: ['hashicorp-vault'] }, false)).toBeUndefined();
      const toxiproxy = (await real({ nonfunctional: ['toxiproxy'] }, false))!;
      expect(toxiproxy.steps.some((s: Record<string, any>) => s.id === 'gate')).toBe(true);
    });
  });

  it('Jenkinsfile and TeamCity settings (snapshot)', () => {
    const extra = { quality: ['ruff', 'mypy'], reports: ['allure-pytest'] };
    expect(text(ciProject('jenkins', extra), 'Jenkinsfile')).toMatchSnapshot();
    expect(text(ciProject('teamcity', extra), '.teamcity/settings.kts')).toMatchSnapshot();
  });
});
