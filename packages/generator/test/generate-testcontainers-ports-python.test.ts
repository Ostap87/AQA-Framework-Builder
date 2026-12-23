import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { coreSelection, readCombo } from '../../../harness/combo.mjs';
import type { FileTree } from '../src/generate.ts';
import { generatePython } from '../src/python/generate-py.ts';

// Plan Y1 part B: every Testcontainers container of a Python project publishes its ports through publish_port of
// docker_runtime.py: on 127.0.0.1 only with a local Docker engine, on every interface otherwise (R-P810 and later).

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'python'));
const PKG = 'py_defaults_single';
const RUNTIME = `src/${PKG}/docker/docker_runtime.py`;

let catalog: Catalog;
let defaults: Selection;
beforeAll(async () => {
  const loaded = await loadCatalogFromDir(join(ROOT, 'catalog', 'python'));
  catalog = { ...loaded, structures: ['single', 'multi'] };
  defaults = coreSelection(readCombo(join(ROOT, 'harness', 'combos', 'py-defaults-single.json')).selection as Selection);
});

const gen = (
  choices: Record<string, string[]>,
  { structure = 'single', includeExamples = true }: { structure?: 'single' | 'multi'; includeExamples?: boolean } = {},
): FileTree =>
  generatePython(
    resolve(catalog, {
      ...defaults,
      structure,
      project: { ...defaults.project, includeExamples },
      choices: { ...defaults.choices, ...choices },
    }),
    TEMPLATES,
    { generatorVersion: '0.1.0' },
  );
const decode = (file: { content: string | Uint8Array }): string =>
  typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return decode(file);
};

const PORT_HELPERS = ['_local_engine() -> bool', 'publish_port(container: DockerContainer, port: int) -> DockerContainer', 'container_host(container: DockerContainer) -> str'];

