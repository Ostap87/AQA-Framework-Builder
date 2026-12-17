import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { resolve, validateSelection } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import { PYTHON_DEFAULTS } from './fixtures/python-catalog.ts';

// Plan 9h, stream M1: the Infrastructure step of catalog/python (R-P280..): containers (Docker, Podman), a remote
// Playwright server and the cloud browsers (Azure Playwright Workspaces, BrowserStack, Sauce Labs, TestMu AI).

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'python'));
const META = { generatorVersion: '0.1.0' };
const PKG = 'py_defaults';
const CLOUDS = ['azure-playwright', 'browserstack-web', 'sauce-labs-web', 'testmu-ai-web'];
const ALL = ['docker', 'playwright-server', ...CLOUDS];

let catalog: Catalog;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'python'));
});

const selection = (choices: Record<string, string[]>, extra: Partial<Selection> = {}): Selection => ({
  ...PYTHON_DEFAULTS,
  ...extra,
  choices: { ...PYTHON_DEFAULTS.choices, ...choices },
});
const gen = (choices: Record<string, string[]>, extra: Partial<Selection> = {}): FileTree =>
  generate(resolve(catalog, selection(choices, extra)), TEMPLATES, META);
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
const issueCodes = (choices: Record<string, string[]>): string[] => validateSelection(catalog, selection(choices)).map((i) => i.code);

describe('the Infrastructure step (R-P280)', () => {
  it('comes after CI/CD and before Learning, multi-select, not required, with three groups', () => {
    const step = catalog.steps.find((s) => s.id === 'infrastructure')!;
    expect(step).toMatchObject({ order: 22, select: 'multi', required: false });
    expect(step.title).toEqual({ en: 'Infrastructure', uk: 'Інфраструктура' });
    expect(step.groups?.map((g) => g.id)).toEqual(['containers', 'remote-browsers', 'cloud-browsers']);
    const orders = catalog.steps.map((s) => s.order);
    expect(new Set(orders).size).toBe(orders.length);
    const options = catalog.options.filter((o) => o.step === 'infrastructure');
    expect(options.map((o) => o.id).sort()).toEqual([...ALL, 'podman'].sort());
    expect(options.filter((o) => o.default === true)).toEqual([]);
  });

  it('Docker and Podman exclude each other; the browser options need Playwright web tests', () => {
    expect(issueCodes({ infrastructure: ['docker', 'podman'] })).toContain('SELECTED_DISABLED');
    for (const id of ['playwright-server', ...CLOUDS]) {
      expect(issueCodes({ web: [], infrastructure: [id] }), id).toContain('SELECTED_DISABLED');
      expect(issueCodes({ infrastructure: [id] }), id).toEqual([]);
    }
    // The image is the Playwright one: an API-only project with Playwright's request context is enough, Requests is not.
    expect(issueCodes({ web: [], infrastructure: ['docker'] })).toEqual([]);
    expect(issueCodes({ web: [], api: ['requests'], infrastructure: ['docker'] })).toContain('SELECTED_DISABLED');
  });

  it('the cloud options are tagged cloud, the Playwright server docker; none adds a PyPI package but testcontainers', () => {
    const variant = (id: string) => catalog.options.find((o) => o.id === id)!.versions[0]!;
    for (const id of CLOUDS) expect(variant(id).taggedRuns, id).toEqual(['cloud']);
    expect(variant('playwright-server').taggedRuns).toEqual(['docker']);
    expect(variant('playwright-server').packages).toEqual([{ name: 'testcontainers', version: '4.15.0', dev: true }]);
    for (const id of ['docker', 'podman', ...CLOUDS]) expect(variant(id).packages ?? [], id).toEqual([]);
  });
});

