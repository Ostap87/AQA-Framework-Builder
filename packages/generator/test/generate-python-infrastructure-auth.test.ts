import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { resolve, validateSelection } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import { PYTHON_DEFAULTS } from './fixtures/python-catalog.ts';

// Plan 9h, stream M2: the identity providers (an Authlib token client and a browser storage state) and the secret stores
// (HashiCorp Vault through hvac, AWS Secrets Manager through boto3) of the Infrastructure step (R-P300..).

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'python'));
const META = { generatorVersion: '0.1.0' };
const PKG = 'py_defaults';
const CLOUD_PROVIDERS = ['auth0', 'okta', 'entra-id', 'generic-oidc'];
const PROVIDERS = ['keycloak', ...CLOUD_PROVIDERS];
const SECRETS = ['hashicorp-vault', 'aws-secrets-manager'];
const M2 = [...PROVIDERS, ...SECRETS, 'auth-client'];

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
const under = (tree: FileTree, folder: string): string[] => [...tree.keys()].filter((p) => p.startsWith(`${folder}/`)).sort();
const devGroup = (pyproject: string): string[] =>
  [.../^dev = \[\n([\s\S]*?)^\]/m.exec(pyproject)![1]!.matchAll(/^ {4}"([^"]+)",$/gm)].map((m) => m[1]!);
const variant = (id: string) => catalog.options.find((o) => o.id === id)!.versions[0]!;
const optionOf = (id: string) => catalog.options.find((o) => o.id === id)!;

describe('the authentication and secrets groups (R-P300)', () => {
  it('come last in the Infrastructure step, with their options; the token client is hidden and auto-included', () => {
    const step = catalog.steps.find((s) => s.id === 'infrastructure')!;
    expect(step.groups?.slice(-2).map((g) => g.id)).toEqual(['auth', 'secrets']);
    for (const id of PROVIDERS) {
      expect(optionOf(id), id).toMatchObject({ step: 'infrastructure', group: 'auth', status: 'active', module: 'core' });
      expect(optionOf(id).autoInclude, id).toEqual(['auth-client']);
    }
    for (const id of SECRETS) expect(optionOf(id), id).toMatchObject({ group: 'secrets', status: 'active' });
    expect(optionOf('auth-client')).toMatchObject({ group: 'auth', status: 'hidden', depth: 'dependency' });
    for (const id of M2) expect(optionOf(id).default, id).not.toBe(true);
  });

  it('the cloud services are tagged cloud, the containers docker; the pins are shared with the other options', () => {
    for (const id of CLOUD_PROVIDERS) {
      expect(variant(id).taggedRuns, id).toEqual(['cloud']);
      expect(variant(id).packages ?? [], id).toEqual([]);
    }
    expect(variant('keycloak')).toMatchObject({ version: '26.8.2', taggedRuns: ['docker'] });
    expect(variant('keycloak').packages).toEqual([{ name: 'testcontainers', version: '4.15.0', dev: true }]);
    expect(variant('auth-client').packages).toEqual([
      { name: 'authlib', version: '1.9.11', dev: true },
      { name: 'types-authlib', version: '1.9.10.20261123', dev: true },
      // The pin of the Requests option: one version when both are selected.
      { name: 'requests', version: variant('requests').packages!.find((p) => p.name === 'requests')!.version, dev: true },
    ]);
    expect(variant('hashicorp-vault')).toMatchObject({ version: '2.4.0', taggedRuns: ['docker'] });
    expect(variant('aws-secrets-manager')).toMatchObject({ version: '1.45.0', taggedRuns: ['cloud', 'docker'] });
  });

  it('every option of the groups is valid alone and together', () => {
    const issues = (choices: Record<string, string[]>): string[] => validateSelection(catalog, selection(choices)).map((i) => i.code);
    for (const id of [...PROVIDERS, ...SECRETS]) expect(issues({ infrastructure: [id] }), id).toEqual([]);
    expect(issues({ infrastructure: [...PROVIDERS, ...SECRETS] })).toEqual([]);
    expect(issues({ web: [], api: ['requests'], infrastructure: [...PROVIDERS, ...SECRETS] })).toEqual([]);
  });
});

