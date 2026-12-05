import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultSelection, resolve } from '@fb/engine';
import type { Catalog, ProjectInfo, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import type { TemplateSource } from '../src/template-source.ts';

const TEMPLATES = join(import.meta.dirname, '../../../templates/java');
const META = { generatorVersion: '0.1.0' };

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

function fsSource(root: string): TemplateSource {
  return {
    list(folder) {
      const dir = join(root, folder);
      if (!existsSync(dir)) return [];
      return (readdirSync(dir, { recursive: true }) as string[])
        .filter((name) => statSync(join(dir, name)).isFile())
        .map((name) => `${folder}/${name.split(sep).join('/')}`)
        .sort();
    },
    read(path) {
      return readFileSync(join(root, path), 'utf8');
    },
  };
}

let catalog: Catalog;
let templates: TemplateSource;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(import.meta.dirname, '../../../catalog/java'));
  templates = fsSource(TEMPLATES);
});

const text = (tree: FileTree, path: string): string => {
  const entry = tree.get(path);
  if (!entry) throw new Error(`missing ${path}; have:\n${[...tree.keys()].join('\n')}`);
  if (typeof entry.content !== 'string') throw new Error(`${path} is binary`);
  return entry.content;
};

function treeOf(structure: 'single' | 'multi', choices: Record<string, string[]> = {}): FileTree {
  const base = defaultSelection(catalog, project);
  const selection: Selection = { ...base, structure, choices: { ...base.choices, ...choices } };
  return generate(resolve(catalog, selection), templates, META);
}

const LOADER = 'src/main/java/com/example/demo/core/config/ConfigLoader.java';
const RESOURCES = 'src/main/resources/config';
const TEST_DIR = 'src/test/java/com/example/demo/tests';
const LAYERS = [['dotenv'], ['typesafe-config'], ['smallrye-config'], ['owner']];

describe('configuration options: ConfigLoader branches', () => {
  it('dotenv is selected by default; Dotenv appears in ConfigLoader only with it', () => {
    const base = defaultSelection(catalog, project);
    expect(base.choices['config']).toEqual(['dotenv']);
    const withDotenv = text(treeOf('single'), LOADER);
    expect(withDotenv).toContain('Dotenv');
    expect(withDotenv).toContain('ignoreIfMissing()');
    const without = text(treeOf('single', { config: [] }), LOADER);
    expect(without).not.toContain('Dotenv');
    expect(without).not.toContain('dotenv');
    expect(without).toContain('config/" + env + ".properties');
  });

  it('the precedence is -D, environment variable, .env, file', () => {
    for (const config of LAYERS) {
      const src = text(treeOf('single', { config }), LOADER);
      const order = ['System.getProperty(key)', 'System.getenv(envVarName(key))'].map((s) => src.indexOf(s));
      expect(order.every((i) => i >= 0), config.join()).toBe(true);
      expect(order[0]).toBeLessThan(order[1]!);
    }
    const src = text(treeOf('single'), LOADER);
    expect(src.indexOf('System.getenv(envVarName(key))')).toBeLessThan(src.indexOf('dotenvValues().get('));
    expect(src.indexOf('dotenvValues().get(')).toBeLessThan(src.indexOf('fileValue(key)'));
  });

  it('typesafe-config: the file layer is ConfigFactory over config/<env>.conf', () => {
    const src = text(treeOf('single', { config: ['typesafe-config'] }), LOADER);
    expect(src).toContain('ConfigFactory.parseResources');
    expect(src).toContain('hasPath');
    expect(src).not.toContain('SmallRye');
    expect(src).not.toContain('org.aeonbits');
    expect(src).not.toContain('java.util.Properties');
  });

  it('smallrye-config: SmallRyeConfigBuilder over a PropertiesConfigSource, no default sources', () => {
    const src = text(treeOf('single', { config: ['smallrye-config'] }), LOADER);
    expect(src).toContain('new SmallRyeConfigBuilder()');
    expect(src).toContain('new PropertiesConfigSource(');
    expect(src).not.toContain('addDefaultSources');
    expect(src).not.toContain('com.typesafe');
  });

  it('owner: env is set on a private factory (works without -Denv, no imports map)', () => {
    const tree = treeOf('single', { config: ['owner'] });
    const src = text(tree, LOADER);
    expect(src).toContain('ConfigFactory.newInstance()');
    expect(src).toContain('factory.setProperty("env", env)');
    expect(src).toContain('factory.create(ProjectConfig.class)');
    expect(src).not.toContain('ConfigFactory.create(ProjectConfig.class');
    expect(src).toContain('.getProperty(key)');
    const projectConfig = text(tree, 'src/main/java/com/example/demo/core/config/ProjectConfig.java');
    expect(projectConfig).toContain('interface ProjectConfig extends Accessible');
    expect(projectConfig).toContain('"classpath:config/${env}.properties"');
    // The generated facade class is also called Config, so Owner's annotation is fully qualified.
    expect(projectConfig).toContain('@org.aeonbits.owner.Config.Sources');
  });

  it('Config and its accessors are the same in every variant', () => {
    const facade = 'src/main/java/com/example/demo/core/config/Config.java';
    const plain = text(treeOf('single', { config: [] }), facade);
    for (const config of LAYERS) {
      expect(text(treeOf('single', { config }), facade), config.join()).toBe(plain);
    }
  });
});

