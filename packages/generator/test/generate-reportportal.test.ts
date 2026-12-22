import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultSelection, evaluate, resolve } from '@fb/engine';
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

function selectionOf(choices: Record<string, string[]>, structure: 'single' | 'multi' = 'single'): Selection {
  const base = defaultSelection(catalog, project);
  return { ...base, structure, choices: { ...base.choices, ...choices } };
}

const RP = { reports: ['allure', 'reportportal'] };
const treeOf = (choices: Record<string, string[]> = {}, structure: 'single' | 'multi' = 'single'): FileTree =>
  generate(resolve(catalog, selectionOf(choices, structure)), templates, META);
const resolved = (choices: Record<string, string[]>) => resolve(catalog, selectionOf(choices));
const stateOf = (choices: Record<string, string[]>, id: string) => evaluate(catalog, selectionOf(choices))[id];

const PROPS = 'src/test/resources/reportportal.properties';
const TESTS = 'src/test/java/com/example/demo/tests';
const SMOKE = `${TESTS}/reporting/ReportPortalConfigTest.java`;
const BASE = `${TESTS}/BaseTest.java`;

describe('ReportPortal: resolve', () => {
  it('JUnit 6 picks agent-java-junit5 5.5.8 and carries the JUnit 6 warning', () => {
    const r = resolved({ runner: ['junit6'], ...RP });
    const rp = r.options.find((o) => o.option.id === 'reportportal');
    expect(rp?.variant.version).toBe('5.5.8');
    expect(rp?.variant.artifacts.map((a) => `${a.groupId}:${a.artifactId}`)).toEqual(['com.epam.reportportal:agent-java-junit5']);
    const state = stateOf({ runner: ['junit6'], ...RP }, 'reportportal');
    expect(state?.state).toBe('enabled');
    const warnings = state?.state === 'hidden' ? [] : (state?.warnings ?? []);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.en).toBe('JUnit 6 support is not documented by ReportPortal');
    expect(warnings[0]?.uk.length).toBeGreaterThan(10);
  });

  it('JUnit 5 picks agent-java-junit5 without a warning', () => {
    const rp = resolved({ runner: ['junit5'], ...RP }).options.find((o) => o.option.id === 'reportportal');
    expect(rp?.variant.version).toBe('5.5.8');
    const state = stateOf({ runner: ['junit5'], ...RP }, 'reportportal');
    expect(state?.state === 'hidden' ? [] : state?.warnings).toHaveLength(0);
  });

  it('TestNG picks agent-java-testng 5.6.8', () => {
    const rp = resolved({ runner: ['testng'], ...RP }).options.find((o) => o.option.id === 'reportportal');
    expect(rp?.variant.version).toBe('5.6.8');
    expect(rp?.variant.artifacts.map((a) => a.artifactId)).toEqual(['agent-java-testng']);
    expect(rp?.variant.artifacts[0]?.scope).toBe('test');
  });

  it('Cucumber and Serenity disable it, with the approach step as the fix and Allure as the alternative', () => {
    for (const approach of ['cucumber', 'serenity']) {
      const state = stateOf({ approach: [approach], ...RP }, 'reportportal');
      if (state?.state !== 'disabled') throw new Error(`${approach}: expected disabled, got ${state?.state}`);
      const reason = state.reasons.find((r) => r.fixStep === 'approach');
      expect(reason, approach).toBeDefined();
      expect(reason?.alternatives).toEqual(['allure']);
      expect(reason?.reason.en.length).toBeGreaterThan(20);
      expect(reason?.reason.uk.length).toBeGreaterThan(20);
    }
  });

  it('slf4j-logback auto-includes reportportal-logback, log4j2 auto-includes reportportal-log4j', () => {
    const ids = (logging: string) => resolved({ logging: [logging], ...RP }).options.map((o) => o.option.id);
    expect(ids('slf4j-logback')).toContain('reportportal-logback');
    expect(ids('slf4j-logback')).not.toContain('reportportal-log4j');
    expect(ids('log4j2')).toContain('reportportal-log4j');
    expect(ids('log4j2')).not.toContain('reportportal-logback');
    expect(resolved({}).options.map((o) => o.option.id)).not.toContain('reportportal-logback');
  });

  it('the logger appenders are hidden options at 5.4.0, test scope', () => {
    for (const [id, artifact] of [
      ['reportportal-logback', 'logger-java-logback'],
      ['reportportal-log4j', 'logger-java-log4j'],
    ] as const) {
      const option = catalog.options.find((o) => o.id === id);
      expect(option?.status, id).toBe('hidden');
      expect(option?.versions[0]?.version, id).toBe('5.4.0');
      expect(option?.versions[0]?.artifacts[0], id).toMatchObject({ groupId: 'com.epam.reportportal', artifactId: artifact, scope: 'test' });
    }
  });

  it('every ReportPortal option has the texts, licence and sources the catalog requires', () => {
    for (const id of ['reportportal', 'reportportal-logback', 'reportportal-log4j']) {
      const option = catalog.options.find((o) => o.id === id);
      expect(option?.verifiedAt, id).toBe('2026-12-05');
      expect(option?.sourceUrls?.some((u) => u.includes('repo1.maven.org')), id).toBe(true);
      expect(option?.license.spdx, id).toBe('Apache-2.0');
      for (const field of ['summary', 'details'] as const) {
        expect(option?.[field].en.length, `${id} ${field}`).toBeGreaterThan(20);
        expect(option?.[field].uk.length, `${id} ${field}`).toBeGreaterThan(20);
      }
    }
    const rp = catalog.options.find((o) => o.id === 'reportportal');
    expect(rp?.pricing.model).toBe('free');
    expect(rp?.details.en).toMatch(/Google Analytics/);
    expect(rp?.details.en).toMatch(/test scope/);
    expect(rp?.details.uk).toMatch(/Google Analytics/);
  });
});

