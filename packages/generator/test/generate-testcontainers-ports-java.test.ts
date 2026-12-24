import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, sep } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { defaultSelection, resolve } from '@fb/engine';
import type { Catalog, ProjectInfo, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import type { TemplateSource } from '../src/template-source.ts';

// Y1 part B: every Testcontainers container of a generated Java project publishes its ports on 127.0.0.1 only when the
// Docker engine is local. One class decides it (`tests.support.LoopbackPorts`), registered as a Testcontainers service, so
// it applies to every container that the module creates.

const TEMPLATES = join(import.meta.dirname, '../../../templates/java');
const META = { generatorVersion: '0.1.0' };
const SERVICE = 'META-INF/services/org.testcontainers.core.CreateContainerCmdModifier';
const HELPER = 'LoopbackPorts.java';

const project: ProjectInfo = {
  name: 'Demo Tests',
  artifactId: 'demo-tests',
  groupId: 'com.example',
  basePackage: 'com.example.demo',
  version: '0.1.0-SNAPSHOT',
  description: 'Automated tests for the demo product',
  environments: ['dev', 'stage'],
  includeExamples: true,
};

const templates: TemplateSource = {
  list(folder) {
    const dir = join(TEMPLATES, folder);
    if (!existsSync(dir)) return [];
    return (readdirSync(dir, { recursive: true }) as string[])
      .filter((name) => statSync(join(dir, name)).isFile())
      .map((name) => `${folder}/${name.split(sep).join('/')}`)
      .sort();
  },
  read: (path) => readFileSync(join(TEMPLATES, path), 'utf8'),
};

let catalog: Catalog;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(import.meta.dirname, '../../../catalog/java'));
});

type Choices = Record<string, string[]>;
type Structure = 'single' | 'multi';
type Variants = NonNullable<Parameters<typeof resolve>[2]>;

function treeOf(structure: Structure, choices: Choices, includeExamples = true, variants: Variants = {}): FileTree {
  const base = defaultSelection(catalog, { ...project, includeExamples });
  const selection: Selection = {
    ...base,
    structure,
    choices: { ...base.choices, web: [], api: [], reports: [], ci: [], infrastructure: [], ...choices },
  };
  return generate(resolve(catalog, selection, variants), templates, META);
}

