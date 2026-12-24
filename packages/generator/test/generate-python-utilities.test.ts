import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { coreSelection, readCombo } from '../../../harness/combo.mjs';
import type { FileTree } from '../src/generate.ts';
import { generatePython } from '../src/python/generate-py.ts';

// Plan 9f, stream K1: the utilities step of the Python catalog.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'python'));

let catalog: Catalog;
let defaults: Selection;
beforeAll(async () => {
  const loaded = await loadCatalogFromDir(join(ROOT, 'catalog', 'python'));
  catalog = { ...loaded, structures: ['single', 'multi'] };
  defaults = coreSelection(readCombo(join(ROOT, 'harness', 'combos', 'py-defaults-single.json')).selection as Selection);
});

const ALL = [
  'tenacity', 'aws-sdk', 'azure-sdk', 'google-cloud', 'minio', 'paramiko', 'beautifulsoup', 'pypdf', 'mailpit',
  'pyjwt', 'joserfc', 'cryptography', 'pytest-mock', 'responses', 'respx', 'time-machine', 'freezegun',
];
const select = (utilities: string[], extra: Partial<Selection> = {}): Selection => ({
  ...defaults,
  ...extra,
  project: { ...defaults.project, ...(extra.project ?? {}) },
  choices: { ...defaults.choices, quality: ['mypy'], utilities },
});
const generatePy = (selection: Selection): FileTree =>
  generatePython(resolve(catalog, selection), TEMPLATES, { generatorVersion: '0.1.0' });
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
const paths = (tree: FileTree, prefix: string): string[] => [...tree.keys()].filter((p) => p.startsWith(prefix)).sort();
const PKG = 'py_defaults_single';
const DOCKER_MARKER = '"docker: left out of the default run';
const DOCKER_FILTER = '    "-m",\n    "not docker",\n';