describe('dotenv: bounded, file-only lookup', () => {
  it('reads only the entries declared in the file and wraps a malformed file in IllegalStateException', () => {
    const src = text(treeOf('single'), LOADER);
    expect(src).toContain('Dotenv.Filter.DECLARED_IN_ENV_FILE');
    expect(src).toContain('catch (DotenvException e)');
    expect(src).toContain('throw new IllegalStateException("Cannot read " + directory.resolve(".env")');
    expect(src).not.toContain('static final Dotenv');
    expect(src).not.toContain('dotenv().get(');
  });

  it('the walk stops at mvnw, .mvn or the root pom.xml and never goes above a directory without pom.xml', () => {
    const src = text(treeOf('single'), LOADER);
    expect(src).toContain('public static Path dotenvDirectory(Path start)');
    expect(src).toContain('dir.resolve("mvnw")');
    expect(src).toContain('dir.resolve(".mvn")');
    expect(src).toContain('dir.resolve("pom.xml")');
    expect(src).toContain('listsAsModule(');
  });

  it('DotenvDirectoryTest is generated only with dotenv, for both runners and in every tests module', () => {
    const junit = text(treeOf('single'), `${TEST_DIR}/config/DotenvDirectoryTest.java`);
    expect(junit).toContain('@Tag("smoke")');
    expect(junit).toContain('@Test');
    expect(junit).toContain('outerEnvIsNeverChosen');
    const testng = text(treeOf('single', { runner: ['testng'] }), `${TEST_DIR}/config/DotenvDirectoryTest.java`);
    expect(testng).toContain('groups = "smoke"');
    expect(testng).not.toContain('org.junit');
    expect(treeOf('single', { config: [] }).has(`${TEST_DIR}/config/DotenvDirectoryTest.java`)).toBe(false);
    expect(treeOf('single', { config: ['owner'] }).has(`${TEST_DIR}/config/DotenvDirectoryTest.java`)).toBe(false);
    const multi = [...treeOf('multi').keys()].filter((p) => p.endsWith('/tests/config/DotenvDirectoryTest.java'));
    expect(multi.length).toBeGreaterThan(0);
  });

  it('the old regression ConfigPrecedenceTest is gone; the new class keeps the missing-key check as a regression test', () => {
    const tree = treeOf('single');
    expect(tree.has(`${TEST_DIR}/ConfigPrecedenceTest.java`)).toBe(false);
    expect(text(tree, `${TEST_DIR}/config/ConfigPrecedenceTest.java`)).toContain('NO_SUCH_KEY');
    expect(text(tree, `${TEST_DIR}/config/ConfigPrecedenceTest.java`)).toContain('@Tag("regression")');
    expect(text(treeOf('single', { runner: ['testng'] }), `${TEST_DIR}/config/ConfigPrecedenceTest.java`)).toContain('NO_SUCH_KEY');
  });

  it('FrameworkSmokeTest has no properties imports with Typesafe Config', () => {
    const smoke = text(treeOf('single', { config: ['typesafe-config'] }), `${TEST_DIR}/FrameworkSmokeTest.java`);
    for (const unused of ['java.util.Properties', 'java.io.InputStream;', 'StandardCharsets', 'assertNotNull']) {
      expect(smoke, unused).not.toContain(unused);
    }
  });
});

