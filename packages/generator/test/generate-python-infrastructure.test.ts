import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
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
  it('comes after CI/CD and before Learning, multi-select, not required, with five groups', () => {
    const step = catalog.steps.find((s) => s.id === 'infrastructure')!;
    expect(step).toMatchObject({ order: 22, select: 'multi', required: false });
    expect(step.title).toEqual({ en: 'Infrastructure', uk: 'Інфраструктура' });
    expect(step.groups?.map((g) => g.id)).toEqual(['containers', 'remote-browsers', 'cloud-browsers', 'auth', 'secrets']);
    const orders = catalog.steps.map((s) => s.order);
    expect(new Set(orders).size).toBe(orders.length);
    // M2 (R-P300) adds the identity providers and the secret stores to the step.
    const m2 = ['auth-client', 'auth0', 'okta', 'keycloak', 'entra-id', 'generic-oidc', 'hashicorp-vault', 'aws-secrets-manager'];
    const options = catalog.options.filter((o) => o.step === 'infrastructure' && !m2.includes(o.id));
    expect(options.map((o) => o.id).sort()).toEqual([...ALL, 'podman', 'selenium-grid'].sort());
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
    expect(dockerfile).toContain('RUN install -d -o pwuser -g pwuser /tests /opt/uv-python\nENV ');
    expect(dockerfile).toContain('USER pwuser\nRUN uv python install 3.14\nWORKDIR /tests\nCOPY --chown=pwuser:pwuser . .\n');
    expect(dockerfile).toContain('RUN if [ -f uv.lock ]; then uv sync --locked; else uv sync; fi\n');
    expect(dockerfile).toContain('CMD uv run pytest -m smoke\n');
    expect(dockerfile).not.toContain('msedge');
    expect(dockerfile).not.toContain('USER root');
    expect(dockerfile).toContain('docker build -t py-defaults . && docker run --rm --shm-size=2g py-defaults\n');
  });

  it('the image name of the build hint has no trailing dash (QM1-4)', () => {
    const project = { ...PYTHON_DEFAULTS.project, artifactId: 'my-tests--' };
    const dockerfile = text(gen({ infrastructure: ['docker'] }, { project }), 'Dockerfile');
    expect(dockerfile).toContain('docker build -t my-tests . && docker run --rm --shm-size=2g my-tests\n');
  });

  it('Poetry and pip install into the image with the Python uv installed', () => {
    const poetry = text(gen({ buildtool: ['poetry'], infrastructure: ['docker'] }), 'Dockerfile');
    expect(poetry).toMatch(/^RUN python3\.14 -m venv \/opt\/poetry && \/opt\/poetry\/bin\/pip install poetry==[0-9.]+ && \/opt\/poetry\/bin\/poetry env use python3\.14 && \/opt\/poetry\/bin\/poetry sync$/m);
    expect(poetry).toContain('CMD /opt/poetry/bin/poetry run pytest -m smoke\n');
    expect(poetry).toContain('RUN install -d -o pwuser -g pwuser /tests /opt/uv-python /opt/poetry\n');
    const pip = text(gen({ buildtool: ['pip'], infrastructure: ['docker'] }), 'Dockerfile');
    expect(pip).toMatch(/^RUN python3\.14 -m venv --clear \.venv && \.venv\/bin\/python -m pip install pip==[0-9.]+ && \.venv\/bin\/pip install --group dev$/m);
    expect(pip).toContain('CMD .venv/bin/pytest -m smoke\n');
    const multi = text(gen({ buildtool: ['pip'], infrastructure: ['docker'] }, { structure: 'multi' }), 'Dockerfile');
    expect(multi).toMatch(/^RUN python3\.14 -m venv [^\n]* && \.venv\/bin\/pip install --no-deps -e framework\/framework-core /m);
  });

  it('Microsoft Edge is installed into the image only when it is a chosen browser', () => {
    const dockerfile = text(gen({ browsers: ['chrome', 'edge'], infrastructure: ['docker'] }), 'Dockerfile');
    expect(dockerfile).toContain('USER root\nRUN .venv/bin/playwright install msedge\nUSER pwuser\nCMD uv run pytest -m smoke\n');
  });

  it('compose.yaml runs the tests with the variables of the environment; .dockerignore keeps .venv and secrets out', () => {
    const tree = gen({ infrastructure: ['docker'] });
    const compose = text(tree, 'compose.yaml');
    expect(compose).toMatch(/^ {2}tests:\n {4}build: \.\n {4}init: true\n {4}# [^\n]*\n {4}shm_size: 2g\n/m);
    expect(compose).not.toContain('ipc:');
    expect(compose).toContain('      - ENV=${ENV:-dev}\n      # The image has Playwright\'s own browsers only: a PW_CHANNEL of .env.<ENV> (e.g. chrome) is cleared.\n      - PW_CHANNEL=\n');
    expect(compose).toContain('      - path: .env.${ENV:-dev}\n        required: false\n');
    // The effective values are checked in generate-compose-env.test.ts.
    expect(compose).toContain('      - path: compose.env\n');
    expect(compose).not.toContain('playwright:');
    const names = text(tree, 'compose.env').split('\n').filter((line) => /^[A-Z]/.test(line));
    expect(names).toEqual(['BASE_URL', 'API_BASE_URL', 'APP_USERNAME', 'APP_PASSWORD']);
    const ignore = text(tree, '.dockerignore');
    const secrets = ['.env', '.env.*', '!.env.example', '.envrc', '*.pem', '*.key', '*.p12', '*.pfx', '.netrc', '.pypirc', 'pip.conf', 'secrets/', '.auth/'];
    const caches = ['**/__pycache__/', '**/*.py[co]', '**/.pytest_cache/', '**/.mypy_cache/', '**/.ruff_cache/'];
    for (const line of ['.venv/', '.git/', ...secrets, ...caches]) expect(ignore.split('\n')).toContain(line);
    const readme = text(tree, 'README.md');
    expect(readme).toContain('## Containers');
    expect(readme).toContain('docker compose run --rm tests');
    expect(readme).not.toContain('podman compose');
    expect(readme).toContain('so `compose.yaml` clears `PW_CHANNEL`');
    expect(readme).toContain('The tests run as the unprivileged `pwuser` of the image');
  });

  it('with an identity provider, compose.env names every AUTH_* key, without a value (R-P682, R-YR20)', () => {
    const tree = gen({ infrastructure: ['docker', 'keycloak'] });
    const names = text(tree, 'compose.env').split('\n');
    const read = [...text(tree, `src/${PKG}/auth/providers.py`).matchAll(/value\("(AUTH_\w+)"/g)].map((match) => match[1]);
    expect(read).toContain('AUTH_PASSWORD');
    expect(names.filter((key) => key.startsWith('AUTH_')).sort()).toEqual([...read, 'AUTH_STORAGE_KEY'].sort());
    expect(text(tree, `src/${PKG}/auth/fixtures.py`)).toContain('os.environ.get("AUTH_STORAGE_KEY", "")');
    expect(text(tree, 'README.md')).toContain('named in `compose.env` wins over the file');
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
    expect(module).toContain('def remote_connect_options(endpoint: str) -> ConnectOptions | None:');
    expect(module).toContain('must be a ws:// or wss:// URL');
    expect(module).toContain('LOCAL_HOSTS: Final = ("localhost", "127.0.0.1", "::1")');
    expect(module).toContain('    return ConnectOptions(endpoint=endpoint, expose_network="<loopback>")\n');
    const init = text(tree, `src/${PKG}/infra/__init__.py`);
    expect(init).toContain('PLAYWRIGHT_VERSION: Final = "1.66.0"');
    expect(init).toContain('class ConnectOptions(dict[str, Any]):');
    expect(init).toContain('    __str__ = __repr__\n');
    const test = text(tree, 'tests/infra/test_playwright_server.py');
    expect(test).toContain('@pytest.mark.smoke');
    expect(test).toContain('@pytest.mark.docker');
    expect(test).toContain('mcr.microsoft.com/playwright/python:v{PLAYWRIGHT_VERSION}-noble');
    expect(test).toContain('require_docker()');
    expect(test).toContain('def test_ws_is_for_local_hosts_only_and_a_server_elsewhere_gets_no_address_of_this_machine()');
    expect(test).toContain('def test_errors_and_the_repr_name_the_scheme_and_the_host_only()');
    expect(test).toContain('.with_kwargs(user="pwuser", working_dir="/home/pwuser", init=True, shm_size="2g")');
    expect(test).toContain('pip install -q --no-deps --only-binary=:all: playwright=={PLAYWRIGHT_VERSION}');
    expect(text(tree, `src/${PKG}/docker/docker_runtime.py`)).toContain('from testcontainers.core.docker_client import DockerClient');
    expect(text(tree, 'pyproject.toml')).toContain('"testcontainers==4.15.0",');
  });

  it('conftest.py connects the browsers when PW_TEST_CONNECT_WS_ENDPOINT is set, without the channel', () => {
    const conftest = text(tree, 'tests/conftest.py');
    expect(conftest).toContain(`from ${PKG}.infra import SECRET_VARIABLES, ConnectOptions, connect\nfrom ${PKG}.infra.redact import final_redaction, redaction_hooks\nfrom ${PKG}.infra.remote_browser import remote_connect_options\n`);
    // No browser_name without a cloud: Vulture finds an unused parameter (QA 9h QH-9).
    expect(conftest).toContain('def connect_options(browser_type_launch_args: dict[str, Any]) -> ConnectOptions | None:');
    expect(conftest).not.toContain('browser_name');
    expect(text(gen({ infrastructure: ['playwright-server', 'azure-playwright'] }), 'tests/conftest.py')).toContain(
      'def connect_options(browser_type_launch_args: dict[str, Any], browser_name: str) -> ConnectOptions | None:',
    );
    expect(conftest).toContain('    return ConnectOptions({**options, "headers": headers})\n');
    expect(conftest).toContain('    endpoint = os.environ.get("PW_TEST_CONNECT_WS_ENDPOINT", "")\n');
    expect(conftest).toContain('        options = remote_connect_options(endpoint)\n');
    expect(conftest).toContain('"x-playwright-launch-options"');
    expect(conftest).not.toContain('cloud_connect_options');
    expect(text(tree, '.env.example')).toContain('PW_TEST_CONNECT_WS_ENDPOINT=\n');
  });

  it('a host written as a number is no service name: plain ws:// is refused for it (QM1-R-3)', () => {
    const module = text(tree, `src/${PKG}/infra/remote_browser.py`);
    expect(module).toContain('_SERVICE_NAME: Final = re.compile(r"^(?=[a-z0-9-]*[a-z])(?!0x[0-9a-f]+$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$")');
    const test = text(tree, 'tests/infra/test_playwright_server.py');
    for (const host of ['ws://167772165:3000/', 'ws://0x7f000001/']) expect(test).toContain(`"${host}"`);
    expect(text(tree, 'README.md')).toContain('any such name your resolver knows counts as local');
  });

  it('with Docker, compose.yaml gets the server behind the playwright profile, on the same image', () => {
    const tree = gen({ infrastructure: ['docker', 'playwright-server'] });
    const compose = text(tree, 'compose.yaml');
    expect(text(tree, 'compose.env')).toMatch(/^PW_TEST_CONNECT_WS_ENDPOINT$/m);
    expect(compose).toMatch(/^ {2}playwright:\n {4}profiles: \[playwright\]\n {4}image: mcr\.microsoft\.com\/playwright\/python:v1\.66\.0-noble\n/m);
    expect(compose).toContain('/tmp/pw/bin/pip install -q --no-deps --only-binary=:all: playwright==1.66.0 && exec /tmp/pw/bin/playwright run-server --port 3000 --host 0.0.0.0');
    // Quoted: ":all: " would make the item a mapping.
    const command = (parse(compose) as { services: { playwright: { command: unknown[] } } }).services.playwright.command;
    expect(command.every((part) => typeof part === 'string')).toBe(true);
    // No authentication: the port is for this machine only (RM1-2).
    expect(compose).toContain('    ports:\n      - "127.0.0.1:3000:3000"\n');
    expect(compose).not.toContain('ipc:');
    expect(text(gen({ infrastructure: ['docker', 'playwright-server'] }), 'README.md')).toContain('The server has no authentication');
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
    expect(conftest).toContain(`from ${PKG}.infra import SECRET_VARIABLES, ConnectOptions, connect\nfrom ${PKG}.infra.cloud_browser import cloud_connect_options\nfrom ${PKG}.infra.redact import final_redaction, redaction_hooks\n`);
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

  it('every cloud returns ConnectOptions, whose repr hides the keys; the smoke tests check it (RM1-1)', () => {
    for (const module of ['azure_playwright', 'browserstack', 'sauce_labs', 'testmu_ai']) {
      expect(text(tree, `src/${PKG}/infra/${module}.py`), module).toMatch(/\) -> ConnectOptions:\n/);
      expect(text(tree, `src/${PKG}/infra/${module}.py`), module).toContain('return ConnectOptions(');
    }
    for (const test of ['test_azure_playwright', 'test_browserstack', 'test_sauce_labs', 'test_testmu_ai']) {
      expect(text(tree, `tests/infra/${test}.py`), test).toMatch(/^    assert repr\(options\) == str\(options\) == /m);
    }
    expect(text(tree, `src/${PKG}/infra/cloud_browser.py`)).toContain('CLOUDS: dict[str, CloudConnect] = {');
  });

  it('the frames that hold a key hide their locals from pytest (--showlocals) (RM1-1)', () => {
    const all = gen({ infrastructure: ['playwright-server', ...CLOUDS] });
    const hidden = /"""\n    __tracebackhide__ = True  # pytest prints no local of this frame/;
    for (const module of ['azure_playwright', 'browserstack', 'sauce_labs', 'testmu_ai', 'cloud_browser', 'remote_browser']) {
      expect(text(all, `src/${PKG}/infra/${module}.py`), module).toMatch(hidden);
    }
    expect(text(all, `src/${PKG}/infra/sauce_labs.py`).match(/__tracebackhide__ = True/g)).toHaveLength(2);
    expect(text(all, `src/${PKG}/infra/__init__.py`).match(/__tracebackhide__ = True/g)).toHaveLength(4);
    expect(text(all, 'tests/conftest.py')).toMatch(hidden);
  });

  it('the browsers connect through connect(), whose failure names no key (QM1-R-1)', () => {
    const init = text(tree, `src/${PKG}/infra/__init__.py`);
    expect(init).toContain('def connect(browser_type: BrowserType, options: ConnectOptions) -> Browser:');
    expect(init).toContain('raise ConnectionError(f"{browser_type.name} could not connect to {options.shown_endpoint()}: {reason}") from None');
    expect(text(tree, 'tests/infra/test_cloud_browser.py')).toContain('    browser = connect(browser_type, connect_options)\n');
    const conftest = text(tree, 'tests/conftest.py');
    expect(conftest).toMatch(/^def launch_browser\(\n/m);
    expect(conftest).toContain('        return connect(browser_type, ConnectOptions({**connect_options, "headers": headers}))\n');
    expect(conftest).not.toContain('browser_type.connect(');
  });

  it('conftest.py masks the cloud keys in every report and prints no dict diff of ConnectOptions (QM1-R-1, QM1-R-2)', () => {
    const conftest = text(tree, 'tests/conftest.py');
    expect(conftest).toContain('\npytest_runtest_makereport, pytest_assertrepr_compare = redaction_hooks(SECRET_VARIABLES, hidden=(ConnectOptions,))\npytest_runtest_logreport, pytest_collectreport = final_redaction(SECRET_VARIABLES)\n');
    const redact = text(tree, `src/${PKG}/infra/redact.py`);
    expect(redact).toContain('def redaction_hooks(names: Iterable[str], hidden: tuple[type, ...] = ()) -> tuple[MakeReport, AssertReprCompare]:');
    expect(redact).toContain('    @pytest.hookimpl(wrapper=True, trylast=True)\n');
    expect(redact).toContain('    report.sections = [(title, redact(content, secrets)) for title, content in report.sections]\n');
    expect(redact).toContain('            return [f"{left!r} {op} {right!r}"]\n');
    const init = text(tree, `src/${PKG}/infra/__init__.py`);
    for (const key of ['PLAYWRIGHT_SERVICE_ACCESS_TOKEN', 'BROWSERSTACK_USERNAME', 'BROWSERSTACK_ACCESS_KEY', 'SAUCE_USERNAME', 'SAUCE_ACCESS_KEY', 'LT_USERNAME', 'LT_ACCESS_KEY']) expect(init).toContain(`    "${key}",\n`);
    expect(text(gen({ infrastructure: ['testmu-ai-web'] }), `src/${PKG}/infra/__init__.py`)).toContain('SECRET_VARIABLES: Final = (\n    # TestMu AI: the user name and the access key\n    "LT_USERNAME",\n    "LT_ACCESS_KEY",\n)\n');
    // One name keeps its lines too: the comment of its group stops ruff format from joining them (QA 9h QH-10).
    expect(text(gen({ infrastructure: ['azure-playwright'] }), `src/${PKG}/infra/__init__.py`)).toContain('SECRET_VARIABLES: Final = (\n    # Azure Playwright Testing: the access token\n    "PLAYWRIGHT_SERVICE_ACCESS_TOKEN",\n)\n');
    // The endpoint of a Playwright server can hold a token (review 9h RV9-3).
    const server = text(gen({ infrastructure: ['playwright-server'] }), `src/${PKG}/infra/__init__.py`);
    expect(server).toContain('SECRET_VARIABLES: Final = (\n    # Playwright server: the whole endpoint, which can hold a token\n    "PW_TEST_CONNECT_WS_ENDPOINT",\n)\n');
    expect(server).not.toContain('None here');
    expect(redact).toContain('        for escaped in _escaped_forms(value.strip())\n');
    expect(redact).toContain('        json.dumps(value, ensure_ascii=False)[1:-1],\n        repr(value)[1:-1],\n        ascii(value)[1:-1],\n');
    const smoke = text(tree, 'tests/infra/test_redact.py');
    for (const name of ['test_the_escaped_forms_of_a_value_and_their_url_forms_become_masks', 'test_the_report_hook_masks_the_failure_text_and_the_captured_output', 'test_a_failed_connect_names_the_endpoint_without_its_query_and_no_key']) {
      expect(smoke).toContain(`def ${name}(`);
    }
    expect(text(tree, 'README.md')).toContain('`pytest --full-trace`');
  });

  it('Sauce Labs stops asking after TIMEOUT_SECONDS in all (QM1-2)', () => {
    const module = text(tree, `src/${PKG}/infra/sauce_labs.py`);
    expect(module).toContain('    deadline = clock() + TIMEOUT_SECONDS\n');
    expect(module).toContain('raise RuntimeError(f"Sauce Labs gave no browser within {TIMEOUT_SECONDS} s');
    expect(text(tree, 'tests/infra/test_sauce_labs.py')).toContain('def test_a_session_api_that_answers_303_forever_ends_after_the_timeout()');
  });

  it('the dispatcher names python-dotenv only when the project has it (QM1-3)', () => {
    expect(text(tree, `src/${PKG}/infra/cloud_browser.py`)).toContain('python-dotenv has loaded .env.<ENV>');
    const without = gen({ infrastructure: ['browserstack-web'], config: [] });
    expect(text(without, `src/${PKG}/infra/cloud_browser.py`)).not.toContain('python-dotenv');
  });

  it('with Docker, compose.env names the cloud variables', () => {
    const names = text(gen({ infrastructure: ['docker', 'browserstack-web'] }), 'compose.env').split('\n');
    expect(names).toEqual(expect.arrayContaining(['CLOUD_BROWSER', 'BROWSERSTACK_USERNAME', 'BROWSERSTACK_ACCESS_KEY']));
    expect(names).not.toContain('LT_USERNAME');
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

describe('with the web engines of plan 9g (R-P323..)', () => {
  it('Docker and Podman are disabled with Selenium; Stagehand and browser-use keep them', () => {
    for (const id of ['docker', 'podman']) {
      expect(issueCodes({ web: ['selenium'], infrastructure: [id] }), id).toContain('SELECTED_DISABLED');
      expect(issueCodes({ web: ['playwright-web', 'selenium'], infrastructure: [id] }), id).toContain('SELECTED_DISABLED');
      expect(issueCodes({ web: ['stagehand'], infrastructure: [id] }), id).toEqual([]);
      expect(issueCodes({ web: ['browser-use'], infrastructure: [id] }), id).toEqual([]);
    }
  });

  it('the server and the clouds need Playwright web tests; next to them the other engines stay local', () => {
    for (const id of ['playwright-server', ...CLOUDS]) {
      for (const engine of ['selenium', 'stagehand', 'browser-use']) {
        expect(issueCodes({ web: [engine], infrastructure: [id] }), `${id} ${engine}`).toContain('SELECTED_DISABLED');
        expect(issueCodes({ web: ['playwright-web', engine], infrastructure: [id] }), `${id} ${engine}`).toEqual([]);
      }
    }
    const tree = gen({ web: ['playwright-web', 'selenium'], infrastructure: ['playwright-server', 'browserstack-web'] });
    const readme = text(tree, 'README.md');
    expect(readme).toContain('connects the browsers of the Playwright web tests to the cloud of `CLOUD_BROWSER`');
    expect(readme).toContain('The Selenium tests always launch their browser on this machine: only the Playwright browsers connect.');
    expect(readme).toContain('every Playwright web test then runs in its browsers');
    expect(readme).toContain('runs every Playwright web\n  test in the cloud');
    expect(text(tree, '.env.example')).toContain('# The cloud of the Playwright browsers: browserstack (empty');
    const conftest = text(tree, 'tests/conftest.py');
    expect(conftest).toContain('import json\nimport os\n');
    expect(conftest).toContain('def connect_options(');
    // Playwright alone keeps the wording of M1.
    const alone = text(gen({ infrastructure: ['playwright-server', 'browserstack-web'] }), 'README.md');
    expect(alone).toContain('connects the browsers of the web tests to');
    expect(alone).not.toContain('always launch their browser on this machine');
  });

  it('with Stagehand the container README says its full run needs a Chrome the image lacks', () => {
    const readme = text(gen({ web: ['stagehand'], infrastructure: ['docker'] }), 'README.md');
    expect(readme).toContain('The image has no Google Chrome: the Stagehand smoke test needs no browser');
    expect(readme).toContain('(`docker compose run --rm tests uv run pytest`) fail in the container');
    expect(text(gen({ infrastructure: ['docker'] }), 'README.md')).not.toContain('The image has no Google Chrome');
  });
});

describe('Selenium Grid (R-P400..)', () => {
  const IMAGE = 'selenium/standalone-chrome:159.0-chromedriver-159.0-grid-4.55.0-20261212';
  const grid = (web: string[], extra: Partial<Selection> = {}, more: Record<string, string[]> = {}): FileTree =>
    gen({ web, api: ['requests'], infrastructure: ['selenium-grid'], ...more }, extra);

  it('needs Selenium or SeleniumBase, stays out of Docker and Podman, and adds testcontainers for its docker test', () => {
    expect(issueCodes({ infrastructure: ['selenium-grid'] })).toContain('SELECTED_DISABLED');
    for (const web of [['selenium'], ['seleniumbase'], ['selenium', 'seleniumbase'], ['playwright-web', 'selenium']]) {
      expect(issueCodes({ web, api: ['requests'], infrastructure: ['selenium-grid'] }), web.join()).toEqual([]);
    }
    // The Grid does not lift R-P325: the image of docker / podman still runs the Selenium smoke tests on its own browsers.
    for (const id of ['docker', 'podman']) {
      const choices = { web: ['playwright-web', 'selenium'], infrastructure: ['selenium-grid', id] };
      expect(validateSelection(catalog, selection(choices)).filter((i) => i.code === 'SELECTED_DISABLED').map((i) => i.optionId), id).toEqual([id]);
    }
    const option = catalog.options.find((o) => o.id === 'selenium-grid')!;
    expect(option).toMatchObject({ step: 'infrastructure', group: 'remote-browsers', name: 'Selenium Grid 4', module: 'core' });
    const variant = option.versions[0]!;
    expect(variant.taggedRuns).toEqual(['docker']);
    expect(variant.packages).toEqual([{ name: 'testcontainers', version: '4.15.0', dev: true }]);
    // The Grid of the image is the version of the selenium package (SeleniumBase pins the same one).
    const selenium = catalog.options.find((o) => o.id === 'selenium')!.versions[0]!;
    expect(variant.version).toBe(selenium.version);
    expect(IMAGE).toContain(`-grid-${selenium.version}-`);
  });

  it('Selenium: BROWSER_REMOTE_URL sends start_driver() to the Grid, and a docker test logs in on a Grid container', () => {
    const tree = grid(['selenium']);
    const module = text(tree, `src/${PKG}/config/selenium_grid.py`);
    expect(module).toContain(`GRID_IMAGE: Final = "${IMAGE}"\n`);
    expect(module).toContain('os.environ.get("BROWSER_REMOTE_URL")');
    // Review round 2: no local of a frame with the URL under pytest -l, one host for urllib and urllib3, http with a
    // password only to this machine, and a log filter for the URL SeleniumBase sends.
    expect(module).toContain('    __tracebackhide__ = True');
    expect(module).toContain('parse_url(raw).host');
    expect(module).toContain('BROWSER_REMOTE_ALLOW_HTTP');
    expect(module).toContain('password: str | None = field(default=None, repr=False, compare=False)\n');
    expect(module).toContain('def hide_credentials_in_logs() -> None:\n');
    const driver = text(tree, `src/${PKG}/pages/selenium/driver.py`);
    expect(driver).toContain('def start_driver(browser: str | None = None, remote_url: str | None = None) -> WebDriver:\n');
    expect(driver).toContain(`from ${PKG}.config.selenium_grid import Grid, remote_grid\n`);
    expect(driver).toContain('client_config=ClientConfig(');
    expect(driver).toContain('raise error.with_traceback(None) from None\n');
    expect(driver).toContain('_chromium(chrome, local=grid is None)\n');
    expect(driver).not.toContain('{grid.url}');
    // Round 3 (N-1): start_driver's frame holds the raw remote_url; the pytester -l run covers it.
    expect(driver).toContain('    __tracebackhide__ = remote_url is not None');
    expect(module).toContain('punycode (xn--...)');
    expect(module).toContain('def seleniumbase_options(grid: Grid, port: str | None = None, protocol: str | None = None)');
    const test = text(tree, 'tests/web/test_selenium_grid.py');
    expect(test).toContain('@pytest.mark.docker\n');
    expect(test).toContain(`from ${PKG}.docker.docker_runtime import container_host, container_url, publish_port, require_docker\n`);
    expect(test).toContain('address = container_url(container, GRID_PORT).removeprefix("http://")\n');
    expect(test).toContain('    monkeypatch.setenv("GRID_FOR_START_DRIVER", "http://u:Zq7pw@h/x?y")\n');
    expect(test).toContain('    start_driver("chrome", os.environ["GRID_FOR_START_DRIVER"])\n');
    expect(test).toContain('result.assert_outcomes(failed=3)\n');
    expect(test).toContain('with publish_port(container, GRID_PORT), pytest.MonkeyPatch.context() as patch:\n');
    expect(test).toContain('host = container_host(container)\n');
    expect(test).not.toContain('container.ports');
    expect(test).not.toContain('get_container_host_ip');
    // The docker Grid takes sessions with a random user and password only (RG-4).
    expect(test).toContain('.with_env("SE_ROUTER_PASSWORD", password)');
    expect(test).toContain('.with_basic_credentials(user, password)');
    expect(test).toContain('pytest_plugins = ("pytester",)\n');
    expect(test).toContain('"-l"');
    expect(test).toContain('start_driver("chrome", grid_url)');
    expect(test).not.toContain('from seleniumbase');
    // The port helper of plan 9h M2: 127.0.0.1 only with a Docker engine on this machine.
    const runtime = text(tree, `src/${PKG}/docker/docker_runtime.py`);
    expect(runtime).toContain('def publish_port(container: DockerContainer, port: int) -> DockerContainer:\n');
    expect(runtime).toContain('    binding = ("127.0.0.1", None) if _local_engine() else None\n');
    expect(runtime).toContain('def container_host(container: DockerContainer) -> str:\n');
    // The same helpers as M2 (ded5287), so the merge folds them into one block.
    expect(runtime).toContain('@cache\ndef _local_engine() -> bool:\n');
    expect(runtime).toContain('def container_url(container: DockerContainer, port: int) -> str:\n');
    // The infra package without Playwright: the report redaction masks BROWSER_REMOTE_URL (QA 9h re-check 1).
    expect([...tree.keys()].filter((path) => path.includes('/infra/')).sort()).toEqual([`src/${PKG}/infra/__init__.py`, `src/${PKG}/infra/redact.py`, 'tests/infra/__init__.py', 'tests/infra/test_redact.py']);
    const init = text(tree, `src/${PKG}/infra/__init__.py`);
    expect(init).toContain('SECRET_VARIABLES: Final = (\n    # Selenium Grid: the whole URL, which can hold a user and a password\n    "BROWSER_REMOTE_URL",\n)\n');
    expect(init).not.toContain('playwright');
    expect(text(tree, 'tests/conftest.py')).toContain('\npytest_runtest_makereport = redaction_hooks(SECRET_VARIABLES)[0]\n');
    expect(text(tree, 'README.md')).toContain('The whole value of\n`BROWSER_REMOTE_URL` becomes `***`');
    const pyproject = text(tree, 'pyproject.toml');
    expect(pyproject).toContain('"testcontainers==4.15.0",');
    expect(pyproject).toContain('    "not docker",\n');
    expect(text(tree, '.env.example')).toContain('\nBROWSER_REMOTE_URL=\n');
    expect(text(tree, '.env.example')).toContain('\nBROWSER_REMOTE_ALLOW_HTTP=\n');
    expect(text(tree, `src/${PKG}/config/env.py`)).toContain('BROWSER_REMOTE_URL');
    const readme = text(tree, 'README.md');
    expect(readme).toContain('## Selenium Grid\n');
    expect(readme).toContain(`--shm-size=2g ${IMAGE}\n`);
    expect(readme).toContain('`uv run pytest -m docker`');
    expect(readme).toContain('`@ : / ? # % [ ]`');
  });

  it('SeleniumBase: tests/conftest.py hands the Grid to --server, --port and --protocol; the docker test uses SB()', () => {
    const tree = grid(['seleniumbase'], {}, { runner: ['pytest', 'pytest-xdist'] });
    const conftest = text(tree, 'tests/conftest.py');
    expect(conftest).toContain(`from ${PKG}.config.selenium_grid import remote_grid, seleniumbase_options\n`);
    expect(conftest).toContain('setattr(config.option, name, value)');
    // Only --server drops the Grid; --port or --protocol alone replace their part (QG-4); a bad URL is a usage error.
    expect(conftest).toContain('    if _given(args, "--server"):\n        return\n');
    expect(conftest).toContain('raise pytest.UsageError(str(error)) from None\n');
    // A --protocol=http given goes through the BROWSER_REMOTE_ALLOW_HTTP rule as well (QG-9).
    expect(conftest).toContain('config.option.protocol if _given(args, "--protocol") else None,\n');
    expect(conftest).not.toContain('not _given(args, f"--{name}")');
    expect(conftest).toContain('if config.option.servername != "localhost":\n');
    const test = text(tree, 'tests/web/test_selenium_grid.py');
    expect(test).toContain('with SB(browser="chrome", headless=True, **seleniumbase_options(grid)) as sb:\n');
    expect(test).not.toContain('start_driver');
    expect(test).toContain('result.assert_outcomes(failed=2)\n');
    expect(tree.has(`src/${PKG}/pages/selenium/driver.py`)).toBe(false);
    expect(text(tree, 'README.md')).toContain('`uv run pytest -m docker -n 0`');
  });

  it('without the option the Selenium and SeleniumBase files keep their M1 form', () => {
    const plain = gen({ web: ['selenium', 'seleniumbase'], api: ['requests'] });
    expect(text(plain, `src/${PKG}/pages/selenium/driver.py`)).toContain('def start_driver() -> WebDriver:\n');
    expect(text(plain, 'tests/conftest.py')).not.toContain('selenium_grid');
    expect(text(plain, '.env.example')).not.toContain('BROWSER_REMOTE_URL');
    expect(plain.has(`src/${PKG}/config/selenium_grid.py`)).toBe(false);
    expect(text(gen({ nonfunctional: ['zap'] }), `src/${PKG}/docker/docker_runtime.py`)).not.toMatch(/publish_port|container_host/);
    // The Playwright server has no authentication, so its test publishes the port on 127.0.0.1 too (QA 9h QH-2).
    const server = gen({ infrastructure: ['playwright-server'] });
    expect(text(server, `src/${PKG}/docker/docker_runtime.py`)).toContain('def publish_port(container: DockerContainer, port: int) -> DockerContainer:\n');
    expect(text(server, 'tests/infra/test_playwright_server.py')).toContain('    with publish_port(container, 3000):\n');
  });

  it('next to a Playwright server the README says the Selenium tests use the Grid', () => {
    const readme = text(grid(['playwright-web', 'selenium'], {}, { infrastructure: ['playwright-server', 'selenium-grid'] }), 'README.md');
    expect(readme).toContain('The Selenium tests use the Selenium Grid of `BROWSER_REMOTE_URL` instead (see "Selenium Grid").');
    expect(readme).not.toContain('always launch their browser on this machine');
  });

  it('multi: the module goes to the core module, the docker test to the UI tests', () => {
    const multi = grid(['selenium', 'seleniumbase'], { structure: 'multi' });
    expect(multi.has(`framework/framework-core/src/${PKG}_core/config/selenium_grid.py`)).toBe(true);
    const test = text(multi, `tests/ui-tests/${PKG}_ui_tests/test_selenium_grid.py`);
    expect(test).toContain(`from ${PKG}_core.config.selenium_grid import (\n    GRID_IMAGE,\n`);
    expect(test).toContain(`from ${PKG}_ui.pages.selenium.driver import start_driver\n`);
    expect(test).toContain('start_driver("chrome", grid_url)');
    expect(test).toContain('with SB(');
  });

  it('without examples only the module is generated, no Grid test', () => {
    const bare = grid(['selenium'], { project: { ...PYTHON_DEFAULTS.project, includeExamples: false } });
    expect(bare.has(`src/${PKG}/config/selenium_grid.py`)).toBe(true);
    expect(bare.has('tests/web/test_selenium_grid.py')).toBe(false);
    const readme = text(bare, 'README.md');
    expect(readme).toContain('## Selenium Grid\n');
    expect(readme).toContain('Keep the Grid version of its tag');
    expect(readme).not.toContain('behind a random user and password');
    expect(readme).not.toContain('A smoke test compares');
  });
});

describe('QH-18: SeleniumBase and ReportPortal cannot be installed together (R-P459)', () => {
  it('rejects the pair from both sides and keeps plain Selenium with ReportPortal', () => {
    for (const web of [['seleniumbase'], ['selenium', 'seleniumbase']]) {
      const issues = validateSelection(catalog, selection({ web, api: ['requests'], reports: ['reportportal'] }));
      expect(issues.filter((i) => i.code === 'SELECTED_DISABLED').map((i) => i.optionId).sort(), web.join()).toEqual(['reportportal', 'seleniumbase']);
    }
    expect(issueCodes({ web: ['selenium'], api: ['requests'], reports: ['reportportal'] })).toEqual([]);
    expect(issueCodes({ web: ['seleniumbase'], api: ['requests'], reports: ['allure-pytest'] })).toEqual([]);
    for (const [id, other] of [['seleniumbase', 'reportportal'], ['reportportal', 'seleniumbase']] as const) {
      const constraint = catalog.options.find((o) => o.id === id)!.constraints?.find((c) => c.options.includes(other));
      expect(constraint, id).toMatchObject({ type: 'conflictsWith' });
      expect(constraint!.reason?.en, id).toContain('certifi');
      expect(constraint!.reason?.uk, id).toContain('certifi');
    }
  });
});