describe('Docker and Podman (R-P281..R-P283)', () => {
  it('the Dockerfile builds on the Playwright Python image of the project and installs Python with uv', () => {
    const dockerfile = text(gen({ infrastructure: ['docker'] }), 'Dockerfile');
    expect(dockerfile).toContain('FROM ghcr.io/astral-sh/uv:0.13.15 AS uv\n');
    expect(dockerfile).toContain('FROM mcr.microsoft.com/playwright/python:v1.66.0-noble\n');
    expect(dockerfile).toContain('COPY --from=uv /uv /uvx /usr/local/bin/\n');
    expect(dockerfile).toContain('RUN uv python install 3.14\n');
    expect(dockerfile).toContain('RUN if [ -f uv.lock ]; then uv sync --locked; else uv sync; fi\n');
    expect(dockerfile).toContain('CMD uv run pytest -m smoke\n');
    expect(dockerfile).not.toContain('msedge');
  });

  it('Poetry and pip install into the image with the Python uv installed', () => {
    const poetry = text(gen({ buildtool: ['poetry'], infrastructure: ['docker'] }), 'Dockerfile');
    expect(poetry).toMatch(/^RUN python3\.14 -m venv \/opt\/poetry && \/opt\/poetry\/bin\/pip install poetry==[0-9.]+ && \/opt\/poetry\/bin\/poetry env use python3\.14 && \/opt\/poetry\/bin\/poetry sync$/m);
    expect(poetry).toContain('CMD /opt/poetry/bin/poetry run pytest -m smoke\n');
    const pip = text(gen({ buildtool: ['pip'], infrastructure: ['docker'] }), 'Dockerfile');
    expect(pip).toMatch(/^RUN python3\.14 -m venv --clear \.venv && \.venv\/bin\/python -m pip install pip==[0-9.]+ && \.venv\/bin\/pip install --group dev$/m);
    expect(pip).toContain('CMD .venv/bin/pytest -m smoke\n');
    const multi = text(gen({ buildtool: ['pip'], infrastructure: ['docker'] }, { structure: 'multi' }), 'Dockerfile');
    expect(multi).toMatch(/^RUN python3\.14 -m venv [^\n]* && \.venv\/bin\/pip install --no-deps -e framework\/framework-core /m);
  });

  it('Microsoft Edge is installed into the image only when it is a chosen browser', () => {
    const dockerfile = text(gen({ browsers: ['chrome', 'edge'], infrastructure: ['docker'] }), 'Dockerfile');
    expect(dockerfile).toContain('RUN uv run playwright install msedge\n');
  });

  it('compose.yaml runs the tests with the variables of the environment; .dockerignore keeps .venv and secrets out', () => {
    const tree = gen({ infrastructure: ['docker'] });
    const compose = text(tree, 'compose.yaml');
    expect(compose).toMatch(/^ {2}tests:\n {4}build: \.\n {4}init: true\n {4}ipc: host\n/m);
    expect(compose).toContain('      - path: .env.${ENV:-dev}\n        required: false\n');
    for (const key of ['ENV', 'BASE_URL', 'API_BASE_URL', 'APP_USERNAME', 'APP_PASSWORD']) expect(compose).toContain(`      - ${key}\n`);
    expect(compose).not.toContain('playwright:');
    expect(compose).not.toContain('CLOUD_BROWSER');
    const ignore = text(tree, '.dockerignore');
    for (const line of ['.venv/', '.env', '.env.*', '!.env.example', '.git/']) expect(ignore.split('\n')).toContain(line);
    const readme = text(tree, 'README.md');
    expect(readme).toContain('## Containers');
    expect(readme).toContain('docker compose run --rm tests');
    expect(readme).not.toContain('podman compose');
  });

  it('Podman gets the same files and a README for podman and the rootless socket', () => {
    const tree = gen({ infrastructure: ['podman'] });
    expect(tree.has('Dockerfile')).toBe(true);
    expect(text(tree, 'compose.yaml')).toContain('podman compose run --rm tests');
    const readme = text(tree, 'README.md');
    expect(readme).toContain('podman compose run --rm tests');
    expect(readme).toContain('TESTCONTAINERS_RYUK_DISABLED=true');
    expect(readme).toContain('DOCKER_HOST');
  });

  it('the files stay at the root of a multi-module project', () => {
    const tree = gen({ infrastructure: ['docker'] }, { structure: 'multi' });
    expect(tree.has('Dockerfile')).toBe(true);
    expect(tree.has('compose.yaml')).toBe(true);
    expect(tree.has('.dockerignore')).toBe(true);
  });
});