describe('configuration options: files', () => {
  it('typesafe-config emits dev.conf and stage.conf and no properties files', () => {
    const tree = treeOf('single', { config: ['typesafe-config'] });
    expect(tree.has(`${RESOURCES}/dev.conf`)).toBe(true);
    expect(tree.has(`${RESOURCES}/stage.conf`)).toBe(true);
    expect(tree.has(`${RESOURCES}/dev.properties`)).toBe(false);
    expect(tree.has(`${RESOURCES}/stage.properties`)).toBe(false);
    const conf = text(tree, `${RESOURCES}/dev.conf`);
    expect(conf).toContain('base.url = "https://dev.example.com"');
    expect(conf).toContain('timeout.seconds = 10');
    expect(conf).toContain('browser.headless = true');
  });

  it('every other variant keeps the properties files and emits no .conf', () => {
    for (const config of [[], ['dotenv'], ['smallrye-config'], ['owner']]) {
      const tree = treeOf('single', { config });
      expect(tree.has(`${RESOURCES}/dev.properties`), config.join()).toBe(true);
      expect(tree.has(`${RESOURCES}/dev.conf`), config.join()).toBe(false);
    }
  });

  it('typesafe-config .conf carries the conditional keys too, quoted', () => {
    const tree = treeOf('single', {
      config: ['typesafe-config'],
      db: ['jdbc', 'h2'],
      web: ['playwright', 'selenium'],
    });
    const dev = text(tree, `${RESOURCES}/dev.conf`);
    expect(dev).toContain('db.url = "jdbc:h2:mem:demo;DB_CLOSE_DELAY=-1"');
    expect(dev).toContain('db.user = "sa"');
    expect(dev).toContain('db.password = ""');
    expect(dev).toContain('ui.engine = "playwright"');
    expect(dev).toContain('demo.sut.enabled = true');
    const stage = text(tree, `${RESOURCES}/stage.conf`);
    expect(stage).toContain('db.url = ""');
    const mongoRedis = treeOf('single', { config: ['typesafe-config'], db: ['mongodb', 'jedis'] });
    expect(text(mongoRedis, `${RESOURCES}/dev.conf`)).toContain('mongo.uri = ""');
    expect(text(mongoRedis, `${RESOURCES}/dev.conf`)).toContain('redis.uri = ""');
  });

  it('every key of the properties file has a counterpart in the .conf file', () => {
    const choices = { db: ['jdbc', 'h2', 'mongodb', 'jedis'], web: ['playwright', 'selenium'] };
    for (const env of ['dev', 'stage']) {
      const props = text(treeOf('single', { ...choices }), `${RESOURCES}/${env}.properties`);
      const conf = text(treeOf('single', { ...choices, config: ['typesafe-config'] }), `${RESOURCES}/${env}.conf`);
      const keys = (src: string, sep: string) =>
        src
          .split('\n')
          .filter((l) => !l.startsWith('#') && l.trim() !== '')
          .map((l) => l.split(sep)[0]!.trim())
          .sort();
      expect(keys(conf, ' = '), env).toEqual(keys(props, '='));
    }
  });

  it('the multi-module layout puts the resources in framework-core', () => {
    const tree = treeOf('multi', { config: ['typesafe-config'] });
    expect(tree.has('framework/framework-core/src/main/resources/config/dev.conf')).toBe(true);
    expect(tree.has('framework/framework-core/src/main/resources/config/dev.properties')).toBe(false);
  });

  it('.env.example says .env is read with dotenv and is not read without it', () => {
    const withDotenv = text(treeOf('single'), '.env.example');
    expect(withDotenv).toMatch(/\.env is read/);
    expect(withDotenv).not.toMatch(/not read/);
    expect(withDotenv).toContain('BASE_URL=');
    const without = text(treeOf('single', { config: [] }), '.env.example');
    expect(without).toMatch(/not read/);
    expect(without).not.toMatch(/\.env is read/);
  });
});