describe('Keycloak in a single project with the defaults (uv, web, Playwright requests)', () => {
  let tree: FileTree;
  beforeAll(() => {
    tree = gen({ infrastructure: ['keycloak'] });
  });

  it('generates the token client, the provider presets, the browser storage state and the Keycloak test', () => {
    expect(under(tree, `src/${PKG}/auth`)).toEqual(
      ['__init__', 'api_request', 'auth_client', 'fixtures', 'keycloak_server', 'oidc_stub', 'providers', 'storage_state'].map(
        (name) => `src/${PKG}/auth/${name}.py`,
      ),
    );
    expect(under(tree, 'tests/auth')).toEqual(
      ['__init__', 'conftest', 'test_auth_client', 'test_auth_providers', 'test_auth_storage_state', 'test_keycloak'].map(
        (name) => `tests/auth/${name}.py`,
      ),
    );
    expect(tree.has('infra/keycloak/aqa-realm.json')).toBe(true);
    expect(tree.has(`src/${PKG}/docker/docker_runtime.py`)).toBe(true);
    expect(under(tree, `src/${PKG}/secrets`)).toEqual([]);
  });

  it('pins Authlib, its stubs, Requests and Testcontainers in the dev group; the docker tag is left out by default', () => {
    const pyproject = text(tree, 'pyproject.toml');
    expect(devGroup(pyproject)).toEqual(
      expect.arrayContaining(['authlib==1.9.11', 'types-authlib==1.9.10.20261123', 'requests==2.34.2', 'testcontainers==4.15.0']),
    );
    expect(pyproject).toContain('    "not docker",\n');
  });

  it('the token client uses Authlib with the RFC 6749 client_secret_basic encoding and never shows a secret', () => {
    const client = text(tree, `src/${PKG}/auth/auth_client.py`);
    expect(client).toContain('from authlib.integrations.requests_client import OAuth2Session');
    expect(client).toContain('register_client_auth_method(("client_secret_basic", _client_secret_basic))');
    expect(client).toContain('client_secret: str = field(default="", repr=False, compare=False)');
    expect(client).toContain('REFRESH_MARGIN_SECONDS: Final = 30.0');
  });

  it('Keycloak is the default provider; the root conftest registers the fixtures of the token client', () => {
    const providers = text(tree, `src/${PKG}/auth/providers.py`);
    expect(providers).toContain('"keycloak": ProviderPreset(issuer="http://localhost:8180/realms/aqa", client_id="aqa-tests")');
    expect(providers).toContain('DEFAULT_PROVIDER: Final = "keycloak"');
    expect(providers).not.toContain('"auth0"');
    expect(text(tree, 'tests/conftest.py')).toContain('\npytest_plugins = [\n    "py_defaults.auth.fixtures",\n]\n');
    expect(text(tree, `src/${PKG}/auth/fixtures.py`)).toContain('def auth_storage_state(');
  });

  it('the Keycloak test is marked docker, imports the realm file and needs Docker through the shared helper', () => {
    const test = text(tree, 'tests/auth/test_keycloak.py');
    expect(test).toContain('pytestmark = pytest.mark.docker\n');
    expect(test).toContain(`from ${PKG}.docker.docker_runtime import require_docker`);
    // R-P689: the token goes through AuthorizedSession (no frame of http.client in a failure), without redirects.
    expect(test).toContain('    with AuthorizedSession(client) as session:\n        response = session.get(userinfo, timeout=30, allow_redirects=False)\n');
    expect(test).not.toContain('bearer_headers()');
    expect(test.match(/(requests|session)\.get\(/g)?.length).toBe(test.split('allow_redirects=False)').length - 1);
    const server = text(tree, `src/${PKG}/auth/keycloak_server.py`);
    expect(server).toContain('KEYCLOAK_IMAGE: Final = "quay.io/keycloak/keycloak:26.8.2"');
    expect(server).toContain('Path(__file__).resolve().parents[3] / "infra" / "keycloak" / "aqa-realm.json"');
    expect(JSON.parse(text(tree, 'infra/keycloak/aqa-realm.json'))).toMatchObject({ realm: 'aqa' });
    expect(server).toContain(`from ${PKG}.docker.docker_runtime import container_url, publish_port`);
    expect(server).toContain('yield f"{container_url(container, HTTP_PORT)}/realms/{REALM}"');
    expect(server).not.toContain('get_container_host_ip');
    expect(server).not.toContain('def publish_on_loopback');
    const runtime = text(tree, `src/${PKG}/docker/docker_runtime.py`);
    expect(runtime).toContain('def publish_port(container: DockerContainer, port: int) -> DockerContainer:');
    // localhost tries ::1 first, which the 127.0.0.1 binding misses (R-P343).
    expect(runtime).toContain('return "127.0.0.1" if _local_engine() else container.get_container_host_ip()');
    // Cached: publish_port and container_host always agree (R-P343).
    expect(runtime).toContain('@cache\ndef _local_engine() -> bool:');
    expect(runtime).toContain('if ":" in host and not host.startswith("["):\n        host = f"[{host}]"');
    // The address docker-py connects to decides, not the spelling of DOCKER_HOST (R-P816).
    expect(runtime).toContain('from testcontainers.core.docker_client import DockerClient\n');
  });

  it('masks the access token in reprs, also inside the storage state, and proves it with a failing test', () => {
    expect(text(tree, `src/${PKG}/auth/auth_client.py`)).toContain('class SecretText(str):');
    expect(text(tree, `src/${PKG}/auth/storage_state.py`)).toContain('"value": SecretText(token)');
    const fixtures = text(tree, `src/${PKG}/auth/fixtures.py`);
    expect(fixtures).toContain(
      '@pytest.hookimpl(tryfirst=True)\ndef pytest_assertrepr_compare(op: str, left: object, right: object) -> list[str] | None:',
    );
    // pytest drills into the fields of dataclasses and named tuples at any depth: a token or a URL with user info nested
    // there is found too; each object once (a cycle ends), the first 1000 items of any sequence, set or mapping and
    // 10 000 values in total; a value left unchecked masks the comparison with its own message (R-P330, R-P332).
    expect(fixtures).toContain('        checks = (_holds_secret(left), _holds_secret(right))\n');
    expect(fixtures).toContain('        if checks == (False, False):\n            return None\n');
    expect(fixtures).toContain('NOT_SHOWN if True in checks else TOO_LARGE');
    expect(fixtures).toContain('def _holds_secret(value: object) -> bool | None:');
    expect(fixtures).toContain('            if isinstance(item, SecretText) or _may_hold_user_info(item):\n                return True\n');
    expect(fixtures).toContain('    for _ in range(MAX_CHECKED_VALUES):\n');
    expect(fixtures).toContain('    return None if pending else False\n');
    expect(fixtures).toContain('            seen[id(item)] = item\n');
    expect(fixtures).toContain('MAX_CHECKED_ITEMS: Final = 1000\nMAX_CHECKED_VALUES: Final = 10_000\n');
    expect(fixtures).toContain('    if isinstance(value, Mapping):\n');
    expect(fixtures).toContain('    if isinstance(value, (Sequence, Set)) and not isinstance(value, (str, bytes, bytearray)):\n');
    expect(fixtures).toContain('list(itertools.islice(value, MAX_CHECKED_ITEMS))');
    expect(fixtures).toContain('    except Exception as error:\n        # A value whose fields or items cannot be read');
    expect(fixtures).toContain("return f\"<{kind} of {size} {'characters' if isinstance(value, str) else 'items'}>\"");
    expect(fixtures).not.toContain('reprlib');
    const leakCheck = text(tree, 'tests/auth/test_auth_storage_state.py');
    expect(leakCheck).toContain('def test_a_failed_test_never_shows_the_token_of_auth_storage_state(');
    expect(leakCheck).toContain('def test_compares_the_token(auth_storage_state):');
    expect(leakCheck).toContain('assert Box(token_of(auth_storage_state)) == Box("fake-token-of-another-check")');
    expect(leakCheck).toContain('def test_compares_two_plain_texts():');
    expect(leakCheck).toContain('assert nested(token_of(auth_storage_state)) == nested("fake-token-of-another-check")');
    expect(leakCheck).toContain('assert "10 failed" in run.stdout');
    // One item per line: on one line a longer package name (sw_generic_oidc_multi_core) passed 120 characters.
    expect(leakCheck).toContain(`    command = [\n        sys.executable,\n        "-m",\n        "pytest",\n        "-p",\n        "${PKG}.auth.fixtures",\n`);
  });

  it('masks the user info of URLs in the settings and leaves no frame that shows it (R-P332)', () => {
    const client = text(tree, `src/${PKG}/auth/auth_client.py`);
    expect(client).toContain('        shown.update(issuer=_masked(self.issuer), token_url=_masked(self.token_url))\n');
    expect(client).toContain('    __tracebackhide__ = True\n    problem = _url_problem(url, what, settings, query, https_only)\n    if problem:\n        del url\n');
    expect(client).toContain('_NOT_JSON = (ValueError, RecursionError)');
    expect(client).toContain('            except Exception as error:\n');
    expect(client).not.toContain('AuthlibBaseError');
    expect(text(tree, `src/${PKG}/auth/oidc_stub.py`)).toContain('STUB_DEEP_JSON_CLIENT_ID = "stub-deep-json"');
    const tests = text(tree, 'tests/auth/test_auth_client.py');
    expect(tests).toContain('def test_a_failed_test_never_shows_the_password_in_a_url(');
    expect(tests).toContain('    assert settings_at("") == settings_at("/x")\n');
    expect(tests).toContain('assert "12 failed" in run.stdout');
    // R-P688: a failed token request leaves no local with the token URL (its query can hold a key).
    expect(client).toContain('            del endpoint, session\n            raise AuthError(failure)\n');
    expect(tests).toContain('def test_a_token_url_with_a_key_in_its_query_answered_401(monkeypatch):');
    expect(tests).toContain('    assert deque([settings_at("").issuer]) == deque(["https://idp.example.com"])\n');
    expect(tests).toContain('[sys.executable, "-m", "pytest", "-p", FIXTURES, "-p", "no:cacheprovider", *options, str(tmp_path)]');
    // A plain URL is shown up to its path, its query or fragment masked (S-3, R-P684); any other value (user info, a
    // password with a / ? or #, an @ after the host, no scheme) shows only its scheme. The hooks mask any @ after //
    // and user:password@ at the start: better too much masked than a password shown.
    expect(client).toContain(
      '    if not _host_of(url):\n        scheme, separator, _ = url.partition("://")\n        return f"{scheme}://***" if separator and _SCHEME.fullmatch(scheme) else "***"\n',
    );
    expect(client).toContain('    end = re.search(r"[?#]", url)\n    return url if end is None else f"{url[: end.start() + 1]}***"\n');
    expect(client).not.toContain('_without_user_info');
    expect(client).toContain('return f"AuthClient: replace the placeholder in {what}."');
    // Any other setting is named without its value, which may be a secret in the wrong variable (R-P900).
    expect(client).toContain('raise AuthError(f"AuthClient: replace the placeholder in {unfilled}.")');
    expect(client).toContain('(_is_placeholder(settings.client_secret), "the client secret (AUTH_CLIENT_SECRET)"),');
    expect(client).toContain(
      'f"AuthClient: {what} ({_masked(url)}) must be an https URL (http only to localhost, or with AUTH_ALLOW_HTTP=1)."',
    );
    expect(client).toContain('shown = repr(_masked(announced)) if isinstance(announced, str) else "(none)"');
    // No colon in the user name (RFC 3986): the check is linear on a text with many colons (R-P330).
    expect(client).toContain('_SCHEMELESS_USER_INFO = re.compile(r"[^\\s/@:]+:[^\\s@]*@")');
    // An @ after the host means a password with a / ? or #: the URL is refused (R-P332), also in the query of the
    // token URL (FU-6, R-P680), with the hint to percent-encode a literal @ (Q-3, R-P683).
    expect(client).toContain('if "@" in parts.netloc or "@" in parts.path or "@" in parts.query or "@" in parts.fragment:');
    expect(client).toContain(
      'f"AuthClient: {what} must be a plain URL, without user info, an @ after its host (percent-encode a literal "\n            "@ as %40), a backslash, whitespace or control characters."',
    );
    expect(tests).toContain('plain = r"must be a plain URL, without user info, an @ after its host \\(percent-encode a literal @ as %40\\)"');
    // The issuer has no query or fragment, so a password that looks like a port, then a ?, is refused too; the token
    // URL may have a query, but no fragment either (R-P332, R-P333).
    expect(client).toContain('    refused = _query_or_fragment(url, query)\n    if refused:\n');
    expect(client).toContain('return f"AuthClient: {what} must be a URL without {refused}."');
    expect(client).toContain('    if not query and ("?" in url or "#" in url):\n        return "a query (?) or fragment (#)"\n    return "a fragment (#)" if "#" in url else ""\n');
    expect(client).toContain('_check_url(self._settings.issuer, "the issuer (AUTH_ISSUER)", self._settings, query=False)');
    expect(tests).toContain('def test_an_issuer_with_a_query_or_fragment_is_refused(issuer: str) -> None:');
    expect(tests).toContain('"https://idp.example.com/realms/aqa#frag",');
    expect(tests).toContain('def test_the_token_url_may_have_a_query() -> None:');
    expect(tests).toContain('    url = "https://idp.example.com/token?tenant=me%40corp.example"\n');
    expect(tests).toContain('        "http://user:12?stub-password@127.0.0.1",\n        "http://user:12/realms?stub-password@127.0.0.1",\n        "http://local host",\n');
    expect(tests).toContain('def test_a_token_url_with_a_fragment_is_refused(url: str, shown: str) -> None:');
    expect(tests).toContain('    assert "token_url=\'https://idp.example.com/token?***\'" in repr(AuthSettings(token_url=url))\n');
    // The errors of the token endpoint mask the query of the URL (S-3, R-P684).
    expect(client).toContain('def _shown_endpoint(endpoint: str) -> str:');
    expect(client).toContain('prefix = f"AuthClient: the token endpoint {_shown_endpoint(endpoint)} answered HTTP {response.status_code}"');
    expect(client).toContain('f"AuthClient: the token endpoint {_shown_endpoint(endpoint)} is not reachable "');
    expect(client).toContain('f"AuthClient: the token endpoint {_shown_endpoint(endpoint)} sent an unusable answer "');
    expect(client).toContain('    return _masked(endpoint)\n');
    expect(tests).toContain('def test_an_error_of_a_token_url_with_a_query_masks_the_query(oidc_stub: OidcStub) -> None:');
    expect(tests).toContain('match=r"\\(http://idp\\.example\\.com/token\\?\\*\\*\\*\\) must be an https URL")');
    expect(tests).toContain('("https://idp.example.com/realms/aqa?code=stub-password", "https://idp.example.com/realms/aqa?***"),');
    expect(tests).toContain('def test_the_repr_of_the_settings_masks_a_url_with_user_info(url: str, shown: str) -> None:');
    expect(tests).toContain('("https://tester:stub/password@idp.example.com", "https://***"),');
    expect(tests).toContain('("tester:stub-password@idp.example.com:8443", "***"),');
    expect(tests).toContain('(STUB_DEEP_JSON_CLIENT_ID, r"answered HTTP 200\\.$"),');
  });

  it('caps the lifetime of a token at a day and reads expires_in with int(), as Authlib does (R-P341)', () => {
    const client = text(tree, `src/${PKG}/auth/auth_client.py`);
    expect(client).toContain('MAX_LIFETIME_SECONDS: Final = 86400\n');
    expect(client).toContain('isinstance(value, float) and not math.isfinite(value)');
    expect(client).toContain('return float(min(max(int(cast(str, expires_in)), 0), MAX_LIFETIME_SECONDS))');
    // Converted inside the guarded block: an unusable expires_in is an AuthError, never a bare OverflowError.
    expect(client).toMatch(/fetch_token\(endpoint, [^\n]+\n {16}lifetime = _lifetime\(token\.get\("expires_in"\)\)\n {12}except AuthError/);
    const stub = text(tree, `src/${PKG}/auth/oidc_stub.py`);
    for (const value of ['10**400', '1e308', 'float("inf")', 'float("nan")', '-60', 'True']) {
      expect(stub, value).toContain(`{"expires_in": ${value}}`);
    }
    for (const value of ['40', '"120"', 'None']) {
      expect(stub, value).toContain(`{"expires_in": ${value}}`);
    }
    expect(stub).toContain('self._json(200, {key: value for key, value in answer.items() if value is not None})');
    expect(text(tree, 'tests/auth/test_auth_client.py')).toContain('def test_a_token_is_kept_for_a_day_at_most(');
    expect(text(tree, 'tests/auth/test_auth_client.py')).toContain('def test_the_renewal_time_follows_the_expiry_of_the_token(');
  });

  it('publishes container ports on 127.0.0.1 also with TC_HOST=localhost, never for an ::1 host (R-P343)', () => {
    const runtime = text(tree, `src/${PKG}/docker/docker_runtime.py`);
    expect(runtime).toContain('_LOOPBACK_HOSTS = frozenset({"localhost", "127.0.0.1"})\n');
    expect(runtime).toContain('if override and override.strip().lower() not in _LOOPBACK_HOSTS:');
    expect(runtime).toContain('connection_mode_override not in (None, ConnectionMode.docker_host)');
  });

  it('documents the AUTH_* keys in .env.example and the README', () => {
    const example = text(tree, '.env.example');
    for (const key of ['AUTH_PROVIDER', 'AUTH_ISSUER', 'AUTH_TOKEN_URL', 'AUTH_CLIENT_ID', 'AUTH_CLIENT_SECRET', 'AUTH_SCOPE', 'AUTH_AUDIENCE', 'AUTH_USERNAME', 'AUTH_PASSWORD']) {
      expect(example, key).toMatch(new RegExp(`^# ${key}=$`, 'm'));
    }
    expect(example).not.toContain('VAULT_ADDR');
    expect(text(tree, 'README.md')).toContain('## Identity provider and secrets');
  });
});

describe('the cloud identity providers', () => {
  it('get presets, a cloud check and no container; the default provider follows the group order', () => {
    const tree = gen({ infrastructure: CLOUD_PROVIDERS });
    const providers = text(tree, `src/${PKG}/auth/providers.py`);
    for (const name of CLOUD_PROVIDERS) expect(providers, name).toContain(`    "${name}": ProviderPreset(`);
    expect(providers).toContain('DEFAULT_PROVIDER: Final = "entra-id"');
    expect(providers).not.toContain('"keycloak"');
    const cloud = text(tree, 'tests/auth/test_auth_cloud.py');
    expect(cloud).toContain('pytestmark = pytest.mark.cloud\n');
    expect(cloud).toContain('pytest.fail(');
    expect(tree.has('tests/auth/test_keycloak.py')).toBe(false);
    expect(tree.has('infra/keycloak/aqa-realm.json')).toBe(false);
    expect(tree.has(`src/${PKG}/docker/docker_runtime.py`)).toBe(false);
    expect(text(tree, 'pyproject.toml')).toContain('    "not cloud",\n');
    expect(devGroup(text(tree, 'pyproject.toml'))).not.toContain('testcontainers==4.15.0');
  });

  it('only generic OIDC: its preset is the default and every value comes from AUTH_*', () => {
    const providers = text(gen({ infrastructure: ['generic-oidc'] }), `src/${PKG}/auth/providers.py`);
    expect(providers).toContain('DEFAULT_PROVIDER: Final = "generic-oidc"');
    expect(providers).toContain('    "generic-oidc": ProviderPreset(),\n');
  });

  it('without web tests there is no storage state; without Playwright requests no request context', () => {
    const tree = gen({ web: [], api: ['requests'], infrastructure: ['okta'] });
    expect(under(tree, `src/${PKG}/auth`)).toEqual(
      ['__init__', 'auth_client', 'fixtures', 'oidc_stub', 'providers'].map((name) => `src/${PKG}/auth/${name}.py`),
    );
    expect(tree.has('tests/auth/test_auth_storage_state.py')).toBe(false);
    expect(text(tree, `src/${PKG}/auth/fixtures.py`)).not.toContain('storage_state');
    // One Requests pin for the API option and the token client.
    expect(devGroup(text(tree, 'pyproject.toml')).filter((d) => d.startsWith('requests=='))).toEqual(['requests==2.34.2']);
  });

  it('with Selenium or SeleniumBase web tests there is no storage state and no Playwright import (QA 9h QH-12)', () => {
    for (const web of ['selenium', 'seleniumbase']) {
      const tree = gen({ web: [web], api: ['requests'], infrastructure: ['auth0', 'keycloak'] });
      expect(tree.has(`src/${PKG}/auth/storage_state.py`), web).toBe(false);
      expect(tree.has('tests/auth/test_auth_storage_state.py'), web).toBe(false);
      const python = [...tree.keys()].filter((p) => p.endsWith('.py') && (p.includes('/auth/') || p === 'tests/conftest.py'));
      for (const path of python) expect(text(tree, path), `${web} ${path}`).not.toMatch(/playwright/i);
      expect(text(tree, `src/${PKG}/auth/oidc_stub.py`), web).not.toContain('STUB_PAGE');
      expect(text(tree, '.env.example'), web).not.toContain('AUTH_STORAGE_KEY');
      const readme = text(tree, 'README.md');
      expect(readme, web).not.toContain('auth_storage_state` is a browser storage state');
      expect(readme, web).toContain('The browser tests get no signed-in state: `auth_storage_state` is a Playwright storage');
    }
    // Selenium next to Playwright web tests: the storage state is there for the Playwright tests.
    const both = gen({ web: ['playwright-web', 'selenium'], infrastructure: ['okta'] });
    expect(both.has(`src/${PKG}/auth/storage_state.py`)).toBe(true);
    expect(text(both, `src/${PKG}/auth/fixtures.py`)).toContain('def auth_storage_state(');
    expect(text(both, 'README.md')).not.toContain('The browser tests get no signed-in state');
  });

  it('without an API option no function of the auth and secrets modules leaves a parameter unread (QA 9h QH-15)', () => {
    // Vulture reports such a parameter unless another option's code happens to use the same name (an API client's
    // `method`), so the check runs on projects without an API option; a leading underscore marks one as unused.
    const unread = (source: string): string[] => {
      const found: string[] = [];
      for (const m of source.matchAll(/^( *)(?:async )?def (\w+)\(([^]*?)\)(?: -> [^\n]*)?:\n/gm)) {
        const body: string[] = [];
        for (const line of source.slice(m.index + m[0].length).split('\n')) {
          if (line.trim() && line.length - line.trimStart().length <= m[1]!.length) break;
          body.push(line);
        }
        const params = m[3]!
          .split(',')
          .map((p) => p.trim().replace(/^\*+/, '').split(/[:=]/)[0]!.trim())
          .filter((p) => /^[a-z]\w*$/.test(p) && p !== 'self' && p !== 'cls');
        // Docstrings and comments name a parameter without reading it (QA 9h QH-17).
        const code = body
          .join('\n')
          .replace(/("""|''')[^]*?\1/g, '')
          .replace(/(^|\s)#\s[^\n]*/g, '$1');
        // A stub (a Protocol method: a docstring and `...`) reads nothing; Vulture leaves its parameters alone.
        if (/^(\.\.\.|pass)?$/.test(code.trim())) continue;
        for (const p of params) if (!new RegExp(`\\b${p}\\b`).test(code)) found.push(`${m[2]}(${p})`);
      }
      return found;
    };
    // The check itself: a parameter named only in a docstring or a comment counts as unread.
    expect(unread('def f(a, b):\n    """Uses a and b."""\n    # b is not read\n    return a\n')).toEqual(['f(b)']);
    for (const web of [[], ['playwright-web'], ['selenium']]) {
      const tree = gen({ web, api: [], infrastructure: [...PROVIDERS, ...SECRETS] });
      const modules = [...tree.keys()].filter((p) => /^src\/py_defaults\/(auth|secrets)\/\w+\.py$/.test(p));
      expect(modules, web.join()).toContain(`src/${PKG}/auth/auth_client.py`);
      for (const path of modules) expect(unread(text(tree, path)), `${web.join()} ${path}`).toEqual([]);
    }
  });

  it('without the examples: the framework modules and the fixtures, no tests', () => {
    const tree = gen(
      { infrastructure: ['keycloak', 'auth0'] },
      { project: { ...PYTHON_DEFAULTS.project, includeExamples: false } },
    );
    expect(under(tree, 'tests/auth')).toEqual([]);
    expect(tree.has(`src/${PKG}/auth/auth_client.py`)).toBe(true);
    expect(tree.has(`src/${PKG}/auth/keycloak_server.py`)).toBe(true);
    expect(tree.has('infra/keycloak/aqa-realm.json')).toBe(true);
    expect(text(tree, 'tests/conftest.py')).toContain('pytest_plugins = [\n    "py_defaults.auth.fixtures",\n]');
  });
});

describe('the secret stores', () => {
  it('Vault and AWS Secrets Manager: hvac and boto3 with their stubs, a container each, a cloud check for AWS', () => {
    const tree = gen({ infrastructure: SECRETS });
    expect(under(tree, `src/${PKG}/secrets`)).toEqual(
      ['__init__', 'assertions', 'aws_secret_store', 'moto_server', 'secret_store', 'vault_secret_store', 'vault_server'].map(
        (name) => `src/${PKG}/secrets/${name}.py`,
      ),
    );
    expect(under(tree, 'tests/secrets')).toEqual(
      ['__init__', 'test_aws_secret_store', 'test_aws_secrets_cloud', 'test_vault_secret_store'].map(
        (name) => `tests/secrets/${name}.py`,
      ),
    );
    expect(under(tree, `src/${PKG}/auth`)).toEqual([]);
    const pyproject = text(tree, 'pyproject.toml');
    expect(devGroup(pyproject)).toEqual(
      expect.arrayContaining([
        'hvac==2.4.0',
        'types-hvac==2.4.0.20261102',
        'boto3==1.45.0',
        'boto3-stubs==1.44.23',
        'mypy-boto3-secretsmanager==1.45.0',
        'testcontainers==4.15.0',
      ]),
    );
    expect(pyproject).toContain('    "not (cloud or docker)",\n');
    expect(text(tree, `src/${PKG}/secrets/vault_server.py`)).toContain('VAULT_IMAGE: Final = "hashicorp/vault:2.2.2"');
    expect(text(tree, `src/${PKG}/secrets/moto_server.py`)).toContain('MOTO_IMAGE: Final = "motoserver/moto:5.2.7"');
    expect(text(tree, 'tests/secrets/test_aws_secrets_cloud.py')).toContain('pytestmark = pytest.mark.cloud\n');
    const example = text(tree, '.env.example');
    for (const key of ['VAULT_ADDR', 'VAULT_TOKEN', 'VAULT_MOUNT', 'VAULT_NAMESPACE', 'AWS_REGION', 'AWS_SECRETS_ENDPOINT', 'AWS_SECRET_ID']) {
      expect(example, key).toMatch(new RegExp(`^# ${key}=`, 'm'));
    }
    expect(example).not.toContain('AUTH_CLIENT_SECRET');
    // Without the token fixtures, a hook of its own masks the comparisons of values with a URL with user info (R-P332).
    expect(text(tree, 'tests/conftest.py')).toContain('\npytest_plugins = [\n    "py_defaults.secrets.assertions",\n]\n');
    expect(text(tree, `src/${PKG}/secrets/assertions.py`)).toContain('            if _may_hold_user_info(item):\n');
    const store = text(tree, `src/${PKG}/secrets/secret_store.py`);
    expect(store).toContain('`VaultSecretStore` (HashiCorp Vault) and `AwsSecretStore`');
    // json raises RecursionError for a secret nested too deep; its frames hold the secret (R-P331).
    expect(store).toContain('_NOT_JSON = (ValueError, RecursionError)');
    expect(text(tree, `src/${PKG}/secrets/vault_secret_store.py`)).toContain('_NOT_JSON = (requests.JSONDecodeError, RecursionError)');
    expect(text(tree, 'tests/secrets/test_aws_secret_store.py')).toContain('def test_a_secret_nested_too_deep_for_json_is_an_error_without_it(');
    expect(text(tree, 'tests/secrets/test_vault_secret_store.py')).toContain('plugin = "py_defaults.secrets.assertions"');
  });

  it('one store alone names only itself and brings only its packages', () => {
    const vault = gen({ infrastructure: ['hashicorp-vault'] });
    expect(text(vault, `src/${PKG}/secrets/secret_store.py`)).toContain('`VaultSecretStore` (HashiCorp Vault) implements it');
    expect(devGroup(text(vault, 'pyproject.toml')).some((d) => d.startsWith('boto3'))).toBe(false);
    expect(text(vault, 'pyproject.toml')).toContain('    "not docker",\n');
    const vaultReadme = text(vault, 'README.md');
    expect(vaultReadme).toContain('Business Source License 1.1 (BUSL-1.1)');
    expect(vaultReadme).toContain(`\`src/${PKG}/secrets/vault_server.py\` to \`openbao/openbao:2.7.4\``);
    expect(vaultReadme).toContain('`BAO_DEV_ROOT_TOKEN_ID` and `BAO_DEV_LISTEN_ADDRESS`');
    expect(vaultReadme).toContain('does not request\n  `id-token: write`');
    expect(vaultReadme).toContain('        - uses: hashicorp/vault-action@v4\n          with:\n            url: ${{ env.VAULT_ADDR }}\n            method: jwt\n');
    expect(vaultReadme).toContain('            exportToken: true\n');
    expect(vaultReadme).toContain('      environment: ci\n      permissions:\n');
    expect(vaultReadme).toContain('            role: aqa-tests\n            jwtGithubAudience: https://vault.example.com\n');
    expect(vaultReadme).toContain("`bound_audiences` must be exactly the step's `jwtGithubAudience`");
    expect(vaultReadme).toContain('`sigstore`');
    expect(vaultReadme).toContain('repo:<owner>/<repo>:environment:ci');
    expect(vaultReadme).toContain('`token_ttl` (10 to 15 minutes)');
    // The GitHub OIDC login is about GitHub Actions: with another CI the README says nothing of a generated workflow.
    const jenkinsReadme = text(gen({ ci: ['jenkins'], infrastructure: ['hashicorp-vault'] }), 'README.md');
    expect(jenkinsReadme).toContain('Business Source License 1.1 (BUSL-1.1)');
    expect(jenkinsReadme).not.toContain('Vault from a CI job');
    expect(jenkinsReadme).not.toContain('vault-action');
    const aws = gen({ infrastructure: ['aws-secrets-manager'] });
    expect(text(aws, `src/${PKG}/secrets/secret_store.py`)).toContain('`AwsSecretStore` (AWS Secrets Manager) implements it');
    expect(devGroup(text(aws, 'pyproject.toml')).some((d) => d.startsWith('hvac'))).toBe(false);
    expect(text(aws, 'tests/conftest.py')).not.toContain('pytest_plugins');
    expect([...aws.keys()].some((p) => p.endsWith('/secrets/assertions.py'))).toBe(false);
    expect(text(aws, 'README.md')).not.toContain('OpenBao');
  });
});

describe('the build tools and the multi-module layout', () => {
  it('Poetry and pip get the same pins', () => {
    for (const buildtool of ['poetry', 'pip']) {
      const deps = devGroup(text(gen({ buildtool: [buildtool], infrastructure: ['keycloak', ...SECRETS] }), 'pyproject.toml'));
      expect(deps, buildtool).toEqual(
        expect.arrayContaining(['authlib==1.9.11', 'hvac==2.4.0', 'boto3==1.45.0', 'mypy-boto3-secretsmanager==1.45.0']),
      );
    }
  });

  it('multi: the modules go to the core module, the tests to its tests, the realm stays at the root', () => {
    const tree = gen({ buildtool: ['poetry'], infrastructure: ['keycloak', ...SECRETS] }, { structure: 'multi' });
    const paths = [...tree.keys()];
    const client = paths.find((p) => p.endsWith('/auth/auth_client.py'))!;
    expect(client).toMatch(/^framework\/[^/]+\/src\/py_defaults_core\/auth\/auth_client\.py$/);
    const core = client.split('/src/')[0]!;
    expect(paths).toContain(`${core}/src/py_defaults_core/secrets/vault_secret_store.py`);
    expect(paths).toContain(`${core}/tests/auth/test_keycloak.py`);
    expect(paths).toContain(`${core}/tests/secrets/test_aws_secret_store.py`);
    expect(paths).toContain('infra/keycloak/aqa-realm.json');
    expect(text(tree, 'conftest.py')).toContain('pytest_plugins = [\n    "py_defaults_core.auth.fixtures",\n]');
    // The token fixtures mask URLs with user info too: no second hook.
    expect(text(tree, 'conftest.py')).not.toContain('secrets.assertions');
    expect(paths.some((p) => p.endsWith('/secrets/assertions.py'))).toBe(false);
    expect(text(tree, `${core}/tests/secrets/test_vault_secret_store.py`)).toContain('plugin = "py_defaults_core.auth.fixtures"');
    // keycloak_server.py: framework/<module>/src/<package>/auth/ is 5 folders below the root.
    const server = text(tree, `${core}/src/py_defaults_core/auth/keycloak_server.py`);
    expect(server).toContain(`Path(__file__).resolve().parents[${client.split('/').length - 1}] / "infra"`);
    expect(devGroup(text(tree, 'pyproject.toml'))).toEqual(expect.arrayContaining(['authlib==1.9.11', 'hvac==2.4.0']));
  });
});

describe('the hardening of the token client and the secret stores (R-P335..R-P344)', () => {
  it('https or localhost, no redirect, bearer only, masked header, clean errors of requests and Playwright', () => {
    const tree = gen({ infrastructure: ['keycloak'] });
    const client = text(tree, `src/${PKG}/auth/auth_client.py`);
    expect(client).toContain('password: str = field(default="", repr=False, compare=False)');
    // Neither the discovery request nor the token request follows a redirect.
    expect(client).toContain('                url, headers={"Accept": "application/json"}, timeout=TIMEOUT_SECONDS, allow_redirects=False\n');
    expect(client).toContain('session.fetch_token(endpoint, allow_redirects=False, **_grant(settings))');
    expect(client).toContain('class Credential(SecretText):');
    expect(client).toContain('class AuthorizedSession(requests.Session):');
    expect(text(tree, `src/${PKG}/auth/api_request.py`)).toContain('class AuthorizedRequest:');
    expect(text(tree, '.env.example')).toMatch(/^# AUTH_ALLOW_HTTP=$/m);
    // The same values and case handling as Java and TypeScript (R-YR43).
    expect(text(tree, `src/${PKG}/auth/providers.py`)).toContain('value("AUTH_ALLOW_HTTP").lower() in ("1", "true", "yes")');
    expect(text(tree, '.gitignore')).toMatch(/^\.auth\/$/m);
    const readme = text(tree, 'README.md');
    expect(readme).toContain('- **Token endpoint checks**');
    expect(readme).toContain('never use it in\n  a run with real secrets');
    expect(readme).toContain('a request of `AuthorizedSession` or `authorized_request` raises\n  without those frames');
    expect(readme).toContain('a URL is shown up to its path, its query or\n  fragment masked: `https://idp/token?***`');
    expect(readme).toContain('Never put credentials in a URL: a token URL may have a query\n  (RFC 6749) without an `@`, which the errors and the `repr()` of the settings mask');
    // R-P687: a key in a path segment is shown as is (R-T463, R-J551).
    expect(readme).toContain('a key goes in the query of `AUTH_TOKEN_URL` or in `AUTH_CLIENT_SECRET`, never in a path segment\n  (`https://idp/<key>/token`), which is shown as is.');
    // R-P690: the assertion hook masks user info, not the query of a URL: assert on its host or path.
    expect(readme).toContain('The token fixtures mask a URL in a failed assertion for its user\n  info only, not for its query: assert on the host or the path of a token URL, not on the whole URL.');
    // R-P800: pytest's explanation of a failed == of two dataclasses shows the raw fields, not their masked repr().
    expect(readme.replace(/\s+/g, ' ')).toContain("Never compare two `AuthSettings` in an assertion either: pytest's explanation of a failed `==` shows their raw URLs, the query of the token URL included (not the client secret or the password).");
    expect(readme).toContain('A URL with user info or an `@` after its host (in its path, query or fragment:\n  `https://svc:12?<password>@idp` reads as the host `svc`)');
    expect(readme).toContain('is refused\n  without being echoed (percent-encode a literal `@` as `%40`)');
    const stub = text(tree, `src/${PKG}/auth/oidc_stub.py`);
    expect(stub).toContain('elif self.path == "/moved/.well-known/openid-configuration":');
    expect(stub).toContain('"token_endpoint": stub.token_endpoint or f"{stub.issuer}/token"');
    expect(text(tree, 'tests/auth/conftest.py')).toContain('    _oidc_server.token_endpoint = ""  # nosec B105  # an endpoint URL, not a token\n');
    const tests = text(tree, 'tests/auth/test_auth_client.py');
    expect(tests).toContain('def test_a_redirect_of_the_discovery_document_is_not_followed(oidc_stub: OidcStub) -> None:');
    expect(tests).toContain('def test_the_token_endpoint_of_the_discovery_document_follows_the_url_rules(');
    expect(tests).toContain('def test_http_to_another_host_is_allowed_with_the_opt_in() -> None:');
    // R-P681: the token endpoint that an https issuer announces is https, even on localhost or with AUTH_ALLOW_HTTP.
    expect(client).toContain('            https_only=urlsplit(self._settings.issuer).scheme == "https",\n');
    expect(client).toContain('        return f"AuthClient: {what} ({_masked(url)}) must be an https URL, as the issuer is."\n');
    expect(tests).toContain('def test_the_token_endpoint_of_an_https_issuer_is_https(oidc_stub: OidcStub, monkeypatch: pytest.MonkeyPatch) -> None:');
    expect(readme).toContain('the token endpoint that the discovery\n  document of an https issuer names must be https too');
    // R-P685: the discovered userinfo endpoint gets the bearer token: the token endpoint's rules.
    expect(client).toContain(
      '        return _url_problem(userinfo, "the userinfo endpoint of the discovery document", settings, True, https_only)\n',
    );
    // R-P686: no frame that pytest shows (--showlocals, --full-trace) keeps the discovery document in a local.
    expect(client).toContain('    __tracebackhide__ = True\n    problem = _discovery_problem(document, issuer, url, settings)\n    if problem:\n        del document\n');
    expect(client).toContain('        return _checked_discovery(_json_of(response), issuer, url, self._settings)\n');
    expect(tests).toContain('def test_a_discovered_userinfo_endpoint_with_user_info(monkeypatch):');
    expect(tests).toContain('def test_the_userinfo_endpoint_of_the_discovery_document_follows_the_url_rules(\n');
    // R-P691: the discovery document is checked for its token endpoint too, and discovery() returns a copy.
    expect(client).toContain('    token = _url_problem(\n        document["token_endpoint"], "the token endpoint of the discovery document", settings, True, https_only\n    )\n');
    expect(client).toContain('        return self._discovery.copy()\n');
    expect(tests).toContain('        client.discovery()["token_endpoint"] = elsewhere\n        assert client.token_endpoint() == oidc_stub.token_endpoint\n');
    expect(readme).toContain('`discovery()` checks both endpoints when\n  it reads the document and returns a copy of it');
    expect(readme).toContain('follows the rules of the token endpoint (call it with `allow_redirects=False`)');
    expect(text(tree, 'tests/auth/test_auth_providers.py')).toContain('def test_auth_allow_http_1_true_or_yes_allows_http_to_another_host(');
    expect(readme).toContain('The password grant is deprecated (RFC 9700, section 2.4)');
  });

  it('the stub reads the body of every POST before it answers, also of a redirect and a 404 (R-P818)', () => {
    const tree = gen({ infrastructure: ['generic-oidc'] });
    const post = /def do_POST\(self\) -> None:\n([\s\S]*?)\n\n/.exec(text(tree, `src/${PKG}/auth/oidc_stub.py`))?.[1] ?? '';
    expect(post).toContain('"/redirect-token"');
    expect(post).toContain('self._json(404, {})');
    expect(post.match(/self\.rfile\.read\(/g)).toHaveLength(1);
    expect(post.indexOf('self.rfile.read(')).toBeLessThan(post.indexOf('if self.path'));
  });

  it('Vault: https or localhost, no redirect, the BUSL-1.1 licence in the README; AWS: no botocore debug log', () => {
    const tree = gen({ infrastructure: SECRETS });
    const vault = text(tree, `src/${PKG}/secrets/vault_secret_store.py`);
    expect(vault).toContain('VAULT_ALLOW_HTTP');
    expect(vault).toContain('allow_redirects=False');
    expect(vault).toContain('VAULT_ADDR must be a plain URL, without user info, an @ in its path or fragment, a "');
    expect(vault).toContain('    if "?" in settings.addr or "#" in settings.addr:\n');
    expect(vault).toContain('raise ValueError("VaultSecretStore: VAULT_ADDR must be a URL without a query (?) or fragment (#).")');
    expect(vault).toContain('    if not url or (_host_of(url) and "?" not in url and "#" not in url):\n');
    expect(vault).toContain('shown["addr"] = _without_user_info(self.addr)');
    expect(vault).toContain('    __tracebackhide__ = True\n    host = _host_of(settings.addr)');
    expect(text(tree, 'tests/secrets/test_vault_secret_store.py')).toContain('def test_http_to_another_host_is_allowed_with_the_opt_in() -> None:');
    expect(text(tree, `src/${PKG}/secrets/moto_server.py`)).toContain('with publish_port(container, HTTP_PORT):');
    expect(text(tree, `src/${PKG}/secrets/moto_server.py`)).toContain('endpoint=container_url(container, HTTP_PORT)');
    expect(text(tree, `src/${PKG}/secrets/vault_server.py`)).toContain('addr=container_url(container, HTTP_PORT)');
    expect(text(tree, `src/${PKG}/secrets/aws_secret_store.py`)).toContain('logging.getLogger("botocore").setLevel(logging.INFO)');
    expect(text(tree, 'README.md')).toContain('Business Source License 1.1 (BUSL-1.1)');
    expect(text(tree, '.gitignore')).not.toContain('.auth/');
    expect(text(tree, '.env.example')).toContain('only when the repository or organisation variable RUN_DOCKER_TESTS is true, 1 or yes;\n# otherwise the CI runs');
  });

  it('multi: the README maps auth/ and secrets/ to the core module and .env.example names the core paths', () => {
    const tree = gen({ buildtool: ['poetry'], infrastructure: ['keycloak', ...SECRETS] }, { structure: 'multi' });
    const client = [...tree.keys()].find((p) => p.endsWith('/auth/auth_client.py'))!;
    const core = client.split('/src/')[0]!;
    const readme = text(tree, 'README.md');
    for (const folder of ['auth', 'secrets']) {
      expect(readme, folder).toContain(`- \`src/${PKG}/${folder}/\` → \`${core}/src/py_defaults_core/${folder}/\``);
      expect(readme, folder).toContain(`- \`tests/${folder}/\` → \`${core}/tests/${folder}/\``);
    }
    const example = text(tree, '.env.example');
    expect(example).toContain(`# Identity provider (${core}/src/py_defaults_core/auth/providers.py reads`);
    expect(example).toContain(`# HashiCorp Vault (${core}/src/py_defaults_core/secrets/vault_secret_store.py reads`);
  });
});

describe('a project without these options', () => {
  it('has no auth or secrets file, no AUTH_/VAULT_ keys and no pytest_plugins', () => {
    const tree = gen({});
    expect([...tree.keys()].filter((p) => /\/(auth|secrets)\/|infra\/keycloak/.test(p))).toEqual([]);
    expect(text(tree, '.env.example')).not.toMatch(/AUTH_|VAULT_|AWS_SECRET/);
    expect(text(tree, 'tests/conftest.py')).not.toContain('pytest_plugins');
    expect(text(tree, 'README.md')).not.toContain('## Identity provider and secrets');
    expect(text(tree, '.gitignore')).not.toContain('.auth/');
  });
});

describe('together with the remote browsers and the reporting plugins (plan 9h integration)', () => {
  it('the redaction of the remote browsers masks the AUTH_, VAULT_ and AWS secrets too (R-P344)', () => {
    const tree = gen({ infrastructure: ['playwright-server', 'keycloak', 'hashicorp-vault', 'aws-secrets-manager'] });
    const infra = text(tree, `src/${PKG}/infra/__init__.py`);
    for (const name of ['AUTH_CLIENT_SECRET', 'AUTH_PASSWORD', 'VAULT_TOKEN', 'AWS_SECRET_ACCESS_KEY', 'AWS_SESSION_TOKEN']) {
      expect(infra, name).toContain(`    "${name}",\n`);
    }
    expect(infra).not.toContain('SECRET_VARIABLES: Final[tuple[str, ...]] = ()');
  });

  it('without a remote browser an auth or secrets option still masks its values in the reports (QA 9h QH-3, R-P436)', () => {
    const cases: [string, string[]][] = [
      ['keycloak', ['AUTH_CLIENT_SECRET', 'AUTH_PASSWORD']],
      ['hashicorp-vault', ['VAULT_TOKEN']],
      ['aws-secrets-manager', ['AWS_SECRET_ACCESS_KEY', 'AWS_SESSION_TOKEN']],
    ];
    for (const [id, names] of cases) {
      const tree = gen({ infrastructure: [id] });
      expect(tree.has(`src/${PKG}/infra/redact.py`), id).toBe(true);
      const infra = text(tree, `src/${PKG}/infra/__init__.py`);
      for (const name of names) expect(infra, `${id} ${name}`).toContain(`    "${name}",\n`);
      expect(infra, id).not.toMatch(/playwright|urllib|def connect/);
      const conftest = text(tree, 'tests/conftest.py');
      expect(conftest, id).toContain(`from ${PKG}.infra import SECRET_VARIABLES\nfrom ${PKG}.infra.redact import final_redaction, redaction_hooks\n`);
      expect(conftest, id).toContain('pytest_runtest_makereport = redaction_hooks(SECRET_VARIABLES)[0]\npytest_runtest_logreport, pytest_collectreport = final_redaction(SECRET_VARIABLES)\n');
      expect(conftest.match(/pytest_assertrepr_compare/g), id).toBeNull();
      expect(text(tree, 'tests/infra/test_redact.py'), id).not.toMatch(/playwright|connect/);
    }
    // One name keeps its lines: the comment of its group stops ruff format from joining them (QA 9h QH-10).
    expect(text(gen({ infrastructure: ['hashicorp-vault'] }), `src/${PKG}/infra/__init__.py`)).toContain(
      'SECRET_VARIABLES: Final = (\n    # HashiCorp Vault: the token\n    "VAULT_TOKEN",\n)\n',
    );
    expect(gen({}).has(`src/${PKG}/infra/redact.py`)).toBe(false);
  });

  it('with allure-pytest the redaction also masks allure-results, before and after its file writer (review 9h RV9-1)', () => {
    for (const infrastructure of [['playwright-server'], ['hashicorp-vault'], ['keycloak', 'aws-secrets-manager']]) {
      const id = infrastructure.join();
      const tree = gen({ reports: ['allure-pytest'], infrastructure });
      const redact = text(tree, `src/${PKG}/infra/redact.py`);
      expect(redact, id).toContain('import allure_commons\nimport pytest\n');
      expect(redact, id).toContain('    @allure_commons.hookimpl(tryfirst=True)\n    def report_result(self, result: object) -> None:\n');
      expect(redact, id).toContain('    @allure_commons.hookimpl(trylast=True)\n    def report_attached_data(self, file_name: str) -> None:\n');
      expect(redact, id).toContain('        allure_commons.plugin_manager.register(plugin)\n');
      const conftest = text(tree, 'tests/conftest.py');
      expect(conftest, id).toContain('import allure_redaction, final_redaction, redaction_hooks\n');
      expect(conftest, id).toContain('\npytest_sessionstart = allure_redaction(SECRET_VARIABLES)\n');
      expect(text(tree, 'tests/infra/test_redact.py'), id).toContain('def test_the_allure_results_hold_no_secret(');
      expect(text(tree, 'README.md'), id).toContain('binary attachments');
    }
    const plain = gen({ infrastructure: ['hashicorp-vault'] });
    expect(text(plain, `src/${PKG}/infra/redact.py`)).not.toContain('allure');
    expect(text(plain, 'tests/conftest.py')).not.toContain('pytest_sessionstart');
    expect(text(plain, 'tests/infra/test_redact.py')).not.toContain('allure');
    const rp = text(gen({ reports: ['reportportal'], infrastructure: ['keycloak'] }), 'README.md');
    expect(rp).toContain('and in what goes to ReportPortal (messages, parameters,');
    expect(rp).not.toContain('the log records the ReportPortal agent sends while a test runs');
  });

  it('AWS_SECRETS_ENDPOINT: https, http to localhost, or AWS_SECRETS_ALLOW_HTTP=1; moto opts in (review 9h RV9-5)', () => {
    const tree = gen({ infrastructure: ['aws-secrets-manager'] });
    const store = text(tree, `src/${PKG}/secrets/aws_secret_store.py`);
    expect(store).toContain('allow_http=env.get("AWS_SECRETS_ALLOW_HTTP", "").strip() == "1",\n');
    expect(store).toContain('        _check_endpoint(settings)\n');
    expect(text(tree, `src/${PKG}/secrets/moto_server.py`)).toContain('endpoint=container_url(container, HTTP_PORT), allow_http=True)');
    expect(text(tree, 'tests/secrets/test_aws_secret_store.py')).toContain('def test_https_local_http_and_aws_secrets_allow_http_1_are_allowed() -> None:');
    expect(text(tree, '.env.example')).toContain('# AWS_SECRETS_ALLOW_HTTP=\n');
    expect(text(tree, 'README.md')).toContain('(`AWS_SECRETS_ALLOW_HTTP=1` allows');
  });

  it('the token fixtures join the one pytest_plugins list of the reporting plugins', () => {
    const conftest = text(gen({ infrastructure: ['keycloak'], reports: ['reportportal'] }), 'tests/conftest.py');
    expect(conftest).toContain(`pytest_plugins = [\n    "${PKG}.reporting.report_portal",\n    "${PKG}.auth.fixtures",\n    "${PKG}.infra.client_redaction",\n]\n`);
    expect(conftest.match(/^pytest_plugins = /gm)).toHaveLength(1);
  });
});
