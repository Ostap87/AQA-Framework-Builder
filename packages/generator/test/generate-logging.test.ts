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
  environments: ['dev', 'stage', 'prod'],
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

function treeOf(choices: Record<string, string[]> = {}, structure: 'single' | 'multi' = 'single'): FileTree {
  const base = defaultSelection(catalog, project);
  const selection: Selection = { ...base, structure, choices: { ...base.choices, ...choices } };
  return generate(resolve(catalog, selection), templates, META);
}

const MAIN = 'src/main/java/com/example/demo';
const TESTS = 'src/test/java/com/example/demo/tests';
const TEST_LOG = `${TESTS}/support/TestLog.java`;
const LOG_LEVELS = `${MAIN}/core/logging/LogLevels.java`;
const SMOKE = `${TESTS}/logging/LoggingSmokeTest.java`;
const HOOKS = `${TESTS}/hooks/Hooks.java`;

describe('log level per environment', () => {
  it.each([
    ['properties file', {}, 'properties', '='],
    ['Owner', { config: ['owner'] }, 'properties', '='],
    ['SmallRye', { config: ['smallrye-config'] }, 'properties', '='],
    ['dotenv', { config: ['dotenv'] }, 'properties', '='],
    ['Typesafe', { config: ['typesafe-config'] }, 'conf', ' = '],
  ])('%s: DEBUG in the default environment, INFO in the others', (_name, choices, ext, eq) => {
    const tree = treeOf(choices);
    const file = (env: string): string => text(tree, `src/main/resources/config/${env}.${ext}`);
    const value = (v: string): string => (ext === 'conf' ? `"${v}"` : v);
    expect(file('dev')).toContain(`log.level${eq}${value('DEBUG')}`);
    expect(file('stage')).toContain(`log.level${eq}${value('INFO')}`);
    expect(file('prod')).toContain(`log.level${eq}${value('INFO')}`);
  });

  it('Config.logLevel reads log.level with the default INFO', () => {
    expect(text(treeOf(), `${MAIN}/core/config/Config.java`)).toMatch(
      /public static String logLevel\(\) \{\s*return ConfigLoader\.get\("log\.level", "INFO"\);/,
    );
  });

  it('LogLevels (Logback) sets the level of the base package logger and reports the effective one', () => {
    const src = text(treeOf(), LOG_LEVELS);
    expect(src).toContain('LOGGER_NAME = "com.example.demo"');
    expect(src).toContain('Config.logLevel()');
    expect(src).toContain('public static void apply()');
    expect(src).toContain('public static String currentLevel()');
  });

  it('without a logging backend there is no log.level, no logLevel() and no LogLevels', () => {
    const tree = treeOf({ logging: [] });
    expect(text(tree, 'src/main/resources/config/dev.properties')).not.toContain('log.level');
    expect(text(tree, `${MAIN}/core/config/Config.java`)).not.toContain('logLevel');
    expect(tree.has(LOG_LEVELS)).toBe(false);
  });
});

describe('per-test log file', () => {
  it('logback-test.xml sifts on the MDC key testLogFile and keeps run.log', () => {
    const xml = text(treeOf(), 'src/test/resources/logback-test.xml');
    expect(xml).toContain('SiftingAppender');
    expect(xml).toContain('<key>testLogFile</key>');
    expect(xml).toContain('${testLogFile}');
    expect(xml).toContain('target/logs/run.log');
    // Logback 1.6 refuses path characters and values over 64 characters in the MDC discriminator, so a file path needs its own discriminator.
    expect(xml).toContain('class="com.example.demo.core.logging.TestLogFileDiscriminator"');
    const discriminator = text(treeOf(), `${MAIN}/core/logging/TestLogFileDiscriminator.java`);
    expect(discriminator).toContain('extends AbstractDiscriminator<ILoggingEvent>');
    expect(discriminator).toContain('getMDCPropertyMap()');
  });

  it('TestLog reserves target/logs/tests/<name>.log and finishes the Logback session', () => {
    const src = text(treeOf(), TEST_LOG);
    expect(src).toContain('ArtifactPaths.next("logs/tests", testName, "log")');
    expect(src).toContain('FINALIZE_SESSION_MARKER');
    expect(src).toContain('LogLevels.apply()');
    expect(src).toContain('public static Path currentFile()');
    expect(src).toContain('public static void start(String testName)');
    expect(src).toContain('public static void finish()');
  });

  it('TestLog attaches the log to Allure only with allure (JUnit 5 and 6/TestNG call styles)', () => {
    const junit6 = text(treeOf({ runner: ['junit6'] }), TEST_LOG);
    expect(junit6).toContain('Allure.attachment("Test log", "text/plain"');
    expect(junit6).toContain('AttachmentOptions.withFileExtension("log")');
    expect(text(treeOf({ runner: ['testng'] }), TEST_LOG)).toContain('Allure.attachment("Test log", "text/plain"');
    expect(text(treeOf({ runner: ['junit5'] }), TEST_LOG)).toContain('Allure.addAttachment("Test log", "text/plain"');
    expect(text(treeOf({ reports: [] }), TEST_LOG)).not.toMatch(/Allure|allure/);
  });

  it('the runner integrations call TestLog instead of the MDC', () => {
    const ext = text(treeOf(), `${TESTS}/support/TestNameMdcExtension.java`);
    expect(ext).toContain('TestLog.start(');
    expect(ext).toContain('TestLog.finish()');
    expect(ext).not.toMatch(/MDC./);
    const testng = text(treeOf({ runner: ['testng'] }), `${TESTS}/BaseTest.java`);
    expect(testng).toContain('TestLog.start(');
    expect(testng).toContain('TestLog.finish()');
    expect(testng).not.toMatch(/MDC./);
  });

  it('the Cucumber and Serenity hooks pass the scenario name unchanged to TestLog.start', () => {
    const cases: Record<string, string[]>[] = [{ approach: ['cucumber'] }, { approach: ['serenity'], web: ['selenium'], reports: [] }];
    for (const choices of cases) {
      const hooks = text(treeOf(choices), HOOKS);
      expect(hooks).toContain('TestLog.start(scenario.getName())');
      expect(hooks).toContain('TestLog.finish()');
      expect(hooks).not.toMatch(/MDC./);
    }
  });

  it('every tests module of a multi-module project gets TestLog and the smoke test', () => {
    const tree = treeOf({}, 'multi');
    const logs = [...tree.keys()].filter((p) => p.endsWith('/tests/support/TestLog.java'));
    const smokes = [...tree.keys()].filter((p) => p.endsWith('/tests/logging/LoggingSmokeTest.java'));
    expect(logs.length).toBeGreaterThan(0);
    expect(smokes.length).toBe(logs.length);
    expect([...tree.keys()].filter((p) => p.endsWith('/core/logging/LogLevels.java'))).toHaveLength(1);
  });

  it('README documents per-test logs, the level per environment and the Allure attachment', () => {
    const readme = text(treeOf(), 'README.md');
    expect(readme).toContain('target/logs/tests/');
    expect(readme).toContain('log.level');
    expect(readme).toContain('LOG_LEVEL');
    expect(readme).toMatch(/Test log/);
  });
});

describe('LoggingSmokeTest', () => {
  it('JUnit: three smoke tests; the property override is isolated and restored in finally', () => {
    const src = text(treeOf({ runner: ['junit6'] }), SMOKE);
    for (const name of ['levelComesFromTheEnvironmentConfig', 'systemPropertyOverridesTheFileLevel', 'eachTestWritesItsOwnLogFile']) {
      expect(src).toContain(`void ${name}()`);
    }
    expect(src).toContain('@Tag("smoke")');
    expect(src).toContain('@Isolated');
    expect(src).toMatch(/finally \{[\s\S]*LogLevels\.apply\(\)/);
    expect(src).toContain('UUID.randomUUID()');
    expect(src).toContain('TestLog.currentFile()');
  });

  it('TestNG: the same checks in a single-threaded class of the smoke group', () => {
    const src = text(treeOf({ runner: ['testng'] }), SMOKE);
    expect(src).toContain('void systemPropertyOverridesTheFileLevel()');
    expect(src).toContain('singleThreaded = true');
    expect(src).toContain('groups = "smoke"');
    expect(src).toMatch(/finally \{[\s\S]*LogLevels\.apply\(\)/);
  });

  it('is not generated without a logging backend', () => {
    const tree = treeOf({ logging: [] });
    for (const p of [TEST_LOG, LOG_LEVELS, SMOKE]) expect(tree.has(p), p).toBe(false);
    expect([...tree.keys()].some((p) => /TestLog\.java|LogLevels\.java|LoggingSmokeTest\.java/.test(p))).toBe(false);
  });
});

describe('Log4j 2 backend', () => {
  const LOG4J = { logging: ['log4j2'] };

  it('generates log4j2-test.xml and no logback-test.xml', () => {
    const tree = treeOf(LOG4J);
    expect(tree.has('src/test/resources/log4j2-test.xml')).toBe(true);
    expect(tree.has('src/test/resources/logback-test.xml')).toBe(false);
    expect(tree.has(`${MAIN}/core/logging/TestLogFileDiscriminator.java`)).toBe(false);
  });

  it('log4j2-test.xml has the console, run.log (not appended) and a routing appender on ctx:testLogFile', () => {
    const xml = text(treeOf(LOG4J), 'src/test/resources/log4j2-test.xml');
    expect(xml).toContain('%X{testName}');
    expect(xml).toContain('target/logs/run.log');
    expect(xml).toContain('append="false"');
    expect(xml).toContain('<Routing');
    // Without the default the lines logged outside a test had no file: the name stayed unresolved.
    expect(xml).toContain('fileName="${ctx:testLogFile:-target/logs/outside-tests.log}"');
    expect(xml).not.toContain('${ctx:testLogFile}');
    expect(xml).toContain('IdlePurgePolicy');
    expect(xml).toContain('com.example.demo');
  });

  it('LogLevels uses Configurator.setLevel on the base package', () => {
    const src = text(treeOf(LOG4J), LOG_LEVELS);
    expect(src).toContain('Configurator.setLevel(LOGGER_NAME, level)');
    expect(src).toContain('LOGGER_NAME = "com.example.demo"');
    expect(src).not.toContain('ch.qos.logback');
  });

  it.each([
    ['no Allure', { reports: [] }],
    ['Allure', { reports: ['allure'] }],
  ])('TestLog has no Logback code and no dead code (%s)', (_n, extra) => {
    const src = text(treeOf({ ...LOG4J, ...extra }), TEST_LOG);
    expect(src).not.toMatch(/ch\.qos|FINALIZE_SESSION_MARKER|ClassicConstants/);
    expect(src).not.toMatch(/if \(file != null\) \{\s*\}/);
    if (!('reports' in extra) || extra.reports.length === 0) {
      expect(src).not.toMatch(/Logger|LoggerFactory|LOG/);
    }
  });

  it('README and hook Javadoc name log4j2-test.xml, never logback-test.xml', () => {
    const tree = treeOf(LOG4J);
    const readme = text(tree, 'README.md');
    expect(readme).toContain('log4j2-test.xml');
    expect(readme).not.toContain('logback-test.xml');
    expect(readme).toContain('SLF4J with Log4j 2');
    const javaFiles = [...tree.keys()].filter((p) => p.endsWith('TestNameMdcExtension.java'));
    for (const p of javaFiles) expect(text(tree, p), p).not.toContain('logback-test.xml');
    const logback = text(treeOf(), 'README.md');
    expect(logback).toContain('logback-test.xml');
    expect(logback).toContain('SLF4J with Logback');
    expect(logback).not.toContain('log4j2-test.xml');
  });
});
