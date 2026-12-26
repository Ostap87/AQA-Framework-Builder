import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { coreSelection, readCombo } from '../../../harness/combo.mjs';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';

// Plan Y1 part B: every Testcontainers container of a TypeScript project is created by localContainer(), which publishes
// its ports on 127.0.0.1 only with a local engine, on every interface otherwise (R-T710 and later).

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'typescript'));
const HELPER = 'src/docker/localContainer.ts';

let catalog: Catalog;
let defaults: Selection;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'typescript'));
  defaults = coreSelection(readCombo(join(ROOT, 'harness', 'combos', 'ts-defaults-node24-single.json')).selection as Selection);
});

const gen = (choices: Record<string, string[]>, structure: 'single' | 'multi' = 'single'): FileTree =>
  generate(resolve(catalog, { ...defaults, structure, choices: { ...defaults.choices, ...choices } }), TEMPLATES, {
    generatorVersion: '0.1.0',
  });
const decode = (file: { content: string | Uint8Array }): string =>
  typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return decode(file);
};

const CONTAINERS: [option: string, choices: Record<string, string[]>, file: string, created: string][] = [
  ['postgresql', { db: ['postgresql', 'testcontainers'] }, 'tests/db/sqlContainers.ts', 'localContainer(PostgreSqlContainer, '],
  ['mysql', { db: ['mysql', 'testcontainers'] }, 'tests/db/sqlContainers.ts', 'localContainer(MySqlContainer, '],
  ['mariadb', { db: ['mariadb', 'testcontainers'] }, 'tests/db/sqlContainers.ts', 'localContainer(MariaDbContainer, '],
  ['mssql', { db: ['mssql', 'testcontainers'] }, 'tests/db/sqlContainers.ts', 'localContainer(MSSQLServerContainer, '],
  ['oracle', { db: ['oracle', 'testcontainers'] }, 'tests/db/sqlContainers.ts', 'localContainer(OracleDbContainer, '],
  ['mongodb', { db: ['mongodb', 'testcontainers'] }, 'tests/db/mongodb.spec.ts', 'localContainer(MongoDBContainer, '],
  ['redis', { db: ['ioredis', 'testcontainers'] }, 'tests/db/keyValueSuite.ts', 'localContainer(RedisContainer, '],
  ['kafka', { protocols: ['kafka'] }, 'tests/protocols/kafka.spec.ts', 'localContainer(KafkaContainer, '],
  ['rabbitmq', { protocols: ['rabbitmq'] }, 'tests/protocols/rabbitmq.spec.ts', 'localContainer(RabbitMQContainer, '],
  ['toxiproxy', { nonfunctional: ['toxiproxy'] }, 'tests/nonfunctional/toxiproxy.spec.ts', 'localContainer(ToxiProxyContainer, '],
  ['keycloak', { infrastructure: ['keycloak'] }, 'tests/infra/keycloak.spec.ts', 'localContainer(GenericContainer, '],
  ['hashicorp-vault', { infrastructure: ['hashicorp-vault'] }, 'tests/infra/vaultSecretStore.spec.ts', 'localContainer(VaultContainer, '],
  ['aws-secrets-manager', { infrastructure: ['aws-secrets-manager'] }, 'tests/infra/awsSecretStore.spec.ts', 'localContainer(LocalstackContainer, '],
  ['playwright-server', { infrastructure: ['playwright-server'] }, 'tests/infra/playwrightServer.spec.ts', 'localContainer(GenericContainer, '],
  ['aws-sdk-s3', { utilities: ['aws-sdk-s3'] }, 'src/utilities/s3TestServer.ts', 'localContainer(GenericContainer, '],
  ['minio', { utilities: ['minio'] }, 'src/utilities/s3TestServer.ts', 'localContainer(GenericContainer, '],
  ['mailpit', { utilities: ['mailpit'] }, 'src/utilities/mailpit.ts', 'localContainer(GenericContainer, '],
  ['azure-storage-blob', { utilities: ['azure-storage-blob'] }, 'tests/utilities/azureBlob.spec.ts', 'localContainer(AzuriteContainer, '],
  ['google-cloud-storage', { utilities: ['google-cloud-storage'] }, 'tests/utilities/gcs.spec.ts', 'localContainer(CloudStorageEmulatorContainer, '],
];

