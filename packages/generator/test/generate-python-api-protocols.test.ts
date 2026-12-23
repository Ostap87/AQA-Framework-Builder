import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { coreSelection, readCombo } from '../../../harness/combo.mjs';
import type { FileTree } from '../src/generate.ts';
import { generatePython } from '../src/python/generate-py.ts';

// Plan 9c, stream H: the API options beyond the first two and the protocols step of the Python catalog.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'python'));

let catalog: Catalog;
let defaults: Selection;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'python'));
  defaults = coreSelection(readCombo(join(ROOT, 'harness', 'combos', 'py-defaults-single.json')).selection as Selection);
});

const PKG = 'py_defaults_single';
const PROTOCOLS = [
  'gql', 'grpc', 'protobuf', 'avro', 'kafka', 'rabbitmq', 'websockets', 'playwright-websocket', 'soap', 'fhir',
  'streaming-manifests',
];
const API = ['playwright-request', 'httpx', 'pact', 'deepdiff', 'schemathesis', 'openapi'];

const select = (
  choices: Record<string, string[]>,
  more: { structure?: 'multi'; includeExamples?: boolean } = {},
): Selection => ({
  ...defaults,
  ...(more.structure === undefined ? {} : { structure: more.structure }),
  project: { ...defaults.project, ...(more.includeExamples === undefined ? {} : { includeExamples: more.includeExamples }) },
  choices: { ...defaults.choices, ...choices },
});
const generatePy = (selection: Selection): FileTree =>
  generatePython(resolve(catalog, selection), TEMPLATES, { generatorVersion: '0.1.0' });
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
const paths = (tree: FileTree): string[] => [...tree.keys()];

describe('Python protocols step (plan 9c, stream H)', () => {
  it('every protocol brings its client under protocols/ and its tests under tests/protocols/', () => {
    const tree = generatePy(select({ protocols: PROTOCOLS }));
    for (const dir of ['graphql', 'grpc', 'protobuf', 'avro', 'kafka', 'rabbitmq', 'websocket', 'soap', 'fhir', 'streaming']) {
      expect(paths(tree).some((p) => p.startsWith(`src/${PKG}/protocols/${dir}/`))).toBe(true);
    }
    for (const test of ['graphql', 'grpc', 'protobuf', 'avro', 'kafka', 'rabbitmq', 'websocket', 'soap', 'fhir', 'streaming']) {
      expect(tree.has(`tests/protocols/test_${test}.py`)).toBe(true);
    }
    expect(tree.has(`src/${PKG}/pages/websocket/route_websocket.py`)).toBe(true);
    expect(tree.has('tests/web/test_websocket_route.py')).toBe(true);
  });

  it('without a protocol option there is no protocols package and no docker marker', () => {
    const tree = generatePy(defaults);
    expect(paths(tree).filter((p) => p.includes('/protocols/') || p.includes('websocket'))).toEqual([]);
    expect(text(tree, 'pyproject.toml')).not.toContain('docker');
  });

  it('kafka and rabbitmq are tagged docker: the shared marker, addopts filter and require_docker() helper', () => {
    for (const protocol of ['kafka', 'rabbitmq']) {
      const tree = generatePy(select({ protocols: [protocol] }));
      const pyproject = text(tree, 'pyproject.toml');
      expect(pyproject).toContain('"docker: left out of the default run (uv run pytest -m docker)",');
      expect(pyproject).toContain('    "-m",\n    "not docker",\n');
      expect(tree.has(`src/${PKG}/docker/docker_runtime.py`)).toBe(true);
      expect(paths(tree).filter((p) => p.endsWith('/protocols/docker_runtime.py'))).toEqual([]);
      const test = text(tree, `tests/protocols/test_${protocol}.py`);
      expect(test).toContain(`from ${PKG}.docker.docker_runtime import (\n    publish_port,\n    require_docker,\n)\n`);
      expect(test).toContain('    require_docker()\n');
    }
    const multi = generatePy(select({ protocols: ['kafka', 'rabbitmq'] }, { structure: 'multi' }));
    expect(multi.has(`framework/framework-core/src/${PKG}_core/docker/docker_runtime.py`)).toBe(true);
    expect(text(multi, `tests/protocols-tests/${PKG}_protocols_tests/test_kafka.py`)).toContain(
      `from ${PKG}_core.docker.docker_runtime import (\n`,
    );
    expect(text(generatePy(select({ protocols: ['grpc', 'soap'] })), 'pyproject.toml')).not.toContain('not docker');
  });

  it('without examples a protocol keeps its client but no test', () => {
    const tree = generatePy(select({ protocols: ['grpc', 'kafka'] }, { includeExamples: false }));
    expect(paths(tree).filter((p) => p.startsWith('tests/protocols/'))).toEqual([]);
    expect(tree.has(`src/${PKG}/protocols/grpc/grpc_client.py`)).toBe(true);
    expect(tree.has(`src/${PKG}/protocols/kafka/kafka_client.py`)).toBe(true);
  });

  it('multi: protocols go to framework-protocols and protocols-tests, the WebSocket mock to the ui module', () => {
    const tree = generatePy(select({ protocols: ['websockets', 'playwright-websocket'] }, { structure: 'multi' }));
    const multiPkg = (module: string): string => `${PKG}_${module}`;
    expect(tree.has(`framework/framework-protocols/src/${multiPkg('protocols')}/protocols/websocket/websocket_client.py`)).toBe(
      true,
    );
    expect(tree.has(`tests/protocols-tests/${multiPkg('protocols_tests')}/test_websocket.py`)).toBe(true);
    expect(tree.has(`framework/framework-ui/src/${multiPkg('ui')}/pages/websocket/route_websocket.py`)).toBe(true);
    expect(text(tree, 'pyproject.toml')).toContain('"framework/framework-protocols",');
  });
});

