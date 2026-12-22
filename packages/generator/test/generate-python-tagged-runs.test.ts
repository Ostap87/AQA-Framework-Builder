import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { coreSelection, readCombo } from '../../../harness/combo.mjs';
import type { FileTree } from '../src/generate.ts';
import { generatePython } from '../src/python/generate-py.ts';
import { taggedRunsDeselect } from '../src/tagged-runs.ts';
import { option, PYTHON_CATALOG, PYTHON_DEFAULTS } from './fixtures/python-catalog.ts';
import type { Spec } from './fixtures/python-catalog.ts';

// Plan 9b, the shared tagged runs (R-P119..): the `taggedRuns` of the selected variants (the TypeScript field) become
// pytest markers, one `-m "not ..."` default, README rows; the tag `docker` (or the folder docker-tests) brings the
// helper with which the Docker tests skip themselves, or fail on CI.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'python'));
const META = { generatorVersion: '0.1.0' };
const PKG = 'py_defaults';
const TESTCONTAINERS: [string, string] = ['testcontainers', '4.15.0'];
const HELPER = `src/${PKG}/docker/docker_runtime.py`;

type Extra = Partial<Spec> & { id: string };
/** The catalog with more data options built from `extras`. */
const withOptions = (catalog: Catalog, extras: Extra[]): Catalog => ({
  ...catalog,
  options: [...catalog.options, ...extras.map((spec) => option({ step: 'data', name: `Demo ${spec.id}`, module: 'core', ...spec }))],
});
const generateWith = (catalog: Catalog, selection: Selection): FileTree => generatePython(resolve(catalog, selection), TEMPLATES, META);
const single = (...extras: Extra[]): FileTree =>
  generateWith(withOptions(PYTHON_CATALOG, extras), {
    ...PYTHON_DEFAULTS,
    choices: { ...PYTHON_DEFAULTS.choices, data: extras.map((spec) => spec.id) },
  });
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
const DOCKER: Extra = { id: 'containers-demo', packages: [TESTCONTAINERS], taggedRuns: ['docker'] };
const PERF: Extra = { id: 'perf-demo', taggedRuns: ['perf'] };

describe('taggedRunsDeselect', () => {
  it('is empty without tags, `not <tag>` for one and a parenthesised alternative for several', () => {
    expect(taggedRunsDeselect([])).toBe('');
    expect(taggedRunsDeselect(['docker'])).toBe('not docker');
    expect(taggedRunsDeselect(['docker', 'perf'])).toBe('not (docker or perf)');
  });
});