describe('configuration options: POM', () => {
  it('smallrye-config pins jboss-logging 3.6.3.Final (managedOnly)', () => {
    const pom = text(treeOf('single', { config: ['smallrye-config'] }), 'pom.xml');
    expect(pom).toContain('<artifactId>smallrye-config</artifactId>');
    expect(pom).toContain('<artifactId>jboss-logging</artifactId>');
    expect(pom).toContain('>3.6.3.Final<');
    const direct = pom.slice(pom.indexOf('</dependencyManagement>'));
    expect(direct).not.toContain('jboss-logging');
  });

  it('typesafe, owner and dotenv add their library', () => {
    expect(text(treeOf('single', { config: ['typesafe-config'] }), 'pom.xml')).toContain('<groupId>com.typesafe</groupId>');
    expect(text(treeOf('single', { config: ['owner'] }), 'pom.xml')).toContain('<artifactId>owner</artifactId>');
    expect(text(treeOf('single'), 'pom.xml')).toContain('<artifactId>dotenv-java</artifactId>');
    expect(text(treeOf('single', { config: [] }), 'pom.xml')).not.toContain('dotenv-java');
  });
});

describe('ConfigPrecedenceTest (smoke)', () => {
  it('JUnit: tagged smoke, in tests.config, checks a file-only key and the -D override', () => {
    const src = text(treeOf('single'), `${TEST_DIR}/config/ConfigPrecedenceTest.java`);
    expect(src).toContain('package com.example.demo.tests.config;');
    expect(src).toContain('@Tag("smoke")');
    expect(src).not.toMatch(/^@Tag/m);
    expect(src).toContain('ConfigLoader.find(');
    expect(src).toContain('System.setProperty(');
    expect(src).toContain('System.clearProperty(');
    expect(src).toContain('finally');
  });

  it('TestNG: group smoke', () => {
    const src = text(treeOf('single', { runner: ['testng'] }), `${TEST_DIR}/config/ConfigPrecedenceTest.java`);
    expect(src).toContain('groups = "smoke"');
    expect(src).toContain('org.testng');
    expect(src).not.toContain('org.junit');
    expect(src).toContain('System.clearProperty(');
  });

  it('is generated for every config option and in multi-module projects', () => {
    for (const config of [[], ['typesafe-config'], ['smallrye-config'], ['owner']]) {
      expect(treeOf('single', { config }).has(`${TEST_DIR}/config/ConfigPrecedenceTest.java`), config.join()).toBe(true);
    }
    const multi = [...treeOf('multi').keys()].filter((p) => p.endsWith('/tests/config/ConfigPrecedenceTest.java'));
    expect(multi.length).toBeGreaterThan(0);
    expect(multi.every((p) => p.includes('-tests/'))).toBe(true);
  });
});

describe('README', () => {
  it('states the precedence', () => {
    const readme = text(treeOf('single'), 'README.md');
    expect(readme).toContain('## Configuration precedence');
    expect(readme).toMatch(/-D.*environment variable.*\.env.*config\/<env>/s);
  });

  it('names the file layer of the selected library', () => {
    expect(text(treeOf('single', { config: ['typesafe-config'] }), 'README.md')).toContain('config/<env>.conf');
    expect(text(treeOf('single', { config: ['owner'] }), 'README.md')).toContain('ProjectConfig');
    expect(text(treeOf('single', { config: ['smallrye-config'] }), 'README.md')).toContain('SmallRye');
  });
});

describe('UserLifecycleTest (Task 4 review fold-in)', () => {
  it('uses a per-instance registry, not forCurrentThread() in a field initializer', () => {
    const src = text(treeOf('single', { api: ['rest-assured'] }), `${TEST_DIR}/api/UserLifecycleTest.java`);
    expect(src).toContain('private final TeardownRegistry teardown = new TeardownRegistry();');
    expect(src).not.toContain('TeardownRegistry.forCurrentThread()');
  });
});