describe('Python utilities step (plan 9f, K1)', () => {
  it('every utility: the helpers in the framework package and an example test per library', () => {
    const tree = generatePy(select(ALL));
    expect(paths(tree, `src/${PKG}/utilities/`)).toEqual(
      ['__init__', 'mailpit', 'pdf', 's3', 's3_test_server', 'ssh', 'ssh_test_server', 'waiting'].map(
        (name) => `src/${PKG}/utilities/${name}.py`,
      ),
    );
    expect(tree.has(`src/${PKG}/docker/docker_runtime.py`)).toBe(true);
    expect(text(tree, 'tests/utilities/test_gcs.py')).toContain(`from ${PKG}.docker.docker_runtime import container_url, publish_port, require_docker`);
    expect(paths(tree, 'tests/utilities/')).toHaveLength(18);
    expect(text(tree, 'tests/utilities/test_tenacity.py')).toContain(`from ${PKG}.utilities.waiting import`);
    const pyproject = text(tree, 'pyproject.toml');
    expect(pyproject).toContain(DOCKER_MARKER);
    expect(pyproject).toContain(DOCKER_FILTER);
    expect(pyproject).toContain('module = ["google.cloud.storage.*"]\nignore_missing_imports = true');
    for (const pin of ['"boto3==1.45.0"', '"testcontainers==4.15.0"', '"paramiko==5.1.0"', '"requests==2.34.2"']) {
      expect(pyproject).toContain(pin);
    }
  });

  it('a library without helpers: its example test only, no docker marker and no empty helper package', () => {
    const tree = generatePy(select(['pytest-mock', 'freezegun']));
    expect(paths(tree, `src/${PKG}/utilities/`)).toEqual([]);
    expect(paths(tree, 'tests/utilities/')).toEqual([
      'tests/utilities/__init__.py',
      'tests/utilities/test_freezegun.py',
      'tests/utilities/test_pytest_mock.py',
    ]);
    const pyproject = text(tree, 'pyproject.toml');
    expect(pyproject).not.toContain(DOCKER_MARKER);
    expect(pyproject).not.toContain(DOCKER_FILTER);
    expect(pyproject).not.toContain('google.cloud');
  });

  it('one docker option is enough for the tagged run (taggedRuns: docker); the shared Docker helper comes with it', () => {
    const tree = generatePy(select(['mailpit']));
    expect(text(tree, 'pyproject.toml')).toContain(DOCKER_FILTER);
    expect(tree.has(`src/${PKG}/docker/docker_runtime.py`)).toBe(true);
    expect(tree.has(`src/${PKG}/utilities/docker_runtime.py`)).toBe(false);
    expect(tree.has(`src/${PKG}/utilities/s3_test_server.py`)).toBe(false);
  });

  it('without the examples: the helpers only, no utility tests', () => {
    const tree = generatePy(select(ALL, { project: { ...defaults.project, includeExamples: false } }));
    expect(tree.has(`src/${PKG}/utilities/s3.py`)).toBe(true);
    expect(paths(tree, 'tests/utilities/')).toEqual([]);
    expect(text(tree, 'README.md')).toContain('No examples: add your tests.');
  });

  it('multi: the helpers and their tests go to the framework core module', () => {
    const tree = generatePy(select(['tenacity', 'aws-sdk'], { structure: 'multi' }));
    const core = 'framework/framework-core';
    expect(tree.has(`${core}/src/${PKG}_core/utilities/waiting.py`)).toBe(true);
    expect(tree.has(`${core}/src/${PKG}_core/utilities/s3_test_server.py`)).toBe(true);
    expect(text(tree, `${core}/tests/utilities/test_s3.py`)).toContain(`from ${PKG}_core.utilities.s3 import`);
    expect(text(tree, `${core}/tests/utilities/test_s3.py`)).toContain(`from ${PKG}_core.docker.docker_runtime import require_docker`);
    expect(tree.has(`${core}/src/${PKG}_core/docker/docker_runtime.py`)).toBe(true);
    expect(paths(tree, 'src/')).toEqual([]);
    expect(text(tree, 'pyproject.toml')).toContain(DOCKER_FILTER);
    const readme = text(tree, 'README.md');
    expect(readme).toContain(`Helpers in \`${PKG}_core.utilities\` (in the framework core module):`);
    expect(readme).toContain("The examples in the core module's `tests/utilities/`");
  });

  it('README: a utilities section with the selected helpers and the docker run, none without utilities', () => {
    const readme = text(generatePy(select(['tenacity', 'minio'])), 'README.md');
    expect(readme).toContain('## Utilities');
    expect(readme).toContain(`Helpers in \`${PKG}.utilities\`:`);
    expect(readme).toContain('| `waiting` | tenacity |');
    expect(readme).toContain('| `s3_test_server` |');
    expect(readme).not.toContain('| `ssh` |');
    expect(readme).toContain('- S3 objects (the MinIO client)\n');
    expect(readme).toContain('they run only in the `docker` run of the Commands table.');
    expect(readme).toContain('| `uv run pytest -m docker` |');
    expect(text(generatePy(select(['respx'])), 'README.md')).not.toContain('pytest -m docker');
    expect(text(generatePy(select([])), 'README.md')).not.toContain('## Utilities');
  });

  it('README "Run one file": a generated example of the default run, no file without one', () => {
    const noWebApi = { web: [], api: [] };
    const oneFile = (utilities: string[], extra: Partial<Selection> = {}): string | undefined => {
      const selection = select(utilities, extra);
      const tree = generatePy({ ...selection, choices: { ...selection.choices, ...noWebApi } });
      const line = text(tree, 'README.md').split('\n').find((l) => l.startsWith('Run one '))!;
      const file = /`uv run pytest ([^`]+\.py)`/.exec(line)?.[1];
      if (file !== undefined) expect(tree.has(file)).toBe(true);
      else expect(line).toBe('Run one test: `uv run pytest -k "<part of a test name>"`.');
      return file;
    };
    expect(oneFile(['aws-sdk', 'respx', 'tenacity'])).toBe('tests/utilities/test_tenacity.py');
    // A file with Docker tests only when nothing else is left: its smoke test runs; the Mailpit file has none.
    expect(oneFile(['aws-sdk', 'mailpit'])).toBe('tests/utilities/test_s3.py');
    expect(oneFile(['mailpit'])).toBeUndefined();
    expect(oneFile(ALL, { project: { ...defaults.project, includeExamples: false } })).toBeUndefined();
    expect(oneFile(['freezegun'], { structure: 'multi' })).toBe('framework-core/tests/utilities/test_freezegun.py');
  });

  it('without the examples: no Docker paragraph of the utilities, the tagged run stays (R-P123)', () => {
    const tree = generatePy(select(['minio'], { project: { ...defaults.project, includeExamples: false } }));
    expect(text(tree, 'README.md')).not.toContain('**Tests that need Docker.**');
    expect(text(tree, 'pyproject.toml')).toContain(DOCKER_FILTER);
    expect(tree.has(`src/${PKG}/docker/docker_runtime.py`)).toBe(true);
  });

  it('.env.example: the S3 keys commented out with aws-sdk only', () => {
    const env = text(generatePy(select(['aws-sdk'])), '.env.example');
    expect(env).toContain('# S3_ENDPOINT=\n# S3_REGION=\n');
    expect(env).toContain('read straight from the environment variables by utilities/s3.py (env.py copies');
    expect(text(generatePy(select(['minio'])), '.env.example')).not.toContain('S3_');
  });
});