describe('the databases of db/containers.py', () => {
  const CONTAINERS = `src/${PKG}/db/containers.py`;
  it.each([
    ['postgresql', 'PostgresContainer', 5432],
    ['mysql', 'MySqlContainer', 3306],
    ['mariadb', 'MySqlContainer', 3306],
    ['mssql', 'SqlServerContainer', 1433],
    ['oracle', 'OracleDbContainer', 1521],
    ['mongodb', 'MongoDbContainer', 27017],
    ['redis', 'RedisContainer', 6379],
  ])('%s publishes its port with publish_port and is reached on container_host', (id, container, port) => {
    const tree = gen({ db: [id, 'testcontainers'] });
    const source = text(tree, CONTAINERS);
    expect(source).toContain(`    container = ${container}(`);
    expect(source).toContain(`    with publish_port(container, ${port}):\n`);
    expect(source).toContain(`{_address(container, ${port})}`);
    expect(source).toContain('return f"{container_host(container)}:{container.get_exposed_port(port)}"\n');
    expect(source).not.toContain('get_container_host_ip');
    expect(source).toContain(`from ${PKG}.docker.docker_runtime import container_host, publish_port\n`);
    for (const helper of PORT_HELPERS) expect(text(tree, RUNTIME), helper).toContain(`def ${helper}:\n`);
  });

  it('every container of a project with all of them, also in a multi-module project', () => {
    const db = ['postgresql', 'mysql', 'mariadb', 'mssql', 'oracle', 'mongodb', 'redis', 'testcontainers'];
    const source = text(gen({ db }), CONTAINERS);
    expect(source.match(/ with publish_port\(/g)).toHaveLength(7);
    expect(source).not.toMatch(/with \w+Container\(/);
    const multi = gen({ db }, { structure: 'multi' });
    const path = [...multi.keys()].find((p) => p.endsWith('/db/containers.py'))!;
    expect(text(multi, path)).toContain(`from ${PKG}_core.docker.docker_runtime import container_host, publish_port\n`);
  });
});

describe('the message brokers', () => {
  it('Kafka: the port is published with publish_port and the broker advertises 127.0.0.1, not localhost', () => {
    const tree = gen({ protocols: ['kafka'] });
    const test = text(tree, 'tests/protocols/test_kafka.py');
    expect(test).toContain('class LocalKafkaContainer(KafkaContainer):\n');
    expect(test).toContain('        return "127.0.0.1" if host == "localhost" else host\n');
    expect(test).toContain('    broker = LocalKafkaContainer(KAFKA_IMAGE).with_kraft()\n    with publish_port(broker, broker.port):\n');
    expect(test).not.toMatch(/with KafkaContainer\(/);
    for (const helper of PORT_HELPERS) expect(text(tree, RUNTIME), helper).toContain(`def ${helper}:\n`);
  });

  it('RabbitMQ: the port of the module (RABBITMQ_NODE_PORT can change it) is published with publish_port', () => {
    const tree = gen({ protocols: ['rabbitmq'] });
    const test = text(tree, 'tests/protocols/test_rabbitmq.py');
    expect(test).toContain('class LocalRabbitMqContainer(RabbitMqContainer):\n');
    expect(test).toContain('        return "127.0.0.1" if host == "localhost" else host\n');
    expect(test).toContain('    container = LocalRabbitMqContainer(RABBITMQ_IMAGE)\n    with publish_port(container, container.port):\n');
    expect(test).not.toMatch(/with RabbitMqContainer\(/);
    for (const helper of PORT_HELPERS) expect(text(tree, RUNTIME), helper).toContain(`def ${helper}:\n`);
  });
});

describe('the other containers', () => {
  it('Toxiproxy publishes the port of its API and the port of the proxy', () => {
    const test = text(gen({ nonfunctional: ['toxiproxy'] }), 'tests/nonfunctional/test_toxiproxy.py');
    expect(test).toContain('with publish_port(publish_port(container, API_PORT), PROXY_PORT):\n');
    expect(test).toContain('Toxiproxy(container_url(container, API_PORT))');
    expect(test).toContain('yield api, container_url(container, PROXY_PORT)\n');
  });

  it('Mailpit publishes the SMTP port and the port of its API', () => {
    const module = text(gen({ utilities: ['mailpit'] }), `src/${PKG}/utilities/mailpit.py`);
    expect(module).toContain('with publish_port(publish_port(container, _SMTP_PORT), _HTTP_PORT):\n');
    expect(module).toContain('container_host(container),\n');
    expect(module).toContain('MailpitClient(container_url(container, _HTTP_PORT))');
  });

  it.each(['aws-sdk', 'minio'])('the S3 test server of %s', (id) => {
    const module = text(gen({ utilities: [id] }), `src/${PKG}/utilities/s3_test_server.py`);
    expect(module).toContain('with publish_port(container, _S3_PORT):\n');
    expect(module).toContain('S3TestServer(container_host(container), container.get_exposed_port(_S3_PORT), access_key, secret_key)');
  });

  it('Azurite and fake-gcs-server', () => {
    const tree = gen({ utilities: ['azure-sdk', 'google-cloud'] });
    const azure = text(tree, 'tests/utilities/test_azure_blob.py');
    expect(azure).toContain('with publish_port(azurite, _BLOB_PORT):\n');
    expect(azure).toContain('endpoint = f"{container_url(azurite, _BLOB_PORT)}/{_ACCOUNT}"\n');
    const gcs = text(tree, 'tests/utilities/test_gcs.py');
    expect(gcs).toContain('with publish_port(emulator, _GCS_PORT):\n');
    expect(gcs).toContain('client_options={"api_endpoint": endpoint}');
    expect(gcs).toContain('endpoint = container_url(emulator, _GCS_PORT)\n');
  });
});

describe('every option of the catalog that brings testcontainers', () => {
  it('starts its containers with publish_port only', () => {
    const ids = catalog.options.filter((option) =>
      option.versions.some((version) => (version.packages ?? []).some(({ name }) => name === 'testcontainers')),
    );
    const visible = ids.filter((option) => !option.id.startsWith('testcontainers'));
    expect(visible.length).toBeGreaterThanOrEqual(13);
    for (const { id, step } of visible) {
      const tree = gen(id === 'selenium-grid' ? { web: ['selenium'], [step]: [id] } : { [step]: [id] });
      expect(text(tree, RUNTIME), id).toContain('def publish_port(');
      const users = [...tree].filter(
        ([path, file]) => path.endsWith('.py') && path !== RUNTIME && /from testcontainers\.(?:core\.container|community)/.test(decode(file)),
      );
      expect(users.length, id).toBeGreaterThan(0);
      for (const [path, file] of users) {
        const source = decode(file);
        expect(source, path).toContain('with publish_port(');
        expect(source, path).not.toMatch(/with_exposed_ports|with_bind_ports|container\.ports/);
        // Only the brokers' own host goes past container_host: they hand it to their clients.
        expect(source.replace('super().get_container_host_ip()', ''), path).not.toContain('.get_container_host_ip()');
      }
    }
  });

  it('the README says where the ports are published, only in the sections of these containers', () => {
    const sentence = /With a local Docker engine\s+(?:the port of a container is|its ports are|the ports of these containers are)\s+published on 127\.0\.0\.1 only\./g;
    const readme = text(gen({ db: ['postgresql', 'testcontainers'], nonfunctional: ['toxiproxy'], utilities: ['mailpit'] }), 'README.md');
    expect(readme.match(sentence)).toHaveLength(3);
    expect(text(gen({ db: ['postgresql'] }), 'README.md')).not.toMatch(sentence);
  });

  it('the README tells how to publish the port of a container of your own, only next to the helper', () => {
    const readmes = [
      gen({ protocols: ['kafka'] }),
      gen({ protocols: ['kafka'] }, { includeExamples: false }),
      gen({ infrastructure: ['keycloak'] }),
      gen({ db: ['redis', 'testcontainers'] }, { structure: 'multi' }),
    ].map((tree) => text(tree, 'README.md'));
    for (const readme of readmes) {
      expect(readme).toContain('`with publish_port(container, port):`');
      expect(readme).toContain('`container_url(container, port)`');
      expect(readme.match(/with_exposed_ports/g)).toHaveLength(1);
    }
    for (const tree of [gen({ nonfunctional: ['zap'] }), gen({})]) expect(text(tree, 'README.md')).not.toMatch(/publish_port|with_exposed_ports/);
  });

  it('the README and publish_port say when a port stays open', () => {
    const tree = gen({ protocols: ['kafka'] });
    expect(text(tree, 'README.md').replace(/\s+/g, ' ')).toContain(
      'With a remote engine, with Testcontainers Cloud, or when the tests themselves run in a container, the ports stay open on every network interface',
    );
    expect(text(gen({ nonfunctional: ['zap'] }), 'README.md')).not.toContain('Testcontainers Cloud');
    const runtime = text(tree, RUNTIME).replace(/\s+/g, ' ');
    expect(text(tree, 'README.md').replace(/\s+/g, ' ')).toContain('`publish_port` closes the port of Ryuk, the clean-up container of Testcontainers, too');
    expect(runtime).toContain('before 28.0.0');
    expect(runtime).toContain('A later with_exposed_ports of the same port opens it again');
    expect(runtime).not.toContain('out of reach of the network');
  });

  it('a project without testcontainers keeps docker_runtime.py without the port helpers', () => {
    expect(text(gen({ nonfunctional: ['zap'] }), RUNTIME)).not.toMatch(/publish_port|container_host|testcontainers\.core/);
    expect(gen({}).has(RUNTIME)).toBe(false);
  });
});

// docker_runtime.py runs against stand-ins of pytest and testcontainers: only the decision is under test here.
// What docker-py 7.2.0 makes of each engine address (`DockerClient().client.api.base_url`, recorded from the real library
// with testcontainers 4.15.0); it refuses an address that is not here.
const ADDRESSES: Record<string, string> = {
  '': 'http+docker://localnpipe', // Windows; http+docker://localhost elsewhere
  'npipe:////./pipe/docker_engine': 'http+docker://localnpipe',
  'unix:///var/run/docker.sock': 'http+docker://localhost',
  'UNIX:///var/run/docker.sock': 'http+docker://localhost',
  'http+unix:///var/run/docker.sock': 'http+docker://localhost',
  'tcp://127.0.0.1:2375': 'http://127.0.0.1:2375',
  'tcp://127.0.0.1:50321': 'http://127.0.0.1:50321',
  'tcp://LOCALHOST:2375': 'http://LOCALHOST:2375',
  'https://localhost:2376': 'https://localhost:2376',
  '127.0.0.1:2375': 'http://127.0.0.1:2375',
  'tcp://:2375': 'http://127.0.0.1:2375',
  ':2375': 'http://127.0.0.1:2375',
  'tcp://10.0.0.5:2376': 'http://10.0.0.5:2376',
  '10.0.0.5:2375': 'http://10.0.0.5:2375',
  'tcp://localhost.example:2375': 'http://localhost.example:2375',
  'ssh://user@localhost': 'http+docker://ssh',
  'SSH://user@127.0.0.1': 'http+docker://ssh',
};
const FAKES: Record<string, string> = {
  'pytest.py': '',
  'fake.py': 'import json, os\nCASE = json.loads(os.environ["CASE"])\nCALLS = []\nCREATED = {}\n',
  'testcontainers/__init__.py': '',
  'testcontainers/core/__init__.py': '',
  'testcontainers/core/config.py': `from enum import Enum
from types import SimpleNamespace
from fake import CASE
class ConnectionMode(Enum):
    bridge_ip = "bridge_ip"
    gateway_ip = "gateway_ip"
    docker_host = "docker_host"
mode = CASE.get("mode")
testcontainers_config = SimpleNamespace(connection_mode_override=mode and ConnectionMode(mode), tc_host_override=CASE.get("override"), ryuk_disabled=CASE.get("ryuk") == "disabled")
`,
  'testcontainers/core/labels.py': 'SESSION_ID = "s1"\n',
  // Reaper as in testcontainers 4.15.0: one Ryuk per process, started with a port on every interface.
  'testcontainers/core/container.py': `from fake import CASE, CREATED
from testcontainers.core.docker_client import DockerClient
class DockerContainer:
    def __init__(self):
        self.ports = {}
    def get_container_host_ip(self):
        return "ENGINE"
class Reaper:
    _instance = None
    @classmethod
    def get_instance(cls):
        if Reaper._instance is None:
            name = "renamed" if CASE.get("ryuk") == "renamed" else "testcontainers-ryuk-s1"
            if CASE.get("ryuk") == "past the hook":
                CREATED[name] = {"8080": None}
            else:
                DockerClient.create(None, "ryuk", ports={"8080": None}, name=name)
            DockerClient.create(None, "other", ports={"1": None}, name="other")
            Reaper._instance = Reaper()
        return Reaper._instance
    @classmethod
    def delete_instance(cls):
        CREATED.clear()
        Reaper._instance = None
`,
  'testcontainers/core/utils.py': 'from fake import CASE\ndef inside_container():\n    return CASE.get("inside", False)\n',
  'testcontainers/core/docker_client.py': `from types import SimpleNamespace
from fake import CALLS, CASE, CREATED
def running(filters):
    CALLS.append("list")
    host = lambda binding: binding[0] if binding else "0.0.0.0"
    return [
        SimpleNamespace(ports={f"{port}/tcp": [{"HostIp": host(binding), "HostPort": "1"}] for port, binding in ports.items()})
        for name, ports in CREATED.items()
        if filters["name"] in name
    ]
def info():
    CALLS.append("info")
    if "version" not in CASE:
        raise ConnectionError("no answer")
    return {"ServerVersion": CASE["version"]}
class DockerClient:
    def __init__(self):
        host = CASE.get("host", "")
        if host not in CASE["addresses"]:
            raise ValueError(f"Invalid bind address: {host}")
        CALLS.append("open")
        self.client = SimpleNamespace(
            info=info,
            close=lambda: CALLS.append("close"),
            api=SimpleNamespace(base_url=CASE["addresses"][host]),
            containers=SimpleNamespace(list=running),
        )
    def create(self, image, command=None, environment=None, ports=None, labels=None, name=None):
        CREATED[name] = ports
`,
  'run.py': `import json
import warnings
import docker_runtime
from fake import CALLS, CASE, CREATED
from testcontainers.core.container import DockerContainer, Reaper
from testcontainers.core.docker_client import DockerClient
create = DockerClient.create
if CASE.get("ryuk") == "running":
    Reaper.get_instance()
container = DockerContainer()
with warnings.catch_warnings(record=True) as caught:
    warnings.simplefilter("always")
    try:
        docker_runtime.publish_port(docker_runtime.publish_port(container, 1), 2)
        if CASE.get("ryuk") == "started again":
            Reaper.delete_instance()
            docker_runtime.publish_port(container, 1)
    except RuntimeError:
        if CREATED:  # SystemExit prints no traceback, which would still show the RuntimeError the test looks for
            raise SystemExit(f"still running: {CREATED}")
        raise
assert DockerClient.create is create
print(json.dumps({
    "ports": container.ports,
    "host": docker_runtime.container_host(container),
    "asked": CALLS.count("info"),
    "containers": CREATED,
    "checks": CALLS.count("list"),
    "warnings": [str(warning.message) for warning in caught],
}))
assert CALLS.count("open") == CALLS.count("close"), CALLS
`,
};
const PYTHON = ['python3', 'python', 'py'].find(
  (command) => spawnSync(command, ['-c', 'import sys; sys.exit(sys.version_info < (3, 10))']).status === 0,
);

// Without Python on a developer's machine the cases are skipped; CI has one.
describe.skipIf(PYTHON === undefined && !process.env['CI'])('_local_engine', () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'fb-docker-runtime-'));
    mkdirSync(join(dir, 'testcontainers', 'core'), { recursive: true });
    for (const [path, content] of Object.entries(FAKES)) writeFileSync(join(dir, path), content);
    writeFileSync(join(dir, 'docker_runtime.py'), text(gen({ protocols: ['kafka'] }), RUNTIME));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const run = (input: object): Record<string, unknown> => {
    const child = spawnSync(PYTHON ?? 'python3', ['-B', 'run.py'], { cwd: dir, encoding: 'utf8', env: { ...process.env, CASE: JSON.stringify({ addresses: ADDRESSES, ...input }) } });
    if (child.status !== 0) throw new Error(child.stderr || String(child.error));
    return JSON.parse(child.stdout);
  };
  const decision = (input: object): unknown => {
    const { ports, host, asked } = run(input);
    return { ports, host, asked };
  };
  const loopback = { '1': ['127.0.0.1', null], '2': ['127.0.0.1', null] };
  const everyInterface = { '1': null, '2': null };
  // The version in the log of the Testcontainers Cloud documentation (https://testcontainers.com/cloud/docs/).
  const CLOUD = '70+testcontainerscloud';

  it.each([
    ['the default engine', {}],
    ['a named pipe', { host: 'npipe:////./pipe/docker_engine' }],
    ['a socket', { host: 'unix:///var/run/docker.sock' }],
    ['TCP on 127.0.0.1', { host: 'tcp://127.0.0.1:2375' }],
    ['TCP on LOCALHOST', { host: 'tcp://LOCALHOST:2375' }],
    ['https on localhost', { host: 'https://localhost:2376' }],
    ['an address without a scheme', { host: '127.0.0.1:2375' }],
    ['TCP without a host', { host: 'tcp://:2375' }],
    ['a port only', { host: ':2375' }],
    ['a socket with http+unix', { host: 'http+unix:///var/run/docker.sock' }],
    ['a socket in capitals', { host: 'UNIX:///var/run/docker.sock' }],
    ['TC_HOST=localhost', { override: 'localhost' }],
  ])('%s is local and is asked for its version once', (_, input) => {
    expect(decision({ ...input, version: '29.1.3' })).toEqual({ ports: loopback, host: '127.0.0.1', asked: 1 });
  });

  it.each([
    ['tc.host or DOCKER_HOST', { host: 'tcp://127.0.0.1:50321' }],
    ['a socket', { host: 'unix:///var/run/docker.sock' }],
    ['the default engine', {}],
  ])('Testcontainers Cloud is not local, reached through %s', (_, input) => {
    expect(decision({ ...input, version: CLOUD })).toEqual({ ports: everyInterface, host: 'ENGINE', asked: 1 });
  });

  it.each([
    ['a TCP engine elsewhere', { host: 'tcp://10.0.0.5:2376' }],
    ['an engine elsewhere without a scheme', { host: '10.0.0.5:2375' }],
    ['a name that only starts with localhost', { host: 'tcp://localhost.example:2375' }],
    ['ssh', { host: 'ssh://user@localhost' }],
    ['ssh in capitals', { host: 'SSH://user@127.0.0.1' }],
    ['another TC_HOST', { override: 'docker.example' }],
    ['another connection mode', { mode: 'gateway_ip' }],
    ['tests in a container', { inside: true }],
  ])('%s is not local and is not asked', (_, input) => {
    expect(decision({ ...input, version: '29.1.3' })).toEqual({ ports: everyInterface, host: 'ENGINE', asked: 0 });
  });

  it('an address that docker-py refuses is an error, not an open port', () => {
    expect(() => run({ host: 'localhost:2375', version: '29.1.3' })).toThrow('Invalid bind address: localhost:2375');
  });

  it('an engine on this machine that does not tell its version counts as local: the ports stay closed to the network', () => {
    expect(decision({ host: 'tcp://127.0.0.1:2375' })).toEqual({ ports: loopback, host: '127.0.0.1', asked: 1 });
  });

  // Ryuk, the clean-up container of Testcontainers, holds the Docker socket and has no login (R-P817).
  const open = { other: { '1': null } };
  const ryukOn = (binding: unknown): object => ({ containers: { 'testcontainers-ryuk-s1': { '8080': binding }, ...open } });

  it('publish_port starts Ryuk on 127.0.0.1, checks it once and leaves every other container alone', () => {
    expect(run({ version: '29.1.3' })).toMatchObject({ ...ryukOn(['127.0.0.1', null]), checks: 1, warnings: [] });
  });

  it('a Ryuk started again in the same process is on 127.0.0.1 and checked too', () => {
    expect(run({ version: '29.1.3', ryuk: 'started again' })).toMatchObject({ ...ryukOn(['127.0.0.1', null]), checks: 2, warnings: [] });
  });

  it.each([
    ['TESTCONTAINERS_RYUK_DISABLED', { ryuk: 'disabled', version: '29.1.3' }],
    ['a remote engine', { host: 'tcp://10.0.0.5:2376', version: '29.1.3' }],
    ['Testcontainers Cloud', { version: CLOUD }],
    ['tests in a container', { inside: true, version: '29.1.3' }],
  ])('%s: publish_port does not touch Ryuk', (_, input) => {
    expect(run(input)).toMatchObject({ containers: {}, checks: 0, warnings: [] });
  });

  it.each(['past the hook', 'renamed'])('a library version that starts Ryuk %s is an error, and that Ryuk is stopped', (ryuk) => {
    expect(() => run({ version: '29.1.3', ryuk })).toThrow(/RuntimeError: .*Ryuk.*docker_runtime\.py/);
  });

  it('a Ryuk that a container without publish_port started before stays as it is, with a warning', () => {
    const result = run({ version: '29.1.3', ryuk: 'running' });
    expect(result).toMatchObject({ ...ryukOn(null), ports: loopback, checks: 1 });
    expect(result['warnings']).toEqual(Array(2).fill(expect.stringMatching(/Ryuk.*publish_port/))); // one per call; pytest groups them
  });
});
