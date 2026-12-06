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

const EX = { reports: ['allure', 'extentreports'] };
const treeOf = (choices: Record<string, string[]> = {}, structure: 'single' | 'multi' = 'single'): FileTree =>
  generate(resolve(catalog, selectionOf(choices, structure)), templates, META);
const resolved = (choices: Record<string, string[]>) => resolve(catalog, selectionOf(choices));
const stateOf = (choices: Record<string, string[]>, id: string) => evaluate(catalog, selectionOf(choices))[id];

const TESTS = 'src/test/java/com/example/demo/tests';
const EXTENSION = `${TESTS}/support/ExtentReportExtension.java`;
const LISTENER = `${TESTS}/support/ExtentReportListener.java`;
const REPORT = `${TESTS}/support/ExtentReport.java`;
const SMOKE = `${TESTS}/reporting/ExtentReportTest.java`;
const BASE = `${TESTS}/BaseTest.java`;

describe('ExtentReports: resolve', () => {
  it('is deprecated with a warning note in en and uk (G13)', () => {
    const option = catalog.options.find((o) => o.id === 'extentreports');
    expect(option?.status).toBe('deprecated');
    expect(option?.deprecatedNote?.en).toContain('Being sunset by its author; replaced by ChainTest');
    expect(option?.deprecatedNote?.en.startsWith('⚠')).toBe(true);
    expect(option?.deprecatedNote?.uk.startsWith('⚠')).toBe(true);
    expect(option?.deprecatedNote?.uk.length).toBeGreaterThan(20);
  });

  it('resolves extentreports 5.1.2 at test scope with managedOnly Lombok 1.18.48 and Gson 2.15.0 pins', () => {
    const ex = resolved({ ...EX }).options.find((o) => o.option.id === 'extentreports');
    expect(ex?.variant.version).toBe('5.1.2');
    const artifacts = ex?.variant.artifacts ?? [];
    expect(artifacts[0]).toMatchObject({ groupId: 'com.aventstack', artifactId: 'extentreports', scope: 'test' });
    expect(artifacts[0]?.managedOnly).toBeFalsy();
    expect(artifacts).toContainEqual(
      expect.objectContaining({ groupId: 'org.projectlombok', artifactId: 'lombok', version: '1.18.48', managedOnly: true }),
    );
    expect(artifacts).toContainEqual(
      expect.objectContaining({ groupId: 'com.google.code.gson', artifactId: 'gson', version: '2.15.0', managedOnly: true }),
    );
  });

  it('the Gson pin equals the version of the gson option', () => {
    const gson = catalog.options.find((o) => o.id === 'gson');
    const ex = catalog.options.find((o) => o.id === 'extentreports');
    const pin = ex?.versions[0]?.artifacts.find((a) => a.artifactId === 'gson');
    expect(pin?.version).toBe(gson?.versions[0]?.version);
  });

  it('Cucumber and Serenity disable it, with the approach step as the fix and Allure as the alternative', () => {
    for (const approach of ['cucumber', 'serenity']) {
      const state = stateOf({ approach: [approach], ...EX }, 'extentreports');
      if (state?.state !== 'disabled') throw new Error(`${approach}: expected disabled, got ${state?.state}`);
      const reason = state.reasons.find((r) => r.fixStep === 'approach');
      expect(reason, approach).toBeDefined();
      expect(reason?.alternatives).toEqual(['allure']);
      expect(reason?.reason.en.length).toBeGreaterThan(20);
      expect(reason?.reason.uk.length).toBeGreaterThan(20);
    }
  });

  it('is enabled with JUnit 5, JUnit 6 and TestNG', () => {
    for (const runner of ['junit5', 'junit6', 'testng']) {
      expect(stateOf({ runner: [runner], ...EX }, 'extentreports')?.state, runner).toBe('enabled');
    }
  });

  it('has the texts, licence and sources the catalog requires', () => {
    const option = catalog.options.find((o) => o.id === 'extentreports');
    expect(option?.verifiedAt).toBe('2026-12-05');
    expect(option?.sourceUrls?.some((u) => u.includes('repo1.maven.org'))).toBe(true);
    expect(option?.license.spdx).toBe('Apache-2.0');
    expect(option?.pricing.model).toBe('free');
    for (const field of ['summary', 'details'] as const) {
      expect(option?.[field].en.length).toBeGreaterThan(20);
      expect(option?.[field].uk.length).toBeGreaterThan(20);
    }
  });
});