describe('generatePython tagged runs (plan 9b)', () => {
  const docker = single(DOCKER);
  const plain = single({ id: 'containers-demo', packages: [TESTCONTAINERS] });

  it('registers a marker per tag and leaves the tagged tests out of the default run', () => {
    const pyproject = text(docker, 'pyproject.toml');
    expect(pyproject).toMatch(
      /^markers = \[\n {4}"smoke: [^\n]*",\n {4}"docker: left out of the default run \(uv run pytest -m docker\)",\n\]$/m,
    );
    expect(pyproject).toMatch(/^ {4}"--strict-markers",\n {4}# [^\n]*\n {4}"-m",\n {4}"not docker",\n/m);
  });

  it('several tags of several options: one marker each, sorted, and one filter', () => {
    const tree = single(PERF, DOCKER, { id: 'more-containers', packages: [TESTCONTAINERS], taggedRuns: ['docker'] });
    const pyproject = text(tree, 'pyproject.toml');
    expect(pyproject.match(/^ {4}"(docker|perf): /gm)).toEqual(['    "docker: ', '    "perf: ']);
    expect(pyproject.match(/"-m",/g)).toHaveLength(1);
    expect(pyproject).toContain('    "not (docker or perf)",\n');
    const readme = text(tree, 'README.md');
    expect(readme).toContain('| `uv run pytest -m docker` | runs only the tests marked `@pytest.mark.docker`');
    expect(readme).toContain('| `uv run pytest -m perf` | runs only the tests marked `@pytest.mark.perf`');
    expect(readme).toContain('| `uv run pytest` | runs every test except the tagged ones (`docker`, `perf`) |');
  });

  it('the docker tag brings the helper into the framework package: Testcontainers probe, skip with a reason, fail on CI', () => {
    expect(text(docker, `src/${PKG}/docker/__init__.py`)).toContain('"""');
    const helper = text(docker, HELPER);
    expect(helper).toContain('from testcontainers.core.docker_client import DockerClient');
    expect(helper).toContain('def docker_problem(*, cli: bool = False) -> str | None:');
    expect(helper).toContain('def docker_available(*, cli: bool = False) -> bool:');
    expect(helper).toContain('def require_docker(*, cli: bool = False) -> None:');
    expect(helper).toContain('pytest.skip(');
    expect(helper).toContain('pytest.fail(');
    expect(helper).toContain('"REQUIRE_DOCKER"');
    for (const line of helper.split('\n')) expect(line.length).toBeLessThanOrEqual(120);
  });

  it('README: the optional Docker prerequisite, the tagged rows and where the helper is', () => {
    const readme = text(docker, 'README.md');
    expect(readme).toContain('- **Docker** (optional), for the tests that start containers:');
    expect(readme).toContain('| `uv run pytest -m docker` | runs only the tests marked `@pytest.mark.docker`');
    expect(readme).toContain('| `uv run pytest` | runs every test except the tagged ones (`docker`) |');
    expect(readme).not.toContain('| `uv run pytest` | runs every test |');
    expect(readme).toContain(`\`require_docker()\` of \`${HELPER}\``);
  });

  it('a tag other than docker: marker, filter and row, but no helper and no Docker prerequisite', () => {
    const tree = single(PERF);
    expect(text(tree, 'pyproject.toml')).toContain('    "not perf",\n');
    expect([...tree.keys()].filter((path) => path.includes('/docker/'))).toEqual([]);
    expect(text(tree, 'README.md')).not.toMatch(/docker/i);
  });

  it('without tags nothing changes, whatever packages the options bring', () => {
    expect(text(plain, 'pyproject.toml')).not.toMatch(/docker|"-m"/);
    expect(text(plain, 'README.md')).not.toMatch(/docker/i);
    expect(text(plain, 'README.md')).toContain('| `uv run pytest` | runs every test |');
    expect([...docker.keys()].filter((path) => !plain.has(path))).toEqual([`src/${PKG}/docker/__init__.py`, HELPER]);
  });

  it('an option that lists docker-tests without the tag gets the helper; without testcontainers it asks the docker CLI', () => {
    const tree = single({ id: 'cli-demo', templates: ['docker-tests'], taggedRuns: ['security'] });
    const helper = text(tree, HELPER);
    expect(helper).not.toContain('testcontainers');
    expect(helper).toContain('shutil.which("docker")');
    expect(helper).toContain('def require_docker(*, cli: bool = False) -> None:');
    expect(text(tree, 'README.md')).toContain('- **Docker** (optional), for the tests that start containers:');
    expect(text(tree, 'pyproject.toml')).toContain('    "not security",\n');
  });

  it('with Testcontainers the helper can still ask the docker CLI (cli=True)', () => {
    expect(text(docker, HELPER)).toContain('shutil.which("docker")');
  });

  it('pytest-xdist: the tagged runs use one process (-n 0)', async () => {
    const catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'python'));
    const defaults = coreSelection(readCombo(join(ROOT, 'harness', 'combos', 'py-defaults-single.json')).selection as Selection);
    const selection: Selection = {
      ...defaults,
      choices: { ...defaults.choices, runner: ['pytest', 'pytest-xdist'], data: ['containers-demo'] },
    };
    const tree = generateWith(withOptions(catalog, [DOCKER]), selection);
    expect(text(tree, 'pyproject.toml')).toContain('    "docker: left out of the default run (uv run pytest -m docker -n 0)",\n');
    expect(text(tree, 'README.md')).toContain('| `uv run pytest -m docker -n 0` | runs only the tests marked `@pytest.mark.docker`');
  });

  it('multi: the helper is in the core module, the README names its placed path', async () => {
    const catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'python'));
    const defaults = coreSelection(readCombo(join(ROOT, 'harness', 'combos', 'py-defaults-single.json')).selection as Selection);
    const selection: Selection = { ...defaults, structure: 'multi', choices: { ...defaults.choices, data: ['containers-demo'] } };
    const tree = generateWith(withOptions(catalog, [DOCKER]), selection);
    const helper = 'framework/framework-core/src/py_defaults_single_core/docker/docker_runtime.py';
    expect(text(tree, helper)).toContain('def require_docker(*, cli: bool = False) -> None:');
    expect(text(tree, 'pyproject.toml')).toContain('    "not docker",\n');
    expect(text(tree, 'README.md')).toContain(`\`require_docker()\` of \`${helper}\``);
    expect(text(tree, 'README.md')).toContain('`from py_defaults_single_core.docker.docker_runtime import require_docker`');
  });
});