describe('the Playwright server (R-P284)', () => {
  let tree: FileTree;
  beforeAll(() => {
    tree = gen({ infrastructure: ['playwright-server'] });
  });

  it('remote_connect_options, the docker test and the Docker helper with testcontainers', () => {
    const module = text(tree, `src/${PKG}/infra/remote_browser.py`);
    expect(module).toContain('def remote_connect_options(endpoint: str) -> dict[str, Any] | None:');
    expect(module).toContain('must be a ws:// or wss:// URL');
    expect(module).toContain('"expose_network": "<loopback>"');
    expect(text(tree, `src/${PKG}/infra/__init__.py`)).toContain('PLAYWRIGHT_VERSION: Final = "1.66.0"');
    const test = text(tree, 'tests/infra/test_playwright_server.py');
    expect(test).toContain('@pytest.mark.smoke');
    expect(test).toContain('@pytest.mark.docker');
    expect(test).toContain('mcr.microsoft.com/playwright/python:v{PLAYWRIGHT_VERSION}-noble');
    expect(test).toContain('require_docker()');
    expect(text(tree, `src/${PKG}/docker/docker_runtime.py`)).toContain('from testcontainers.core.docker_client import DockerClient');
    expect(text(tree, 'pyproject.toml')).toContain('"testcontainers==4.15.0",');
  });

  it('conftest.py connects the browsers when PW_TEST_CONNECT_WS_ENDPOINT is set, without the channel', () => {
    const conftest = text(tree, 'tests/conftest.py');
    expect(conftest).toContain(`from ${PKG}.infra.remote_browser import remote_connect_options\n`);
    expect(conftest).toContain('def connect_options(browser_type_launch_args: dict[str, Any], browser_name: str) -> dict[str, Any] | None:');
    expect(conftest).toContain('    endpoint = os.environ.get("PW_TEST_CONNECT_WS_ENDPOINT", "")\n');
    expect(conftest).toContain('        options = remote_connect_options(endpoint)\n');
    expect(conftest).toContain('"x-playwright-launch-options"');
    expect(conftest).not.toContain('cloud_connect_options');
    expect(text(tree, '.env.example')).toContain('PW_TEST_CONNECT_WS_ENDPOINT=\n');
  });

  it('with Docker, compose.yaml gets the server behind the playwright profile, on the same image', () => {
    const compose = text(gen({ infrastructure: ['docker', 'playwright-server'] }), 'compose.yaml');
    expect(compose).toContain('      - PW_TEST_CONNECT_WS_ENDPOINT\n');
    expect(compose).toMatch(/^ {2}playwright:\n {4}profiles: \[playwright\]\n {4}image: mcr\.microsoft\.com\/playwright\/python:v1\.66\.0-noble\n/m);
    expect(compose).toContain('/tmp/pw/bin/pip install -q playwright==1.66.0 && exec /tmp/pw/bin/playwright run-server --port 3000 --host 0.0.0.0');
  });
});