describe('ExtentReports: generated project', () => {
  it('nothing is generated without the option', () => {
    const tree = treeOf({});
    for (const path of [EXTENSION, LISTENER, REPORT, SMOKE]) expect(tree.has(path), path).toBe(false);
    expect(text(tree, BASE)).not.toContain('Extent');
    expect(text(tree, 'README.md')).not.toContain('ExtentReports');
  });

  it('ExtentReportExtension.java exists only with the Jupiter runners, ExtentReportListener.java only with TestNG', () => {
    for (const runner of ['junit5', 'junit6']) {
      const tree = treeOf({ runner: [runner], ...EX });
      expect(tree.has(EXTENSION), runner).toBe(true);
      expect(tree.has(LISTENER), runner).toBe(false);
      expect(tree.has(REPORT), runner).toBe(true);
    }
    const testng = treeOf({ runner: ['testng'], ...EX });
    expect(testng.has(LISTENER)).toBe(true);
    expect(testng.has(EXTENSION)).toBe(false);
    expect(testng.has(REPORT)).toBe(true);
  });

  it('ExtentReport is one instance per JVM with a Spark reporter on target/extent/index.html and a synchronised record()', () => {
    const report = text(treeOf({ runner: ['junit6'], ...EX }), REPORT);
    expect(report).toContain('public static ExtentReports instance()');
    expect(report).toContain('target/extent/index.html');
    expect(report).toContain('ExtentSparkReporter');
    expect(report).toContain('public static void record(String testName, Status status, Throwable error)');
    expect(report).toContain('synchronized');
    expect(report).toContain('flush()');
  });

  it('the JUnit extension is a TestWatcher with BeforeAllCallback; the TestNG listener is an ITestListener', () => {
    const ext = text(treeOf({ runner: ['junit5'], ...EX }), EXTENSION);
    expect(ext).toContain('implements BeforeAllCallback, TestWatcher');
    for (const method of ['testSuccessful', 'testFailed', 'testAborted', 'testDisabled']) expect(ext).toContain(method);
    const listener = text(treeOf({ runner: ['testng'], ...EX }), LISTENER);
    expect(listener).toContain('implements ITestListener');
    for (const method of ['onTestSuccess', 'onTestFailure', 'onTestSkipped']) expect(listener).toContain(method);
  });

  it('BaseTest registers the extension on JUnit and the listener on TestNG, next to the other hooks', () => {
    const junit = text(treeOf({ runner: ['junit5'], ...EX }), BASE);
    expect(junit).toContain('import com.example.demo.tests.support.ExtentReportExtension;');
    expect(junit).toContain('@ExtendWith({TestNameMdcExtension.class, ExtentReportExtension.class})');
    const bare = text(treeOf({ runner: ['junit5'], logging: [], ...EX }), BASE);
    expect(bare).toContain('@ExtendWith(ExtentReportExtension.class)');
    const both = text(treeOf({ runner: ['junit6'], reports: ['allure', 'reportportal', 'extentreports'] }), BASE);
    expect(both).toContain('@ExtendWith({TestNameMdcExtension.class, ReportPortalExtension.class, ExtentReportExtension.class})');
    const testng = text(treeOf({ runner: ['testng'], ...EX }), BASE);
    expect(testng).toContain('@Listeners(ExtentReportListener.class)');
    const testngBoth = text(treeOf({ runner: ['testng'], reports: ['allure', 'reportportal', 'extentreports'] }), BASE);
    expect(testngBoth).toContain('@Listeners({ReportPortalTestNGListener.class, ExtentReportListener.class})');
  });

  it('the smoke test records a result and checks target/extent/index.html, for both runners', () => {
    for (const runner of ['junit6', 'testng']) {
      const smoke = text(treeOf({ runner: [runner], ...EX }), SMOKE);
      expect(smoke, runner).toContain('reportFileIsWritten');
      expect(smoke, runner).toContain('ExtentReport.record(');
      expect(smoke, runner).toContain('target/extent/index.html');
      expect(smoke, runner).toContain('smoke');
    }
  });

  it('the pom declares extentreports and the Lombok pin', () => {
    const pom = text(treeOf({ runner: ['junit6'], ...EX }), 'pom.xml');
    expect(pom).toContain('<artifactId>extentreports</artifactId>');
    expect(pom).toContain('<lombok.version>1.18.48</lombok.version>');
    expect(pom).toMatch(/<artifactId>lombok<\/artifactId>\s*<version>\$\{lombok\.version\}<\/version>/);
  });

  it('README: the ExtentReports section names the report file and the deprecation', () => {
    const readme = text(treeOf(EX), 'README.md');
    expect(readme).toContain('## ExtentReports');
    expect(readme).toContain('target/extent/index.html');
    expect(readme).toContain('ChainTest');
  });

  it('multi-module: every tests module gets the support classes and the smoke test', () => {
    const tree = treeOf({ ...EX }, 'multi');
    for (const module of ['ui-tests', 'api-tests', 'e2e-tests']) {
      expect(tree.has(`tests/${module}/${EXTENSION}`), module).toBe(true);
      expect(tree.has(`tests/${module}/${REPORT}`), module).toBe(true);
      expect(tree.has(`tests/${module}/${SMOKE}`), module).toBe(true);
    }
    expect(text(tree, `tests/api-tests/${BASE}`)).toContain('ExtentReportExtension');
  });

  it('CI uploads target/extent only with ExtentReports, and the README says so', () => {
    expect(text(treeOf(EX), '.github/workflows/tests.yml')).toContain('**/target/extent/');
    expect(text(treeOf({}), '.github/workflows/tests.yml')).not.toContain('target/extent');
    expect(text(treeOf(EX), 'README.md')).toContain('the ExtentReports report');
  });
});
