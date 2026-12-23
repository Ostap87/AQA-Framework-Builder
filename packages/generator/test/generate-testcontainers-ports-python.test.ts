import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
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

  it('a project without testcontainers keeps docker_runtime.py without the port helpers', () => {
    expect(text(gen({ nonfunctional: ['zap'] }), RUNTIME)).not.toMatch(/publish_port|container_host|testcontainers\.core/);
    expect(gen({}).has(RUNTIME)).toBe(false);
  });
});
