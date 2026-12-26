import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { resolve } from '@fb/engine';
import type { Catalog, ResolvedProject, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { coreSelection, readCombo } from '../../../harness/combo.mjs';
import type { FileTree } from '../src/generate.ts';
import { splitDockerTestsJob } from './fixtures/docker-gate.ts';
import { generatePython } from '../src/python/generate-py.ts';
import { option } from './fixtures/python-catalog.ts';

// Plan 9f, stream K2: the Non-functional testing and Patterns steps and the new Code quality options of Python.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'python'));

let catalog: Catalog;
let defaults: Selection;
beforeAll(async () => {
  const loaded = await loadCatalogFromDir(join(ROOT, 'catalog', 'python'));
  // catalog/python offers only `single` until the coordinator enables `multi` (plan 9b).
  catalog = { ...loaded, structures: ['single', 'multi'] };
  defaults = coreSelection(readCombo(join(ROOT, 'harness', 'combos', 'py-defaults-single.json')).selection as Selection);
});

const single = (choices: Record<string, string[]> = {}): Selection => ({
  ...defaults,
  choices: { ...defaults.choices, ...choices },
});
const multi = (choices: Record<string, string[]> = {}): Selection => ({ ...single(choices), structure: 'multi' });
const resolvePy = (selection: Selection): ResolvedProject => resolve(catalog, selection);
const generatePy = (selection: Selection): FileTree =>
  generatePython(resolvePy(selection), TEMPLATES, { generatorVersion: '0.1.0' });
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
const PKG = 'py_defaults_single';
const NONFUNCTIONAL = ['axe-playwright', 'visual-comparator', 'locust', 'zap', 'toxiproxy', 'pip-audit'];
const PATTERNS = ['adr', 'agents-md', 'object-mother', 'page-object'];
const QUALITY = ['ruff', 'mypy', 'pyright', 'bandit', 'vulture', 'deptry', 'pre-commit', 'gitleaks', 'sonar', 'dependabot'];
const EVERYTHING = { nonfunctional: NONFUNCTIONAL, patterns: PATTERNS, quality: QUALITY, data: ['faker'] };
/** A command of uv in a generated text (as in generate-python-pm.test.ts). */
const UV_COMMAND = /\buv (sync|run|lock|cache)\b|\buvx\b|setup-uv|astral\.sh\/uv/;
/** Generating many trees takes longer than the default 5 s on a slow machine. */
const SLOW = 60_000;

describe('Python non-functional tests, patterns and quality (plan 9f, K2)', () => {
  it('tagged runs: one marker per tag, and the default run leaves the tagged tests out', () => {
    const pyproject = text(generatePy(single({ nonfunctional: ['toxiproxy', 'locust'] })), 'pyproject.toml');
    expect(pyproject).toContain('    "docker: left out of the default run (uv run pytest -m docker)",\n');
    expect(pyproject).toContain('    "perf: left out of the default run (uv run pytest -m perf)",\n');
    expect(pyproject).toContain('    "-m",\n    "not (docker or perf)",\n');
    const plain = text(generatePy(single()), 'pyproject.toml');
    expect(plain).not.toContain('"-m",');
  });

  it('a docker variant of another step and a K2 tag share one -m filter', () => {
    const demo = option({ id: 'containers-demo', step: 'data', name: 'Demo containers', module: 'core', taggedRuns: ['docker'] });
    const withDemo = { ...catalog, options: [...catalog.options, demo] };
    const selection = single({ nonfunctional: ['locust'], data: ['containers-demo'] });
    const pyproject = text(generatePython(resolve(withDemo, selection), TEMPLATES, { generatorVersion: '0.1.0' }), 'pyproject.toml');
    expect(pyproject.match(/"-m",/g)).toHaveLength(1);
    expect(pyproject).toContain('    "not (docker or perf)",\n');
  });

  it('without the examples a tag whose tests are not generated is in no run, README or AGENTS.md', () => {
    const tree = generatePython(
      resolvePy({ ...single({ nonfunctional: ['axe-playwright', 'locust'], patterns: ['agents-md'] }), project: { ...defaults.project, includeExamples: false } }),
      TEMPLATES,
      { generatorVersion: '0.1.0' },
    );
    for (const path of ['.github/workflows/tests.yml', 'README.md', 'AGENTS.md']) {
      // The technology stack quotes the catalog summary of the option.
      const own = text(tree, path).split('\n## Technology stack\n')[0]!;
      expect(own, path).not.toContain('-m a11y');
      expect(own, path).toContain('-m perf');
    }
    // Without a11y tests the non-functional job installs no browser.
    const nonfunctional = (workflow: string): { run?: string }[] =>
      (parse(workflow) as { jobs: Record<string, { steps: { run?: string }[] }> }).jobs['nonfunctional']!.steps;
    expect(nonfunctional(text(tree, '.github/workflows/tests.yml')).some((step) => step.run?.includes('playwright install'))).toBe(false);
    const examples = generatePy(single({ nonfunctional: ['axe-playwright', 'locust'] }));
    expect(nonfunctional(text(examples, '.github/workflows/tests.yml')).some((step) => step.run?.includes('playwright install'))).toBe(true);
    expect(tree.has('tests/nonfunctional/test_accessibility.py')).toBe(false);
  });

  it('single: the non-functional tests are in tests/nonfunctional', () => {
    const tree = generatePy(single({ nonfunctional: ['locust', 'zap', 'toxiproxy'] }));
    for (const path of ['__init__.py', 'locustfile.py', 'test_load.py', 'test_zap.py', 'test_toxiproxy.py']) {
      expect(tree.has(`tests/nonfunctional/${path}`)).toBe(true);
    }
  });

  it('multi: the non-functional tests are a test module of their own', () => {
    const tree = generatePy(multi({ nonfunctional: ['locust', 'axe-playwright'] }));
    const dir = 'tests/nonfunctional-tests';
    expect(text(tree, `${dir}/pyproject.toml`)).toContain('name = "py-defaults-single-nonfunctional-tests"');
    expect(tree.has(`${dir}/${PKG}_nonfunctional_tests/__init__.py`)).toBe(true);
    expect(tree.has(`${dir}/${PKG}_nonfunctional_tests/test_load.py`)).toBe(true);
    expect(tree.has(`framework/framework-ui/src/${PKG}_ui/pages/a11y.py`)).toBe(true);
    expect(text(tree, 'pyproject.toml')).toContain(`    "${dir}",\n`);
    expect(text(tree, 'README.md')).toContain(`- \`tests/nonfunctional/\` → \`${dir}/${PKG}_nonfunctional_tests/\``);
  });

  it('adr: an index and one record per chosen step, with the commands of the package manager', () => {
    const tree = generatePy(single({ patterns: ['adr'], quality: ['mypy'], buildtool: ['poetry'] }));
    const index = text(tree, 'docs/adr/README.md');
    expect(index).toContain('| 0001 | [Python: Python 3.14](0001-build.md) | accepted |');
    const quality = [...tree.keys()].find((p) => /^docs\/adr\/\d{4}-quality\.md$/.test(p));
    expect(quality).toBeDefined();
    const record = text(tree, quality!);
    expect(record).toContain('* mypy (chosen)');
    expect(record).toContain('poetry run mypy');
    expect(record).not.toMatch(UV_COMMAND);
    expect(record).toContain('pinned in `pyproject.toml`');
  });

  it('agents-md: AGENTS.md with the commands of the package manager, CLAUDE.md imports it', () => {
    const uv = generatePy(single({ patterns: ['agents-md'], quality: ['ruff', 'mypy'] }));
    expect(text(uv, 'AGENTS.md')).toContain('`uv run pytest -m smoke`');
    expect(text(uv, 'AGENTS.md')).toContain('`uv run mypy`');
    expect(text(uv, 'CLAUDE.md')).toMatch(/^@AGENTS\.md\n/);
    const pip = generatePy(single({ patterns: ['agents-md'], buildtool: ['pip'] }));
    expect(text(pip, 'AGENTS.md')).toContain('`pytest -m smoke`');
    expect(text(pip, 'AGENTS.md')).not.toMatch(UV_COMMAND);
  });

  it('gitleaks alone: its own pre-commit hook, turned on by init-git', () => {
    const tree = generatePy(single({ quality: ['gitleaks'] }));
    expect(text(tree, '.githooks/pre-commit')).toContain('gitleaks git --staged');
    expect(tree.get('.githooks/pre-commit')?.mode).toBe(0o755);
    expect(text(tree, 'init-git.sh')).toContain('git config core.hooksPath .githooks');
    expect(text(tree, 'init-git.sh')).toContain('git update-index --chmod=+x .githooks/pre-commit');
    expect(text(tree, '.gitleaks.toml')).toContain('useDefault = true');
  });

  it('pre-commit with gitleaks: one pre-commit configuration, no hooksPath', () => {
    const tree = generatePy(single({ quality: ['pre-commit', 'gitleaks', 'ruff'] }));
    const config = parse(text(tree, '.pre-commit-config.yaml')) as {
      minimum_pre_commit_version: string;
      repos: { hooks: { id: string }[] }[];
    };
    expect(config.minimum_pre_commit_version).toBe('4.4.0');
    const ids = config.repos.flatMap((r) => r.hooks.map((h) => h.id));
    expect(ids).toEqual(expect.arrayContaining(['ruff-check', 'ruff-format', 'gitleaks']));
    expect(tree.has('.githooks/pre-commit')).toBe(false);
    expect(text(tree, 'init-git.sh')).not.toContain('core.hooksPath');
    expect(text(tree, 'init-git.sh')).toContain('uv run pre-commit install');
  });

  it('dependabot: the ecosystem of the package manager and GitHub Actions, with a cooldown', () => {
    type Updates = { updates: { 'package-ecosystem': string; cooldown: { 'default-days': number } }[] };
    const uv = parse(text(generatePy(single({ quality: ['dependabot'] })), '.github/dependabot.yml')) as Updates;
    expect(uv.updates.map((u) => u['package-ecosystem'])).toEqual(['uv', 'github-actions']);
    expect(uv.updates.map((u) => u.cooldown['default-days'])).toEqual([3, 3]);
    const hooks = parse(text(generatePy(single({ quality: ['dependabot', 'pre-commit', 'gitleaks'] })), '.github/dependabot.yml')) as Updates;
    expect(hooks.updates.map((u) => u['package-ecosystem'])).toEqual(['uv', 'github-actions', 'pre-commit']);
    const poetry = parse(text(generatePy(single({ quality: ['dependabot'], buildtool: ['poetry'] })), '.github/dependabot.yml')) as {
      updates: { 'package-ecosystem': string }[];
    };
    expect(poetry.updates[0]!['package-ecosystem']).toBe('pip');
  });

  it('renovate: the pre-commit manager only with pre-commit', () => {
    const plain = JSON.parse(text(generatePy(single({ quality: ['renovate'] })), 'renovate.json')) as Record<string, unknown>;
    expect(plain).not.toHaveProperty('pre-commit');
    expect(plain['minimumReleaseAge']).toBe('3 days');
  });

  it('the tool settings are in pyproject.toml', () => {
    const pyproject = text(generatePy(single({ quality: ['pyright', 'bandit', 'vulture', 'deptry'] })), 'pyproject.toml');
    for (const section of ['[tool.pyright]', '[tool.bandit]', '[tool.vulture]', '[tool.deptry]']) {
      expect(pyproject).toContain(section);
    }
    expect(text(generatePy(single({ quality: ['sonar'] })), 'sonar-project.properties')).toContain(
      'sonar.projectKey=py-defaults-single\n',
    );
  });

  it('with Poetry and pip no generated file names a uv command outside the catalog quotes', () => {
    for (const [buildtool, structure] of [['poetry', single], ['pip', single], ['poetry', multi], ['pip', multi]] as const) {
      const tree = generatePy(structure({ ...EVERYTHING, buildtool: [buildtool] }));
      for (const [path, file] of tree) {
        if (typeof file.content !== 'string' || path.startsWith('docs/adr/')) continue;
        const own = path === 'README.md' ? file.content.split('\n## Technology stack\n')[0]! : file.content;
        expect(own, `${buildtool}: ${path}`).not.toMatch(UV_COMMAND);
      }
    }
  }, SLOW);

  it('every CI runs the new checks, the non-functional job, Sonar and the secret scan', () => {
    const files: [ci: string, path: string, vcs: string][] = [
      ['github-actions', '.github/workflows/tests.yml', 'github'],
      ['gitlab-ci', '.gitlab-ci.yml', 'gitlab'],
      ['jenkins', 'Jenkinsfile', 'github'],
      ['teamcity', '.teamcity/settings.kts', 'github'],
      ['circleci', '.circleci/config.yml', 'github'],
      ['azure-pipelines', 'azure-pipelines.yml', 'azure-repos'],
      ['bitbucket-pipelines', 'bitbucket-pipelines.yml', 'bitbucket'],
    ];
    const commands = [
      'uv run pyright',
      'uv run bandit -c pyproject.toml -r src tests -q',
      'uv run vulture',
      'uv run deptry .',
      'uv run pytest -m a11y --junitxml=test-results/junit-a11y.xml',
      'uv run pytest -m perf --junitxml=test-results/junit-perf.xml',
      'uv run pip-audit --skip-editable',
      'uv run pysonar',
      'gitleaks" git --redact --verbose --no-banner .',
      'nonfunctional-reports',
    ];
    // The ZAP scan needs the docker CLI: it runs only on the CIs whose job has Docker.
    const withoutDocker = ['gitlab-ci', 'circleci', 'bitbucket-pipelines'];
    // These CIs do not set CI, so their non-functional job sets REQUIRE_DOCKER for require_docker().
    const requireDocker: Record<string, RegExp> = {
      jenkins: /environment \{\n {8}REQUIRE_DOCKER = '1'\n/,
      teamcity: /param\("env\.REQUIRE_DOCKER", "1"\)/,
      'azure-pipelines': /env:\n {10}REQUIRE_DOCKER: '1'\n/,
    };
    for (const [ci, path, vcs] of files) {
      // Dependabot needs GitHub; the other hosts get Renovate.
      const quality = vcs === 'github' ? QUALITY : [...QUALITY.filter((id) => id !== 'dependabot'), 'renovate'];
      const tree = generatePy(single({ ...EVERYTHING, quality, vcs: [vcs], ci: [ci] }));
      const content = text(tree, path);
      for (const command of commands) expect(content, `${ci}: ${command}`).toContain(command);
      const security = 'uv run pytest -m security --junitxml=test-results/junit-security.xml';
      if (withoutDocker.includes(ci)) expect(content, ci).not.toContain('pytest -m security');
      else expect(content, ci).toContain(security);
      if (requireDocker[ci]) expect(content, ci).toMatch(requireDocker[ci]);
      else expect(content, ci).not.toContain('REQUIRE_DOCKER');
      // The CI downloads the gitleaks release of the pre-commit hook's rev.
      const hooks = parse(text(tree, '.pre-commit-config.yaml')) as { repos: { repo: string; rev?: string }[] };
      const rev = hooks.repos.find((r) => r.repo === 'https://github.com/gitleaks/gitleaks')!.rev!;
      expect(content, ci).toContain(`releases/download/${rev}/gitleaks_${rev.replace(/^v/, '')}_linux_x64.tar.gz`);
      if (vcs !== 'github') {
        const renovate = JSON.parse(text(tree, 'renovate.json')) as Record<string, unknown>;
        expect(renovate['pre-commit'], ci).toEqual({ enabled: true });
      }
      // Only the job of the docker tests runs them (behind RUN_DOCKER_TESTS; none on Bitbucket); no CI runs the visual ones.
      const docker = splitDockerTestsJob(ci, content);
      expect(docker.rest, ci).not.toMatch(/pytest -m docker/);
      expect(/pytest -m docker/.test(docker.job), ci).toBe(ci !== 'bitbucket-pipelines');
      expect(content, ci).not.toMatch(/pytest -m visual/);
      if (ci === 'github-actions') expect(content, ci).toContain("\n  docker:\n    if: github.event_name != 'pull_request'\n");
      if (path.endsWith('.yml')) expect(() => parse(content), ci).not.toThrow();
      const plain = text(generatePy(single({ vcs: [vcs], ci: [ci] })), path);
      expect(plain, ci).not.toMatch(/pyright|nonfunctional|gitleaks|sonar/i);
    }
  }, SLOW);

  it('GitHub Actions: the Sonar token reaches only the analysis step, the new jobs keep no git credentials', () => {
    const workflow = parse(text(generatePy(single({ ...EVERYTHING })), '.github/workflows/tests.yml')) as {
      jobs: Record<string, { env?: Record<string, string>; steps: { uses?: string; name?: string; env?: Record<string, string>; with?: Record<string, unknown> }[] }>;
    };
    const sonar = workflow.jobs['sonar']!;
    expect(sonar.env!['HAS_SONAR']).toBe("${{ secrets.SONAR_TOKEN != '' }}");
    expect(sonar.env).not.toHaveProperty('SONAR_TOKEN');
    const withToken = sonar.steps.filter((step) => step.env?.['SONAR_TOKEN'] !== undefined).map((step) => step.name);
    expect(withToken).toEqual(['Run the Sonar analysis']);
    for (const job of ['nonfunctional', 'sonar', 'secrets']) {
      const checkout = workflow.jobs[job]!.steps.find((step) => step.uses?.startsWith('actions/checkout@'));
      expect(checkout?.with?.['persist-credentials'], job).toBe(false);
    }
  });

  it('a multi project scans the module folders with bandit', () => {
    const workflow = text(generatePy(multi({ quality: ['bandit'] })), '.github/workflows/tests.yml');
    expect(workflow).toMatch(/uv run bandit -c pyproject\.toml -r conftest\.py [a-z]+( [a-z]+)* -q/);
    expect(workflow).not.toContain('bandit -c pyproject.toml -r . ');
  });

  it('everything at once generates in single and multi', () => {
    for (const selection of [single(EVERYTHING), multi(EVERYTHING)]) {
      const tree = generatePy(selection);
      expect(tree.has('AGENTS.md')).toBe(true);
      expect(text(tree, 'README.md')).toContain('## Non-functional tests');
      expect(text(tree, 'README.md')).toContain('## Secret scanning');
      expect(text(tree, 'README.md')).toContain('| `uv run pyright` |');
      expect(text(tree, 'README.md')).toContain('UPDATE_BASELINES=1');
    }
  }, SLOW);
});