const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (!file) throw new Error(`missing ${path}`);
  return String(file.content);
};
const paths = (tree: FileTree, end: string): string[] => [...tree.keys()].filter((p) => p.endsWith(end));
/** The module directory (with a trailing slash, empty for the project root) of a test source or test resource. */
const moduleOf = (path: string): string => path.slice(0, path.indexOf('src/test/'));
/** Code that starts a container: `new <Something>Container(...)`, also with `<>`, a class of its own or a `jdbc:tc:` URL. */
const STARTS_CONTAINER = /\bnew \w*Container\s*(?:<[^>]*>)?\s*\(|\bextends \w*Container\b|jdbc:tc:/;
/** The test sources that start a container. */
const containerTests = (tree: FileTree): string[] =>
  [...tree].filter(([p, f]) => p.endsWith('.java') && STARTS_CONTAINER.test(String(f.content))).map(([p]) => p);

const DB = ['jdbc', 'postgresql', 'mysql', 'mariadb', 'oracle', 'mssql', 'mongodb', 'jedis'];
const DB_TESTS = ['Postgresql', 'Mysql', 'Mariadb', 'Oracle', 'Mssql', 'Mongo', 'Redis'].map((n) => `${n}ContainerTest.java`);

/** Each option set that brings a container, and the test classes that start one. */
const CASES: [string, Choices, string[], Variants?][] = [
  ['databases, Testcontainers 2.x', { db: [...DB, 'testcontainers'] }, DB_TESTS],
  ['databases, Testcontainers 1.x', { db: [...DB, 'testcontainers'] }, DB_TESTS, { testcontainers: 'previous' }],
  ['Redis with Lettuce', { db: ['lettuce', 'testcontainers'] }, ['RedisContainerTest.java']],
  ['Keycloak', { infrastructure: ['keycloak'] }, ['KeycloakContainerTest.java']],
  ['Vault', { infrastructure: ['hashicorp-vault'] }, ['VaultContainerTest.java']],
  ['Selenium Grid', { web: ['selenium'], infrastructure: ['selenium-grid'] }, ['SeleniumGridContainerTest.java']],
  ['Playwright server', { web: ['playwright'], infrastructure: ['playwright-server'] }, ['PlaywrightServerContainerTest.java']],
  ['Kafka', { protocols: ['kafka-clients'] }, ['KafkaContainerTest.java']],
  ['RabbitMQ', { protocols: ['rabbitmq'] }, ['RabbitMqContainerTest.java']],
  ['Toxiproxy', { nonfunctional: ['toxiproxy'] }, ['ToxiproxyResilienceTest.java']],
  ['ZAP', { nonfunctional: ['zap'] }, ['ZapSecurityTest.java']],
  [
    'containers in several modules',
    {
      web: ['selenium'],
      api: ['rest-assured'],
      db: ['jdbc', 'postgresql', 'testcontainers'],
      protocols: ['kafka-clients', 'rabbitmq'],
      nonfunctional: ['toxiproxy', 'zap'],
      infrastructure: ['selenium-grid', 'keycloak', 'hashicorp-vault'],
    },
    [
      'PostgresqlContainerTest.java',
      'KafkaContainerTest.java',
      'RabbitMqContainerTest.java',
      'ToxiproxyResilienceTest.java',
      'ZapSecurityTest.java',
      'SeleniumGridContainerTest.java',
      'KeycloakContainerTest.java',
      'VaultContainerTest.java',
    ],
  ],
];

// The cases prove that LoopbackPorts comes with each of their tests; this proves that no container start is without a case.
describe('Java Testcontainers ports: every container start of the templates', () => {
  it('has a case in CASES', () => {
    const files = (readdirSync(TEMPLATES, { recursive: true }) as string[]).filter((name) => statSync(join(TEMPLATES, name)).isFile());
    const starts = files.filter((name) => STARTS_CONTAINER.test(readFileSync(join(TEMPLATES, name), 'utf8')));
    const names = starts.map((name) => name.split(sep).pop()!.replace(/\.hbs$/, '')).sort();
    expect(names).toEqual([...new Set(CASES.flatMap(([, , tests]) => tests))].sort());
  });
});

describe.each(['single', 'multi'] as const)('Java Testcontainers ports, %s', (structure) => {
  describe.each(['junit6', 'testng'])('%s', (runner) => {
    it.each(CASES)('%s: each module that starts a container registers LoopbackPorts', (_, choices, tests, variants) => {
      const tree = treeOf(structure, { runner: [runner], ...choices }, true, variants);
      const started = containerTests(tree);
      expect(started.map((p) => p.slice(p.lastIndexOf('/') + 1)).sort()).toEqual([...tests].sort());

      const modules = [...new Set(started.map(moduleOf))].sort();
      expect(paths(tree, HELPER).map(moduleOf).sort()).toEqual(modules);
      expect(paths(tree, SERVICE).map(moduleOf).sort()).toEqual(modules);
      for (const module of modules) {
        // The registration names the class at its real path.
        const provider = text(tree, `${module}src/test/resources/${SERVICE}`).trim();
        expect(text(tree, `${module}src/test/java/${provider.replaceAll('.', '/')}.java`)).toContain(
          'public final class LoopbackPorts implements CreateContainerCmdModifier',
        );
      }
      expect(text(tree, 'README.md')).toContain('`tests.support.LoopbackPorts`');
      // An own withCreateContainerCmdModifier runs after the class and can replace its bindings.
      expect(text(tree, 'README.md')).toContain('`Ports.Binding.bindIpAndPort("127.0.0.1", port)`');
      expect(text(tree, 'README.md')).toContain('tests that run in a container');
      // The decision is written once per module, not in the test classes.
      for (const path of started) {
        expect(text(tree, path), path).not.toMatch(/PortBinding|localEngine|dockerenv/);
      }
    });
  });
});

describe('Java Testcontainers ports: LoopbackPorts', () => {
  const helper = (): string => {
    const tree = treeOf('single', { infrastructure: ['hashicorp-vault'] });
    return text(tree, paths(tree, HELPER)[0]!);
  };

  it('rewrites every port binding of the container, not a known port', () => {
    const java = helper();
    expect(java).toContain('getPortBindings()');
    expect(java).toContain('.getBindings()');
    expect(java).not.toMatch(/ExposedPort\.(?:tcp|udp)\(/);
  });

  it('leaves the ports alone for a remote engine, Testcontainers Cloud and tests in a container', () => {
    const java = helper();
    expect(java).toContain('dockerHostIpAddress()');
    expect(java).toContain('testcontainerscloud');
    expect(java).toContain('/.dockerenv');
    expect(java).toContain('/run/.containerenv');
    // SpotBugs (DMI_HARDCODED_ABSOLUTE_FILENAME) fails `verify` on a literal absolute path in the call.
    expect(java).not.toMatch(/Path\.of\("/);
  });

  it.each([
    ['Selenium Grid', { web: ['selenium'], infrastructure: ['selenium-grid'] }, 'SeleniumGridContainerTest.java', 'LoopbackPorts.host(grid)'],
    ['Playwright server', { web: ['playwright'], infrastructure: ['playwright-server'] }, 'PlaywrightServerContainerTest.java', 'LoopbackPorts.host(server)'],
  ] as [string, Choices, string, string][])('%s: the address of the browser server follows the binding', (_, choices, file, call) => {
    const tree = treeOf('single', choices);
    const java = text(tree, paths(tree, file)[0]!);
    expect(java).toContain(call);
    expect(java).toContain('import com.example.demo.tests.support.LoopbackPorts;');
  });
});

// The rendered class runs against stand-ins with the signatures of docker-java and Testcontainers that it uses. One JVM
// compiles them and runs every case of RUNS.
const STUBS: Record<string, string> = {
  'com/github/dockerjava/api/model/ExposedPort.java': `package com.github.dockerjava.api.model;
public record ExposedPort(String name) { @Override public String toString() { return name; } }`,
  // As in docker-java: a second binding of a port is added to the first, and a port can have null instead of bindings.
  'com/github/dockerjava/api/model/Ports.java': `package com.github.dockerjava.api.model;
import java.util.*;
public class Ports {
  private final Map<ExposedPort, Binding[]> ports = new LinkedHashMap<>();
  public void bind(ExposedPort port, Binding binding) {
    Binding[] old = ports.get(port);
    if (old == null) { ports.put(port, binding == null ? null : new Binding[] {binding}); return; }
    Binding[] all = Arrays.copyOf(old, old.length + 1);
    all[old.length] = binding;
    ports.put(port, all);
  }
  public Map<ExposedPort, Binding[]> getBindings() { return ports; }
  public static class Binding {
    private final String hostIp;
    private final String hostPortSpec;
    public Binding(String hostIp, String hostPortSpec) { this.hostIp = hostIp; this.hostPortSpec = hostPortSpec; }
    public static Binding empty() { return new Binding(null, null); }
    public String getHostIp() { return hostIp; }
    public String getHostPortSpec() { return hostPortSpec; }
    @Override public String toString() { return hostIp + ":" + hostPortSpec; }
  }
}`,
  'com/github/dockerjava/api/model/HostConfig.java': `package com.github.dockerjava.api.model;
public class HostConfig {
  private Ports ports;
  public Ports getPortBindings() { return ports; }
  public HostConfig withPortBindings(Ports value) { ports = value; return this; }
}`,
  'com/github/dockerjava/api/model/Info.java': `package com.github.dockerjava.api.model;
public record Info(String version) { public String getServerVersion() { return version; } }`,
  'com/github/dockerjava/api/command/CreateContainerCmd.java': `package com.github.dockerjava.api.command;
public interface CreateContainerCmd { com.github.dockerjava.api.model.HostConfig getHostConfig(); }`,
  'org/testcontainers/core/CreateContainerCmdModifier.java': `package org.testcontainers.core;
import com.github.dockerjava.api.command.CreateContainerCmd;
public interface CreateContainerCmdModifier { CreateContainerCmd modify(CreateContainerCmd command); }`,
  'org/testcontainers/containers/ContainerState.java': `package org.testcontainers.containers;
public interface ContainerState {
  String getHost();
  com.github.dockerjava.api.command.InspectContainerResponse getContainerInfo();
}`,
  'com/github/dockerjava/api/model/NetworkSettings.java': `package com.github.dockerjava.api.model;
public record NetworkSettings(Ports ports) { public Ports getPorts() { return ports; } }`,
  'com/github/dockerjava/api/command/InspectContainerResponse.java': `package com.github.dockerjava.api.command;
import com.github.dockerjava.api.model.*;
public record InspectContainerResponse(Ports ports) {
  public NetworkSettings getNetworkSettings() { return new NetworkSettings(ports); }
}`,
  'org/testcontainers/DockerClientFactory.java': `package org.testcontainers;
public class DockerClientFactory {
  public static String host;
  public static String version;
  public static DockerClientFactory instance() { return new DockerClientFactory(); }
  public String dockerHostIpAddress() { return host; }
  public com.github.dockerjava.api.model.Info getInfo() { return new com.github.dockerjava.api.model.Info(version); }
}`,
};
const CASES_JAVA = (calls: string): string => `import com.example.demo.tests.support.LoopbackPorts;
import com.github.dockerjava.api.command.*;
import com.github.dockerjava.api.model.*;
import java.nio.file.*;
import java.util.*;
import org.testcontainers.DockerClientFactory;
import org.testcontainers.containers.ContainerState;
public class Cases {
  static void engine(String host, String version) { DockerClientFactory.host = host; DockerClientFactory.version = version; }
  static Ports ports(String... specs) {
    Ports ports = new Ports();
    for (String spec : specs) {
      String[] s = spec.split("=");
      String[] b = s[1].split(":", -1);
      ports.bind(new ExposedPort(s[0]), s[1].equals("null") ? null
          : new Ports.Binding(b[0].equals("null") ? null : b[0], b[1].equals("null") ? null : b[1]));
    }
    return ports;
  }
  static String modify(HostConfig config) {
    CreateContainerCmd command = () -> config;
    if (new LoopbackPorts().modify(command) != command) return "another command";
    if (config == null || config.getPortBindings() == null) return "null";
    StringJoiner result = new StringJoiner(" ");
    config.getPortBindings().getBindings().forEach((port, bindings) ->
        result.add(port.name() + "=" + (bindings == null ? "null" : String.join(",", Arrays.stream(bindings).map(String::valueOf).toList()))));
    return result.toString();
  }
  static String modify(String... specs) { return modify(new HostConfig().withPortBindings(ports(specs))); }
  static String host(String containerHost, String... published) {
    return LoopbackPorts.host(new ContainerState() {
      @Override public String getHost() { return containerHost; }
      @Override public InspectContainerResponse getContainerInfo() { return new InspectContainerResponse(ports(published)); }
    });
  }
  interface Case { String run() throws Exception; }
  static void run(int number, Case body) {
    String result;
    try { result = body.run(); } catch (Throwable e) { result = e.toString(); }
    System.out.println(number + "\\t" + result);
  }
  static String inContainer(String marker, Case body) throws Exception {
    Path file = Files.createFile(Path.of(marker));
    try { return body.run(); } finally { Files.delete(file); }
  }
  public static void main(String[] args) {
${calls}
  }
}`;
const MAIN = `import java.net.*;
import java.nio.file.*;
import java.util.*;
import java.util.stream.Stream;
import javax.tools.ToolProvider;
public class Main {
  public static void main(String[] args) throws Exception {
    List<String> options = new ArrayList<>(List.of("-proc:none", "-encoding", "UTF-8", "-d", "out"));
    try (Stream<Path> files = Files.walk(Path.of("src"))) { files.filter(Files::isRegularFile).map(Path::toString).forEach(options::add); }
    if (ToolProvider.getSystemJavaCompiler().run(null, null, null, options.toArray(String[]::new)) != 0) System.exit(1);
    try (URLClassLoader loader = new URLClassLoader(new URL[] {Path.of("out").toUri().toURL()})) {
      loader.loadClass("Cases").getMethod("main", String[].class).invoke(null, (Object) args);
    }
  }
}`;

/** The home of a JDK 17 or later (JAVA_HOME, the variables of the GitHub runners, PATH), found without starting a JVM. */
function findJdk(): string | undefined {
  const exe = process.platform === 'win32' ? '.exe' : '';
  const homes = ['JAVA_HOME', 'JAVA_HOME_17_X64', 'JAVA_HOME_21_X64', 'JAVA_HOME_25_X64'].flatMap((name) => process.env[name] ?? []);
  for (const dir of (process.env['PATH'] ?? '').split(delimiter)) {
    const javac = join(dir, `javac${exe}`);
    if (dir !== '' && existsSync(javac)) homes.push(dirname(dirname(realpathSync(javac))));
  }
  return homes.find((home) => {
    const release = join(home, 'release');
    if (!existsSync(join(home, 'bin', `javac${exe}`)) || !existsSync(release)) return false;
    return Number(/^JAVA_VERSION="(\d+)/m.exec(readFileSync(release, 'utf8'))?.[1]) >= 17;
  });
}
const JDK = findJdk();

const LOCAL = 'engine("localhost", "29.1.0");';
const REMOTE = 'engine("docker.example.com", "29.1.0");';
// The version in the log of the Testcontainers Cloud documentation (https://testcontainers.com/cloud/docs/).
const CLOUD = 'engine("127.0.0.1", "70+testcontainerscloud");';
const OPEN = 'modify("5432/tcp=null:null")';
/** Name, Java statements that return the result, expected result: `port=host address:host port` of every binding. */
const RUNS: [string, string, string][] = [
  ['a local engine on localhost', `${LOCAL} return ${OPEN};`, '5432/tcp=127.0.0.1:null'],
  ['a local engine on 127.0.0.1', `engine("127.0.0.1", "29.1.0"); return ${OPEN};`, '5432/tcp=127.0.0.1:null'],
  ['a local engine on LOCALHOST', `engine("LOCALHOST", "29.1.0"); return ${OPEN};`, '5432/tcp=127.0.0.1:null'],
  ['a local engine that does not tell its version', `engine("localhost", null); return ${OPEN};`, '5432/tcp=127.0.0.1:null'],
  [
    'several ports, UDP, a fixed host port and two bindings of one port',
    `${LOCAL} return modify("5671/tcp=null:null", "5672/tcp=null:15672", "53/udp=null:null", "80/tcp=null:8080", "80/tcp=null:8081");`,
    '5671/tcp=127.0.0.1:null 5672/tcp=127.0.0.1:15672 53/udp=127.0.0.1:null 80/tcp=127.0.0.1:8080,127.0.0.1:8081',
  ],
  ['an empty host address', `${LOCAL} return modify("5432/tcp=:5432");`, '5432/tcp=127.0.0.1:5432'],
  [
    'a binding that names a host address keeps it',
    `${LOCAL} return modify("80/tcp=0.0.0.0:8080", "81/tcp=192.0.2.7:null", "82/tcp=null:null");`,
    '80/tcp=0.0.0.0:8080 81/tcp=192.0.2.7:null 82/tcp=127.0.0.1:null',
  ],
  ['a port with null instead of bindings', `${LOCAL} return modify("80/tcp=null", "81/tcp=null:null");`, '80/tcp=127.0.0.1:null 81/tcp=127.0.0.1:null'],
  ['no port bindings', `${LOCAL} return modify(new HostConfig());`, 'null'],
  ['no host configuration', `${LOCAL} return modify((HostConfig) null);`, 'null'],
  ['a remote engine', `${REMOTE} return ${OPEN};`, '5432/tcp=null:null'],
  ['Testcontainers Cloud', `${CLOUD} return ${OPEN};`, '5432/tcp=null:null'],
  ['tests in a Docker container', `${LOCAL} return inContainer(DOCKER, () -> ${OPEN});`, '5432/tcp=null:null'],
  ['tests in a Podman container', `${LOCAL} return inContainer(PODMAN, () -> ${OPEN});`, '5432/tcp=null:null'],
  ['host() with a local engine', `${LOCAL} return host("localhost", "4444/tcp=127.0.0.1:4444", "5900/tcp=null");`, '127.0.0.1'],
  [
    'host() with a local engine fails when a port is on another address, and names both causes and the way out',
    `${LOCAL} return host("localhost", "80/tcp=127.0.0.1:80", "4444/tcp=0.0.0.0:4444");`,
    'java.lang.IllegalStateException: Port 4444/tcp is published on 0.0.0.0, not on 127.0.0.1: either Testcontainers did not apply ' +
      'LoopbackPorts, or the test sets this address itself; in that case use container.getHost() instead of LoopbackPorts.host()',
  ],
  ['host() with a remote engine', `${REMOTE} return host("docker.example.com", "4444/tcp=0.0.0.0:4444");`, 'docker.example.com'],
  ['host() with Testcontainers Cloud', `${CLOUD} return host("localhost", "4444/tcp=0.0.0.0:4444");`, 'localhost'],
];

// Without a JDK 17 or later on a developer's machine the cases are skipped; the GitHub runners have one.
describe.skipIf(JDK === undefined && !process.env['CI'])('Java Testcontainers ports: LoopbackPorts at work', () => {
  let dir: string;
  let results: Map<number, string>;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'fb-loopback-ports-'));
    const write = (path: string, content: string): void => {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), content);
    };
    const tree = treeOf('single', { infrastructure: ['hashicorp-vault'] });
    let helper = text(tree, paths(tree, HELPER)[0]!);
    // The files that mark a container are replaced by files of this directory, so that the cases can create them.
    const markers = { '/.dockerenv': join(dir, 'dockerenv'), '/run/.containerenv': join(dir, 'containerenv') };
    for (const [marker, file] of Object.entries(markers)) {
      expect(helper.split(`"${marker}"`)).toHaveLength(2);
      helper = helper.replace(`"${marker}"`, () => JSON.stringify(file));
    }
    const calls = RUNS.map(([, body], i) => `    run(${i}, () -> { ${body} });`)
      .join('\n')
      .replaceAll('DOCKER,', () => `${JSON.stringify(markers['/.dockerenv'])},`)
      .replaceAll('PODMAN,', () => `${JSON.stringify(markers['/run/.containerenv'])},`);
    for (const [path, content] of Object.entries(STUBS)) write(`src/${path}`, content);
    write('src/com/example/demo/tests/support/LoopbackPorts.java', helper);
    write('src/Cases.java', CASES_JAVA(calls));
    write('Main.java', MAIN);
    const child = spawnSync(JDK === undefined ? 'java' : join(JDK, 'bin', 'java'), ['-XX:TieredStopAtLevel=1', 'Main.java'], { cwd: dir, encoding: 'utf8' });
    if (child.status !== 0) throw new Error(child.stderr || String(child.error));
    results = new Map(child.stdout.trim().split(/\r?\n/).map((line) => [Number(line.split('\t')[0]), line.slice(line.indexOf('\t') + 1)]));
  }, 60_000);
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it.each(RUNS.map(([name, , expected], i) => [name, expected, i] as const))('%s', (_, expected, i) => {
    expect(results.get(i)).toBe(expected);
  });
});

describe('Java Testcontainers ports: projects without containers', () => {
  it.each([
    ['no container option', { api: ['rest-assured'], db: ['jdbc', 'postgresql'] }, true],
    ['no examples', { infrastructure: ['keycloak'], protocols: ['kafka-clients'] }, false],
    ['Cucumber', { approach: ['cucumber'], protocols: ['kafka-clients'] }, true],
    ['a browser farm without the grid', { web: ['selenium'], infrastructure: ['browserstack-web'] }, true],
  ] as [string, Choices, boolean][])('%s: neither the class nor the registration', (_, choices, examples) => {
    for (const structure of ['single', 'multi'] as const) {
      const tree = treeOf(structure, choices, examples);
      expect(containerTests(tree)).toEqual([]);
      expect(paths(tree, HELPER)).toEqual([]);
      expect(paths(tree, SERVICE)).toEqual([]);
      expect(text(tree, 'README.md')).not.toContain('LoopbackPorts');
    }
  });
});
