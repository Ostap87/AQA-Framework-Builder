import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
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
/** The test sources that create a container: `new <Something>Container(...)` or `new <Something>Container<>(...)`. */
const containerTests = (tree: FileTree): string[] =>
  [...tree].filter(([p, f]) => p.endsWith('.java') && /\bnew \w*Container(?:<>)?\(/.test(String(f.content))).map(([p]) => p);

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