describe('ReportPortal: generated project', () => {
  it('reportportal.properties keeps reporting off and holds no secrets', () => {
    const props = text(treeOf(RP), PROPS);
    expect(props).toMatch(/^rp\.enable=false$/m);
    expect(props).toMatch(/^rp\.api\.key=$/m);
    expect(props).toMatch(/^rp\.endpoint=$/m);
    expect(props).toMatch(/^rp\.project=$/m);
    expect(props).toMatch(/^rp\.launch=demo-tests$/m);
    for (const name of ['RP_ENABLE', 'RP_ENDPOINT', 'RP_API_KEY', 'RP_PROJECT', '-Drp.']) expect(props).toContain(name);
    const hosts = props.match(/https?:\/\/[^\s]*/g) ?? [];
    expect(hosts.filter((h) => !h.startsWith('http://localhost'))).toEqual([]);
  });

  it('nothing is generated without the option', () => {
    const tree = treeOf({});
    expect(tree.has(PROPS)).toBe(false);
    expect(tree.has(SMOKE)).toBe(false);
    expect(text(tree, BASE)).not.toContain('ReportPortal');
    expect(text(tree, 'README.md')).not.toContain('ReportPortal');
  });

  it('BaseTest registers the extension on JUnit and the listener on TestNG, next to the logging hook', () => {
    const junit = text(treeOf({ runner: ['junit5'], ...RP }), BASE);
    expect(junit).toContain('import com.epam.reportportal.junit5.ReportPortalExtension;');
    expect(junit).toContain('@ExtendWith({TestNameMdcExtension.class, ReportPortalExtension.class})');
    const testng = text(treeOf({ runner: ['testng'], ...RP }), BASE);
    expect(testng).toContain('import com.epam.reportportal.testng.ReportPortalTestNGListener;');
    expect(testng).toContain('@Listeners(ReportPortalTestNGListener.class)');
  });

  it('the smoke test reads the classpath file; the JUnit and TestNG variants both assert the two keys', () => {
    for (const runner of ['junit6', 'testng']) {
      const smoke = text(treeOf({ runner: [runner], ...RP }), SMOKE);
      expect(smoke, runner).toContain('fileKeepsReportingOffAndHoldsNoSecrets');
      expect(smoke, runner).toContain('reportportal.properties');
      expect(smoke, runner).toContain('RP_API_KEY');
      expect(smoke, runner).toContain('rp.enable');
      expect(smoke, runner).toContain('rp.api.key');
      expect(smoke, runner).toContain('smoke');
    }
  });

  it('logback-test.xml and log4j2-test.xml get the ReportPortal appender, and only then', () => {
    const logback = text(treeOf({ logging: ['slf4j-logback'], ...RP }), 'src/test/resources/logback-test.xml');
    expect(logback).toContain('com.epam.reportportal.logback.appender.ReportPortalAppender');
    expect(text(treeOf({ logging: ['slf4j-logback'] }), 'src/test/resources/logback-test.xml')).not.toContain('reportportal');
    const log4j = text(treeOf({ logging: ['log4j2'], ...RP }), 'src/test/resources/log4j2-test.xml');
    expect(log4j).toContain('<ReportPortalLog4j2Appender');
    expect(text(treeOf({ logging: ['log4j2'] }), 'src/test/resources/log4j2-test.xml')).not.toContain('ReportPortal');
  });

  it('the pom declares the agent and the logger appender', () => {
    const pom = text(treeOf({ runner: ['junit6'], ...RP }), 'pom.xml');
    expect(pom).toContain('<artifactId>agent-java-junit5</artifactId>');
    expect(pom).toContain('<artifactId>logger-java-logback</artifactId>');
    const testng = text(treeOf({ runner: ['testng'], logging: ['log4j2'], ...RP }), 'pom.xml');
    expect(testng).toContain('<artifactId>agent-java-testng</artifactId>');
    expect(testng).toContain('<artifactId>logger-java-log4j</artifactId>');
  });

  it('README: the ReportPortal section names the environment variables and says the server runs separately', () => {
    const readme = text(treeOf(RP), 'README.md');
    expect(readme).toContain('## ReportPortal');
    for (const name of ['RP_ENABLE', 'RP_ENDPOINT', 'RP_API_KEY', 'RP_PROJECT', '-Drp.enable=true']) expect(readme).toContain(name);
    expect(readme).toContain('rp.enable=false');
    expect(readme).toContain('The ReportPortal server itself is not part of this project: run it separately');
    expect(readme).not.toMatch(/step 18|a later release/);
  });

  it('multi-module: every tests module gets the properties file and the smoke test', () => {
    const tree = treeOf({ ...RP }, 'multi');
    for (const module of ['ui-tests', 'api-tests', 'e2e-tests']) {
      expect(tree.has(`tests/${module}/${PROPS}`), module).toBe(true);
      expect(tree.has(`tests/${module}/${SMOKE}`), module).toBe(true);
    }
    expect(text(tree, `tests/api-tests/${BASE}`)).toContain('ReportPortalExtension');
  });
});