describe('the containers of a TypeScript project', () => {
  it.each(CONTAINERS)('%s is created by localContainer', (_option, choices, file, created) => {
    const tree = gen(choices);
    const source = text(tree, file);
    expect(source).toContain(created);
    expect(source).toMatch(/import \{ localContainer \} from '[./]+\/(?:src\/)?docker\/localContainer\.ts';/);
    expect(tree.has(HELPER)).toBe(true);
  });

  it('no file creates a container of its own, in single and in multi', () => {
    const everything: Record<string, string[]> = {};
    for (const [, choices] of CONTAINERS) {
      for (const [step, ids] of Object.entries(choices)) everything[step] = [...new Set([...(everything[step] ?? []), ...ids])];
    }
    for (const structure of ['single', 'multi'] as const) {
      const tree = gen(everything, structure);
      const sources = [...tree].filter(([path]) => path.endsWith('.ts'));
      const direct = sources.filter(([, file]) => /new \w*Container\(/.test(decode(file))).map(([path]) => path);
      expect(direct.filter((path) => !path.endsWith('docker/localContainer.ts')), structure).toEqual([]);
      expect(direct, structure).toHaveLength(1);
      // The helpers in src/utilities import it by a relative path: both must be in the same module.
      const [utilities] = sources.map(([path]) => path).filter((path) => path.endsWith('src/utilities/mailpit.ts'));
      expect(tree.has(utilities!.replace('utilities/mailpit.ts', 'docker/localContainer.ts')), structure).toBe(true);
    }
  });

  it('no template creates a container of its own or advises it, the README included', () => {
    const root = join(ROOT, 'templates', 'typescript');
    const direct = readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && /new\s+\w*Container\(/.test(readFileSync(join(entry.parentPath, entry.name), 'utf8')))
      .map((entry) => entry.name);
    expect(direct).toEqual(['localContainer.ts']);
  });

  it('names the cases in which ports stay open, and the login of the sshd helper', () => {
    const tree = gen({ nonfunctional: ['toxiproxy'] });
    const words = (path: string): string => text(tree, path).replace(/\n(?:\/\/| \*)?\s*/g, ' ');
    const readme = words('README.md');
    expect(readme).toContain('When the tests themselves run in a container');
    expect(readme).toContain('with a remote engine and with Testcontainers Cloud the ports stay on every interface');
    expect(words(HELPER)).not.toContain('out of reach of the network');
    expect(words(HELPER)).toContain('Docker Engine before 28.0.0');
    expect(words('tests/nonfunctional/toxiproxy.spec.ts')).toContain('the fixed login root/root');
    expect(readme).toContain('Ryuk');
  });

  it('says for Yarn, which installs a second testcontainers, that an import alone does not cover that copy', () => {
    const readme = (...tool: string[]): string =>
      text(gen({ buildtool: tool, nonfunctional: ['toxiproxy'] }), 'README.md').replace(/\n\s*/g, ' ');
    const note = 'before the first `localContainer` call for a class of that copy publishes its own ports and the port of Ryuk';
    expect(readme('yarn')).toContain(note);
    expect(readme('yarn')).toContain('if its port is open. With Yarn a container module');
    expect(readme()).not.toContain(note); // npm, the default
    expect(readme('pnpm')).not.toContain(note);
  });

  it('a project without containers has no helper', () => {
    expect(gen({}).has(HELPER)).toBe(false);
  });
});

// The state of the stand-in engine, shared by both copies of the stand-in testcontainers package.
const ENGINE = `
export const calls = [];
export const containers = [];
export const engine = { host: 'localhost', modem: { socketPath: '//./pipe/docker_engine' }, version: '29.1.0', skip: [], skipRyuk: [], publishAll: false,
  ryukLabel: 'org.testcontainers.ryuk', sessionLabel: 'org.testcontainers.session-id' };
`;
// A stand-in for the testcontainers package: the lifecycle of GenericContainer.start() of 12.2.2 without an engine, with
// the containers that the package creates itself: Ryuk (found again by its labels) and the SSH server.
const FAKE = `
import { calls, containers, engine } from 'fake-engine';
const byId = (id) => containers.find((container) => container.id === id);
export async function getContainerRuntimeClient() {
  return {
    info: { containerRuntime: { host: engine.host, serverVersion: engine.version } },
    container: {
      dockerode: { modem: engine.modem },
      getById: (id) => id,
      list: async () => containers.filter(({ state }) => state === 'running').map(({ id, labels }) => ({ Id: id, Labels: labels })),
      inspect: async (id) => ({ Config: { Image: byId(id).image }, HostConfig: byId(id).hostConfig }),
      remove: async (id) => { byId(id).state = 'removed'; if (!byId(id).helper) calls.push('remove'); },
    },
  };
}
let session;
async function getSession() {
  if (session) return session;
  const running = containers.find(({ state, labels }) => state === 'running' && labels[engine.ryukLabel] === 'true');
  if (process.env.TESTCONTAINERS_RYUK_DISABLED === 'true') return (session = 'without-ryuk');
  if (running) return (session = running.labels[engine.sessionLabel]);
  const ryuk = new GenericContainer('testcontainers/ryuk:0.14.0').withExposedPorts(8080);
  ryuk.labels = { [engine.ryukLabel]: 'true', [engine.sessionLabel]: 'session-1' };
  await ryuk.start();
  return (session = 'session-1');
}
export class TestContainers {
  static async exposeHostPorts() {
    await getSession();
    await new GenericContainer('testcontainers/sshd:1.4.0').withExposedPorts(22).start();
  }
}
export class GenericContainer {
  hostConfig = {};
  labels = {};
  autoCleanup = true;
  reuse = false;
  constructor(image) { this.image = image; }
  withAutoCleanup(autoCleanup) { this.autoCleanup = autoCleanup; return this; }
  withExposedPorts(...ports) {
    this.hostConfig.PortBindings = { ...this.hostConfig.PortBindings,
      ...Object.fromEntries(ports.map((port) => [port + '/tcp', [{ HostPort: '0' }]])) };
    return this;
  }
  async start() {
    const ryuk = this.image.startsWith('testcontainers/ryuk');
    const helper = this.image.startsWith('testcontainers/');
    const skip = ryuk ? [...engine.skip, ...engine.skipRyuk] : engine.skip;
    if (!skip.includes('beforeContainerCreated')) await this.beforeContainerCreated?.();
    if (!ryuk && this.autoCleanup) this.labels[engine.sessionLabel] = await getSession();
    const id = 'c' + (containers.length + 1);
    const created = { id, image: this.image, helper, labels: this.labels, state: 'created',
      hostConfig: { ...structuredClone(this.hostConfig), PublishAllPorts: engine.publishAll } };
    containers.push(created);
    if (!helper) calls.push('create');
    if (!skip.includes('containerCreated')) await this.containerCreated?.(id);
    created.state = 'running';
    if (!helper) calls.push('start');
    const started = { getId: () => id, getHost: () => engine.host, getLabels: () => this.labels,
      stop: async () => { created.state = 'stopped'; calls.push('stop'); } };
    await this.containerStarted?.(started, {}, false);
    return started;
  }
}
export class ModuleContainer extends GenericContainer {
  constructor(image) { super(image); this.withExposedPorts(1); }
  async beforeContainerCreated() { this.withExposedPorts(2); }
  // As KafkaContainer: the address it advertises to the clients.
  async containerStarted(container) { this.advertised = container.getHost(); }
  async start() { this.withExposedPorts(3); const started = await super.start(); return { ...started, module: true, getHost: () => started.getHost() }; }
}
`;
const NESTED = `
import { GenericContainer } from 'testcontainers';
export const NestedBase = GenericContainer;
export class NestedContainer extends GenericContainer { constructor(image) { super(image); this.withExposedPorts(1); } }
`;
// The version in the log of the Testcontainers Cloud documentation (https://testcontainers.com/cloud/docs/).
const CLOUD = '70+testcontainerscloud';
// existsSync is replaced, so that the result does not depend on whether this test itself runs in a container.
const RUN = `
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { calls, engine } from 'fake-engine';
import { GenericContainer, ModuleContainer } from 'testcontainers';
import { isLocalEngine, localContainer } from './localContainer.ts';
const { connection, containerFile, disableRyuk, ...changes } = JSON.parse(process.argv[2]);
fs.existsSync = (path) => path === containerFile;
syncBuiltinESMExports();
if (connection) {
  console.log(JSON.stringify({ local: isLocalEngine(connection) }));
} else {
  Object.assign(engine, changes);
  if (disableRyuk) process.env.TESTCONTAINERS_RYUK_DISABLED = 'true';
  const container = localContainer(ModuleContainer, 'image:1');
  const result = await container.start().then((started) => ({ module: started.module, host: started.getHost(), advertised: container.advertised }), (error) => ({ error: error.message }));
  const base = container instanceof ModuleContainer && container instanceof GenericContainer && container.image === 'image:1';
  console.log(JSON.stringify({ ...result, base, calls, bindings: container.hostConfig.PortBindings }));
}
`;
// Runs a few lines of test code, then prints what is left: the address of each container's ports, and its state.
const SCRIPT = (code: string, before: string): string => `
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { containers, engine } from 'fake-engine';
import { GenericContainer, ModuleContainer, TestContainers } from 'testcontainers';
import { NestedBase, NestedContainer } from 'nested-module';
fs.existsSync = (path) => path === engine.containerFile;
syncBuiltinESMExports();
const log = [];
const warnings = [];
process.on('warning', ({ message }) => { if (message.includes('localContainer')) warnings.push(message); });
${before}
const { localContainer } = await import('./localContainer.ts');
const start = (container) => container.start().then(() => 'started', (error) => error.message);
${code}
await new Promise((resolve) => setImmediate(resolve));
const address = ({ hostConfig }) => [...new Set(Object.values(hostConfig.PortBindings).flat().map(({ HostIp }) => HostIp ?? 'every interface'))].join();
console.log(JSON.stringify({ log, warnings, containers: containers.map((container) => container.image + ' ' + address(container) + ' ' + container.state) }));
`;

describe('localContainer', () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'fb-local-container-'));
    const fake = join(dir, 'node_modules', 'testcontainers');
    mkdirSync(fake, { recursive: true });
    writeFileSync(join(dir, 'package.json'), '{ "type": "module" }');
    writeFileSync(join(fake, 'package.json'), '{ "name": "testcontainers", "type": "module", "exports": "./index.js" }');
    writeFileSync(join(fake, 'index.js'), FAKE);
    // Yarn gives a module a testcontainers package of its own.
    const nested = join(dir, 'node_modules', 'nested-module');
    cpSync(fake, join(nested, 'node_modules', 'testcontainers'), { recursive: true });
    for (const [path, name, source] of [[nested, 'nested-module', NESTED], [join(dir, 'node_modules', 'fake-engine'), 'fake-engine', ENGINE]] as const) {
      mkdirSync(path, { recursive: true });
      writeFileSync(join(path, 'package.json'), `{ "name": "${name}", "type": "module", "exports": "./index.js" }`);
      writeFileSync(join(path, 'index.js'), source);
    }
    writeFileSync(join(dir, 'localContainer.ts'), text(gen({ protocols: ['kafka'] }), HELPER));
    writeFileSync(join(dir, 'run.ts'), RUN);
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const run = (input: object): { status: number | null; stderr: string; output: Record<string, unknown> } => {
    const child = spawnSync(process.execPath, ['run.ts', JSON.stringify(input)], { cwd: dir, encoding: 'utf8' });
    return { status: child.status, stderr: child.stderr, output: child.stdout ? (JSON.parse(child.stdout) as Record<string, unknown>) : {} };
  };
  const loopback = [{ HostPort: '0', HostIp: '127.0.0.1' }];
  const everyInterface = [{ HostPort: '0' }];

  it('publishes every port on 127.0.0.1 with a local engine, also the ports a module adds late, and answers that host', () => {
    expect(run({}).output).toEqual({
      module: true,
      host: '127.0.0.1',
      advertised: '127.0.0.1',
      base: true,
      calls: ['create', 'start'],
      bindings: { '1/tcp': loopback, '2/tcp': loopback, '3/tcp': loopback },
    });
  });

  it('leaves the ports as Testcontainers publishes them with a remote engine', () => {
    expect(run({ host: 'build.example.com', modem: { host: 'build.example.com' } }).output).toEqual({
      module: true,
      host: 'build.example.com',
      advertised: 'build.example.com',
      base: true,
      calls: ['create', 'start'],
      bindings: { '1/tcp': everyInterface, '2/tcp': everyInterface, '3/tcp': everyInterface },
    });
  });

  it.each([
    ['Testcontainers Cloud', { host: '127.0.0.1', modem: { host: '127.0.0.1' }, version: CLOUD }],
    ['tests in a Docker container', { containerFile: '/.dockerenv' }],
    ['tests in a Podman container', { containerFile: '/run/.containerenv' }],
  ])('leaves the ports as they are: %s', (_name, input) => {
    expect(run(input).output['bindings']).toEqual({ '1/tcp': everyInterface, '2/tcp': everyInterface, '3/tcp': everyInterface });
  });

  it('removes the container before it starts when Testcontainers ignores the binding hook', () => {
    const { output } = run({ disableRyuk: true, skip: ['beforeContainerCreated'] });
    expect(output['error']).toContain('beyond 127.0.0.1');
    expect(output['calls']).toEqual(['create', 'remove']);
  });

  it('removes the container before it starts when the engine would publish all exposed ports', () => {
    const { output } = run({ disableRyuk: true, publishAll: true });
    expect(output['error']).toContain('would publish all exposed ports beyond 127.0.0.1');
    expect(output['calls']).toEqual(['create', 'remove']);
  });

  it('stops the container and fails when Testcontainers ignores both hooks', () => {
    const { output } = run({ disableRyuk: true, skip: ['beforeContainerCreated', 'containerCreated'] });
    expect(output['error']).toContain('beyond 127.0.0.1');
    expect(output['calls']).toEqual(['create', 'start', 'stop']);
  });

  it.each([
    ['a Unix socket', { containerHost: 'localhost', socketPath: '/var/run/docker.sock' }, true],
    ['a named pipe', { containerHost: 'localhost', socketPath: '//./pipe/docker_engine' }, true],
    ['a socket with TESTCONTAINERS_HOST_OVERRIDE=127.0.0.1', { containerHost: '127.0.0.1', socketPath: '/s' }, true],
    ['a socket with another host override', { containerHost: 'host.docker.internal', socketPath: '/s' }, false],
    ['a plain engine on tcp://localhost', { containerHost: 'localhost', engineHost: 'localhost' }, true],
    ['a plain engine on tcp://127.0.0.1', { containerHost: '127.0.0.1', engineHost: '127.0.0.1' }, true],
    ['Testcontainers Cloud on tcp://127.0.0.1', { containerHost: '127.0.0.1', engineHost: '127.0.0.1', serverVersion: CLOUD }, false],
    ['Testcontainers Cloud behind a socket', { containerHost: 'localhost', socketPath: '/s', serverVersion: CLOUD }, false],
    ['an engine on ::1', { containerHost: '[::1]', engineHost: '[::1]' }, false],
    ['a remote TCP engine', { containerHost: 'build.example.com', engineHost: 'build.example.com' }, false],
    ['a remote TCP engine behind a localhost override', { containerHost: 'localhost', engineHost: '10.0.0.5' }, false],
    ['tests in a container with the socket of the host', { containerHost: '172.17.0.1', socketPath: '/s', inContainer: true }, false],
    ['tests in a container with the engine on localhost', { containerHost: 'localhost', engineHost: 'localhost', inContainer: true }, false],
  ])('decides whether the engine is local: %s', (_name, connection, local) => {
    expect(run({ connection: { serverVersion: '29.1.0', inContainer: false, ...connection } }).output).toEqual({ local });
  });

  it('fails when the connection to the engine is unknown, instead of opening the ports', () => {
    const { output } = run({ modem: {} });
    expect(output['error']).toContain('Cannot tell whether the container engine is local');
    expect(output['calls']).toEqual([]);
    expect(run({ connection: { containerHost: 'localhost', serverVersion: '29.1.0', inContainer: false } }).status).not.toBe(0);
  });

  const RYUK = 'testcontainers/ryuk:0.14.0';
  const FOREIGN = `containers.push({ id: 'old', image: '${RYUK}', helper: true, state: 'running', labels: { 'org.testcontainers.ryuk': 'true', 'org.testcontainers.session-id': 'old' }, hostConfig: { PortBindings: { '8080/tcp': [ADDRESS] } } });`;
  const script = (code: string, before = ''): { log: unknown[]; warnings: string[]; containers: string[] } => {
    writeFileSync(join(dir, 'script.ts'), SCRIPT(code, before));
    const child = spawnSync(process.execPath, ['script.ts'], { cwd: dir, encoding: 'utf8' });
    if (child.status !== 0) throw new Error(child.stderr);
    return JSON.parse(child.stdout) as { log: unknown[]; warnings: string[]; containers: string[] };
  };

  it.each([
    ['the imported testcontainers', 'ModuleContainer'],
    ['a second copy that a module brings', 'NestedContainer'],
  ])('publishes Ryuk on 127.0.0.1 too: %s', (_name, container) => {
    expect(script(`log.push(await start(localContainer(${container}, 'a:1')));`)).toEqual({
      log: ['started'],
      warnings: [],
      containers: [`${RYUK} 127.0.0.1 running`, 'a:1 127.0.0.1 running'],
    });
  });

  it.each([
    ['a remote engine', `Object.assign(engine, { host: 'build.example.com', modem: { host: 'build.example.com' } });`],
    ['Testcontainers Cloud', `engine.version = '${CLOUD}';`],
    ['tests in a container', `engine.containerFile = '/.dockerenv';`],
  ])('leaves Ryuk and the containers as they are: %s', (_name, before) => {
    const { log, containers } = script(`log.push(await start(localContainer(ModuleContainer, 'a:1')), await start(new GenericContainer('b:1').withExposedPorts(1)));`, before);
    expect(log).toEqual(['started', 'started']);
    expect(containers).toEqual([RYUK, 'a:1', 'b:1'].map((image) => `${image} every interface running`));
  });

  it('publishes the SSH server of exposeHostPorts on 127.0.0.1, also before the first container', () => {
    expect(script('await TestContainers.exposeHostPorts(8080);').containers).toEqual([
      `${RYUK} 127.0.0.1 running`,
      'testcontainers/sshd:1.4.0 127.0.0.1 running',
    ]);
  });

  it('covers a container created directly, and leaves one whose class has a hook of its own as it is', () => {
    const { log, containers } = script(`log.push(await start(new GenericContainer('a:1').withExposedPorts(1)), await start(new ModuleContainer('b:1')));`);
    expect(log).toEqual(['started', 'started']);
    expect(containers).toEqual([`${RYUK} 127.0.0.1 running`, 'a:1 127.0.0.1 running', 'b:1 every interface running']);
  });

  it('keeps the hooks of a class of the user, with localContainer and without', () => {
    const { log, containers } = script(`
      class Own extends GenericContainer {
        async beforeContainerCreated() { log.push('before'); this.withExposedPorts(7); }
        async containerCreated() { log.push('created'); }
      }
      log.push(await start(localContainer(Own, 'a:1')), await start(new Own('b:1')));`);
    expect(log).toEqual(['before', 'created', 'before', 'created', 'started', 'started']);
    expect(containers).toEqual([`${RYUK} 127.0.0.1 running`, 'a:1 127.0.0.1 running', 'b:1 every interface running']);
  });

  const PATCH = `GenericContainer.prototype.beforeContainerCreated = async function () { log.push('before ' + this.image); };
    GenericContainer.prototype.containerCreated = async function () { log.push('created ' + this.image); };`;
  it.each([
    ['before the import', '', PATCH],
    ['after the import', PATCH, ''],
  ])('keeps hooks that the user set on GenericContainer itself: %s', (_name, first, before) => {
    const { log, containers } = script(`${first}
      log.push(await start(localContainer(GenericContainer, 'a:1').withExposedPorts(1)));`, before);
    expect(log).toEqual(['before a:1', `before ${RYUK}`, `created ${RYUK}`, 'created a:1', 'started']);
    expect(containers).toEqual([`${RYUK} 127.0.0.1 running`, 'a:1 127.0.0.1 running']);
  });

  it('removes Ryuk before it starts when Testcontainers ignores the binding hook for it', () => {
    const { log, containers } = script(`log.push(await start(localContainer(ModuleContainer, 'a:1')));`, `engine.skipRyuk = ['beforeContainerCreated'];`);
    expect(log[0]).toContain(`(${RYUK}) would publish 8080/tcp beyond 127.0.0.1; check localContainer.ts`);
    expect(containers).toEqual([`${RYUK} every interface removed`]);
  });

  it('fails on every start when Testcontainers ignores both hooks for Ryuk', () => {
    const { log, containers, warnings } = script(`
      log.push(await start(localContainer(ModuleContainer, 'a:1')), await start(localContainer(ModuleContainer, 'b:1')));`,
      `engine.skipRyuk = ['beforeContainerCreated', 'containerCreated'];`);
    for (const message of log) expect(message).toContain(`(${RYUK}) would publish 8080/tcp beyond 127.0.0.1; check localContainer.ts`);
    expect(log).toHaveLength(2);
    expect(containers.slice(1)).toEqual(['a:1 127.0.0.1 stopped', 'b:1 127.0.0.1 stopped']);
    expect(warnings).toEqual([]);
  });

  it.each([
    ['the label of Ryuk', `engine.ryukLabel = 'new.ryuk';`],
    ['the label of the session', `engine.sessionLabel = 'new.session';`],
  ])('fails when it cannot find Ryuk to check it: Testcontainers renamed %s', (_name, before) => {
    const { log, containers } = script(`log.push(await start(localContainer(ModuleContainer, 'a:1')));`, before);
    expect(log[0]).toMatch(/Cannot find the Ryuk container .*check localContainer\.ts/);
    expect(containers[1]).toBe('a:1 127.0.0.1 stopped');
  });

  it('uses an open Ryuk that another run started, with one warning; a closed one without', () => {
    const code = `log.push(await start(localContainer(ModuleContainer, 'a:1')), await start(localContainer(ModuleContainer, 'b:1')));`;
    const open = script(code, FOREIGN.replace('ADDRESS', '{}'));
    expect(open.log).toEqual(['started', 'started']);
    expect(open.warnings).toHaveLength(1);
    expect(open.warnings[0]).toContain('was already running');
    const closed = script(code, FOREIGN.replace('ADDRESS', "{ HostIp: '127.0.0.1' }"));
    expect(closed.log).toEqual(['started', 'started']);
    expect(closed.warnings).toEqual([]);
  });

  it.each([
    ['TESTCONTAINERS_RYUK_DISABLED', `localContainer(ModuleContainer, 'a:1')`, `process.env.TESTCONTAINERS_RYUK_DISABLED = 'true';`],
    ['withAutoCleanup(false)', `localContainer(ModuleContainer, 'a:1').withAutoCleanup(false)`, ''],
  ])('works without Ryuk: %s', (_name, container, before) => {
    expect(script(`log.push(await start(${container}));`, before)).toEqual({ log: ['started'], warnings: [], containers: ['a:1 127.0.0.1 running'] });
  });
});