describe('the cloud browsers (R-P285..R-P290)', () => {
  let tree: FileTree;
  beforeAll(() => {
    tree = gen({ infrastructure: CLOUDS });
  });

  it('a cloud marker out of the default run and a README row', () => {
    const pyproject = text(tree, 'pyproject.toml');
    expect(pyproject).toContain('    "cloud: left out of the default run (uv run pytest -m cloud)",\n');
    expect(pyproject).toContain('    "not cloud",\n');
    expect(text(tree, 'README.md')).toContain('| `uv run pytest -m cloud` |');
  });

  it('CLOUD_BROWSER picks one of the selected clouds; conftest.py asks it first', () => {
    const dispatcher = text(tree, `src/${PKG}/infra/cloud_browser.py`);
    for (const name of ['"azure-playwright"', '"browserstack"', '"sauce-labs"', '"testmu-ai"']) expect(dispatcher).toContain(name);
    expect(dispatcher).toContain('Unknown CLOUD_BROWSER');
    const only = text(gen({ infrastructure: ['testmu-ai-web'] }), `src/${PKG}/infra/cloud_browser.py`);
    expect(only).toContain('"testmu-ai"');
    expect(only).not.toContain('browserstack');
    const conftest = text(tree, 'tests/conftest.py');
    expect(conftest).toContain(`from ${PKG}.infra.cloud_browser import cloud_connect_options\n`);
    expect(conftest).toContain('cloud_connect_options(os.environ, ');
    expect(conftest).toContain('raise pytest.fail.Exception(str(error), pytrace=False) from None');
  });

  it('each cloud has a module, a smoke test with fake credentials and the keys in .env.example', () => {
    const files: [string, string, string[]][] = [
      ['azure_playwright', 'test_azure_playwright', ['PLAYWRIGHT_SERVICE_URL', 'PLAYWRIGHT_SERVICE_ACCESS_TOKEN']],
      ['browserstack', 'test_browserstack', ['BROWSERSTACK_USERNAME', 'BROWSERSTACK_ACCESS_KEY']],
      ['sauce_labs', 'test_sauce_labs', ['SAUCE_USERNAME', 'SAUCE_ACCESS_KEY', 'SAUCE_REGION']],
      ['testmu_ai', 'test_testmu_ai', ['LT_USERNAME', 'LT_ACCESS_KEY']],
    ];
    const env = text(tree, '.env.example');
    expect(env).toContain('CLOUD_BROWSER=\n');
    for (const [module, test, keys] of files) {
      expect(tree.has(`src/${PKG}/infra/${module}.py`), module).toBe(true);
      const smoke = text(tree, `tests/infra/${test}.py`);
      expect(smoke, test).toContain('@pytest.mark.smoke');
      expect(smoke, test).toContain('fake');
      for (const key of keys) expect(env, key).toContain(`${key}=\n`);
    }
    const cloudTest = text(tree, 'tests/infra/test_cloud_browser.py');
    expect(cloudTest).toContain('@pytest.mark.cloud');
    expect(cloudTest).toContain('pytest.fail(');
  });

  it('with Docker, compose.yaml passes the cloud variables through', () => {
    const compose = text(gen({ infrastructure: ['docker', 'browserstack-web'] }), 'compose.yaml');
    for (const key of ['CLOUD_BROWSER', 'BROWSERSTACK_USERNAME', 'BROWSERSTACK_ACCESS_KEY']) expect(compose).toContain(`      - ${key}\n`);
    expect(compose).not.toContain('LT_USERNAME');
  });

  it('multi: the modules go to the core module, the tests to its tests', () => {
    const multi = gen({ infrastructure: ['playwright-server', ...CLOUDS] }, { structure: 'multi' });
    const core = `framework/framework-core/src/${PKG}_core`;
    expect(multi.has(`${core}/infra/cloud_browser.py`)).toBe(true);
    expect(multi.has(`${core}/infra/remote_browser.py`)).toBe(true);
    expect(multi.has('framework/framework-core/tests/infra/test_browserstack.py')).toBe(true);
    expect(text(multi, 'conftest.py')).toContain(`from ${PKG}_core.infra.cloud_browser import cloud_connect_options\n`);
  });

  it('without examples no infrastructure tests are generated', () => {
    const bare = gen({ infrastructure: ['playwright-server', ...CLOUDS] }, { project: { ...PYTHON_DEFAULTS.project, includeExamples: false } });
    expect([...bare.keys()].filter((path) => path.startsWith('tests/infra/') && path !== 'tests/infra/__init__.py')).toEqual([]);
  });
});

describe('without the Infrastructure step', () => {
  it('nothing of it is generated', () => {
    const tree = gen({});
    for (const path of ['Dockerfile', 'compose.yaml', '.dockerignore']) expect(tree.has(path)).toBe(false);
    expect([...tree.keys()].filter((path) => path.includes('/infra/'))).toEqual([]);
    expect(text(tree, 'tests/conftest.py')).not.toContain('connect_options');
  });
});