describe('Python API options (plan 9c, stream H)', () => {
  it('the api package comes with any API option; the shared paths only with an HTTP client', () => {
    const pactOnly = generatePy(select({ web: [], api: ['pact'] }));
    expect(pactOnly.has(`src/${PKG}/api/__init__.py`)).toBe(true);
    expect(pactOnly.has(`src/${PKG}/api/pact/contract.py`)).toBe(true);
    expect(pactOnly.has(`src/${PKG}/api/paths.py`)).toBe(false);
    const httpxOnly = generatePy(select({ web: [], api: ['httpx'] }));
    expect(httpxOnly.has(`src/${PKG}/api/paths.py`)).toBe(true);
    expect(httpxOnly.has(`src/${PKG}/api/api_client.py`)).toBe(false);
    const none = generatePy(select({ web: ['playwright-web'], api: [] }));
    expect(paths(none).filter((p) => p.startsWith(`src/${PKG}/api/`) || p.startsWith('tests/api/'))).toEqual([]);
  });

  it('the README tree of a single project lists api/ and protocols/ only when they exist', () => {
    const tree = (choices: Record<string, string[]>): string => {
      const readme = text(generatePy(select(choices)), 'README.md');
      return readme.slice(readme.indexOf('```text'), readme.indexOf('```', readme.indexOf('```text') + 3));
    };
    const protocols = tree({ web: [], api: [], protocols: ['soap'] });
    expect(protocols).toMatch(/│ {3}[├└]── protocols\/ /);
    expect(protocols).toContain(': protocols/, test_config.py');
    expect(protocols).not.toContain('api/');
    const api = tree({ web: [], api: ['httpx'], protocols: [] });
    expect(api).toMatch(/│ {3}[├└]── api\/ /);
    expect(api).not.toContain('protocols/');
  });

  it('the TUTORIAL tests row names tests/protocols/ only with the protocols package, in both languages', () => {
    const row = (choices: Record<string, string[]>, learning: string, structure?: 'multi'): string => {
      const tutorial = text(generatePy(select({ ...choices, learning: [learning] }, structure ? { structure } : {})), 'TUTORIAL.md');
      return tutorial.split('\n').find((l) => /^\| (The tests|Тести) \|/.test(l)) ?? '';
    };
    expect(row({ protocols: ['soap'] }, 'tutorial-en')).toContain(', protocol tests in `tests/protocols/`');
    expect(row({ protocols: ['soap'] }, 'tutorial-uk')).toContain(', тести протоколів — у `tests/protocols/`');
    expect(row({ protocols: ['soap'] }, 'tutorial-en', 'multi')).toContain('`tests/protocols/`');
    expect(text(generatePy(select({ protocols: ['soap'], learning: ['tutorial-en'] }, { structure: 'multi' })), 'TUTORIAL.md')).toContain(
      '- `tests/protocols/` → ',
    );
    expect(row({ protocols: ['playwright-websocket'] }, 'tutorial-en')).not.toContain('tests/protocols/');
    expect(row({ protocols: [] }, 'tutorial-uk')).not.toContain('tests/protocols/');
  });

  it('pact: the root conftest sets PACT_DO_NOT_TRACK before a test module imports pact', () => {
    const line = 'os.environ.setdefault("PACT_DO_NOT_TRACK", "true")';
    const single = text(generatePy(select({ api: ['pact'] })), 'tests/conftest.py');
    expect(single).toContain('\nimport os\n');
    expect(single).toContain(line);
    expect(text(generatePy(select({ api: ['pact'] }, { structure: 'multi' })), 'conftest.py')).toContain(line);
    expect(text(generatePy(select({ api: ['httpx'] })), 'tests/conftest.py')).not.toMatch(/PACT_DO_NOT_TRACK|import os/);
  });

  it('pact and schemathesis ignore what they write: pacts/ and .hypothesis/', () => {
    const gitignore = (api: string[]): string => text(generatePy(select({ api })), '.gitignore');
    expect(gitignore(['pact'])).toContain('\npacts/\n');
    expect(gitignore(['schemathesis'])).toContain('\n.hypothesis/\n');
    expect(gitignore(['playwright-request'])).not.toMatch(/pacts\/|\.hypothesis\//);
  });

  it('schemathesis and openapi share the users spec; each brings it alone', () => {
    for (const api of [['schemathesis'], ['openapi']]) {
      expect(generatePy(select({ api })).has(`src/${PKG}/api/openapi/users.yaml`)).toBe(true);
    }
    const both = generatePy(select({ api: ['schemathesis', 'openapi'] }));
    expect(paths(both).filter((p) => p.endsWith('/users.yaml'))).toEqual([`src/${PKG}/api/openapi/users.yaml`]);
  });

  it('openapi: the committed client is excluded from ruff and relaxed for mypy', () => {
    const pyproject = text(generatePy(select({ api: ['openapi'], quality: ['ruff', 'mypy'] })), 'pyproject.toml');
    expect(pyproject).toContain('extend-exclude = ["**/api/openapi/users_client"]');
    expect(pyproject).toContain(
      `module = ["${PKG}.api.openapi.users_client", "${PKG}.api.openapi.users_client.*"]\nignore_errors = true`,
    );
    expect(text(generatePy(defaults), 'pyproject.toml')).not.toContain('users_client');
  });

  it('openapi: the regenerate command runs the script in single and the module in multi', () => {
    const single = text(generatePy(select({ api: ['openapi'] })), `src/${PKG}/api/openapi/regenerate.py`);
    expect(single).toContain(`    uv run python src/${PKG}/api/openapi/regenerate.py\n`);
    const multi = generatePy(select({ api: ['openapi'] }, { structure: 'multi' }));
    const regenerate = text(multi, `framework/framework-api/src/${PKG}_api/api/openapi/regenerate.py`);
    expect(regenerate).toContain(`    uv run python -m ${PKG}_api.api.openapi.regenerate\n`);
  });

  it('every API option works with Poetry and pip in multi', () => {
    for (const tool of ['poetry', 'pip']) {
      const tree = generatePy(select({ buildtool: [tool], api: API, protocols: PROTOCOLS }, { structure: 'multi' }));
      expect(tree.has(`tests/api-tests/${PKG}_api_tests/test_users_pact.py`)).toBe(true);
      expect(text(tree, 'pyproject.toml')).not.toContain('uv run');
    }
  });

  it('openapi: the post hooks run the ruff of the environment, pinned as the ruff option pins it', () => {
    const ruffOf = (id: string): string | undefined =>
      catalog.options.find((o) => o.id === id)?.versions[0]?.packages?.find((p) => p.name === 'ruff')?.version;
    expect(ruffOf('openapi')).toBeDefined();
    expect(ruffOf('openapi')).toBe(ruffOf('ruff'));
  });

  it('openapi: the client check is a CI step, not a test; without examples there is no test file', () => {
    const single = generatePy(select({ api: ['openapi'] }));
    expect(text(single, `tests/api/test_openapi_client.py`)).not.toContain('differences');
    expect(text(single, '.github/workflows/tests.yml')).toContain(
      `run: uv run python src/${PKG}/api/openapi/regenerate.py --check\n`,
    );
    const multi = generatePy(select({ api: ['openapi'], ci: ['jenkins'] }, { structure: 'multi' }));
    expect(text(multi, 'Jenkinsfile')).toContain(`uv run python -m ${PKG}_api.api.openapi.regenerate --check`);
    const bare = generatePy(select({ api: ['openapi'] }, { includeExamples: false }));
    expect(bare.has('tests/api/test_openapi_client.py')).toBe(false);
    expect(text(bare, '.github/workflows/tests.yml')).toContain('regenerate.py --check');
    expect(text(generatePy(defaults), '.github/workflows/tests.yml')).not.toContain('--check');
  });

  it('schemathesis: the tests are tagged property, left out by default and run by the CI with the full suite', () => {
    const tree = generatePy(select({ api: ['schemathesis'], ci: ['teamcity'] }));
    expect(text(tree, 'tests/api/test_users_schemathesis.py')).toContain('\npytestmark = pytest.mark.property\n');
    expect(text(tree, 'pyproject.toml')).toContain('"-m",\n    "not property",');
    expect(text(tree, '.teamcity/settings.kts')).toContain('pytest -m property --junitxml=test-results/junit-property.xml');
    expect(text(tree, '.teamcity/settings.kts')).toContain('test-results/junit*.xml');
    const bare = generatePy(select({ api: ['schemathesis'] }, { includeExamples: false }));
    expect(text(bare, '.github/workflows/tests.yml')).not.toContain('-m property');
  });

  it('openapi with Poetry: requires-python caps below 4, as openapi-python-client requires', () => {
    for (const options of [{}, { structure: 'multi' as const }]) {
      const pyproject = text(generatePy(select({ buildtool: ['poetry'], api: ['openapi'] }, options)), 'pyproject.toml');
      expect(pyproject).toContain('requires-python = ">=3.14,<4"\n');
    }
  });

});

describe('Python README of the API and protocol modules (plan 9c, stream H)', () => {
  it('lists the chosen modules by import package and the docker run, only when chosen', () => {
    const multi = generatePy(select({ api: ['openapi'], protocols: ['kafka', 'playwright-websocket'] }, { structure: 'multi' }));
    const readme = text(multi, 'README.md');
    expect(readme).toContain(`- **openapi-python-client** (\`${PKG}_api.api.openapi\`)`);
    expect(readme).toContain(`\`uv run python -m ${PKG}_api.api.openapi.regenerate\``);
    expect(readme).toContain(`- **Kafka** (\`${PKG}_protocols.protocols.kafka.kafka_client\`)`);
    expect(readme).toContain(`(\`${PKG}_ui.pages.websocket.route_websocket\`)`);
    expect(readme).toContain('| `uv run pytest -m docker` | runs only the tests marked `@pytest.mark.docker`');
    const noExamples = text(generatePy(select({ protocols: ['kafka'] }, { includeExamples: false })), 'README.md');
    expect(noExamples).toContain('## Protocol modules');
    const plain = text(generatePy(defaults), 'README.md');
    expect(plain).not.toMatch(/## API modules|## Protocol modules/);
  });
});
