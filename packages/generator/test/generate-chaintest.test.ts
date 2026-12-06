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

const CT = { reports: ['allure', 'chaintest'] };
const treeOf = (choices: Record<string, string[]> = {}, structure: 'single' | 'multi' = 'single'): FileTree =>
  generate(resolve(catalog, selectionOf(choices, structure)), templates, META);
const resolved = (choices: Record<string, string[]>) => resolve(catalog, selectionOf(choices));
const stateOf = (choices: Record<string, string[]>, id: string) => evaluate(catalog, selectionOf(choices))[id];

const TESTS = 'src/test/java/com/example/demo/tests';
const PROPS = 'src/test/resources/chaintest.properties';
const SMOKE = `${TESTS}/reporting/ChainTestConfigTest.java`;
const BASE = `${TESTS}/BaseTest.java`;

function disabledReason(choices: Record<string, string[]>, fixStep: string) {
  const state = stateOf(choices, 'chaintest');
  if (state?.state !== 'disabled') throw new Error(`expected disabled, got ${state?.state}`);
  return state.reasons.find((r) => r.fixStep === fixStep);
}

describe('ChainTest: resolve', () => {
  it('is deprecated with a warning note in en and uk (G13)', () => {
    const option = catalog.options.find((o) => o.id === 'chaintest');
    expect(option?.status).toBe('deprecated');
    expect(option?.deprecatedNote?.en).toContain('No release or commit since 2025-03-28; no JUnit 6 support');
    expect(option?.deprecatedNote?.en.startsWith('⚠')).toBe(true);
    expect(option?.deprecatedNote?.uk.startsWith('⚠')).toBe(true);
    expect(option?.deprecatedNote?.uk.length).toBeGreaterThan(20);
  });

  it('JUnit 5 resolves chaintest-junit5 1.0.12 and TestNG chaintest-testng 1.0.12, both at test scope', () => {
    const junit = resolved({ runner: ['junit5'], ...CT }).options.find((o) => o.option.id === 'chaintest');
    expect(junit?.variant.version).toBe('1.0.12');
    expect(junit?.variant.artifacts[0]).toMatchObject({ groupId: 'com.aventstack', artifactId: 'chaintest-junit5', scope: 'test' });
    const testng = resolved({ runner: ['testng'], ...CT }).options.find((o) => o.option.id === 'chaintest');
    expect(testng?.variant.version).toBe('1.0.12');
    expect(testng?.variant.artifacts[0]).toMatchObject({ groupId: 'com.aventstack', artifactId: 'chaintest-testng', scope: 'test' });
  });

  it('JUnit 6 disables it, with the runner step as the fix and Allure and ExtentReports as alternatives', () => {
    const reason = disabledReason({ runner: ['junit6'], ...CT }, 'runner');
    expect(reason?.alternatives).toEqual(['allure', 'extentreports']);
    expect(reason?.reason.en).toContain('JUnit 6');
    expect(reason?.reason.uk.length).toBeGreaterThan(20);
  });

  it('is enabled with JUnit 5 and TestNG', () => {
    for (const runner of ['junit5', 'testng']) expect(stateOf({ runner: [runner], ...CT }, 'chaintest')?.state, runner).toBe('enabled');
  });

  it('Cucumber and Serenity disable it, with the approach step as the fix', () => {
    for (const approach of ['cucumber', 'serenity']) {
      const reason = disabledReason({ runner: ['junit5'], approach: [approach], ...CT }, 'approach');
      expect(reason, approach).toBeDefined();
      expect(reason?.alternatives, approach).toEqual(['allure', 'extentreports']);
      expect(reason?.reason.en.length).toBeGreaterThan(20);
      expect(reason?.reason.uk.length).toBeGreaterThan(20);
    }
  });

  it('Log4j 2 disables it, with the logging step as the fix (R-P15)', () => {
    const reason = disabledReason({ runner: ['junit5'], logging: ['log4j2'], ...CT }, 'logging');
    expect(reason?.reason.en).toContain('Logback');
    expect(reason?.reason.uk.length).toBeGreaterThan(20);
    expect(stateOf({ runner: ['testng'], logging: ['slf4j-logback'], ...CT }, 'chaintest')?.state).toBe('enabled');
  });

  it('has the texts, licence and sources the catalog requires', () => {
    const option = catalog.options.find((o) => o.id === 'chaintest');
    expect(option?.verifiedAt).toBe('2026-12-05');
    expect(option?.sourceUrls?.some((u) => u.includes('repo1.maven.org'))).toBe(true);
    expect(option?.license.spdx).toBe('Apache-2.0');
    expect(option?.pricing.model).toBe('free');
    for (const field of ['summary', 'details'] as const) {
      expect(option?.[field].en.length).toBeGreaterThan(20);
      expect(option?.[field].uk.length).toBeGreaterThan(20);
    }
    expect(option?.details.en).toMatch(/Azure/);
    expect(option?.details.en).toMatch(/AWS/);
    expect(option?.details.en).toMatch(/test scope/);
  });
});

describe('ChainTest: generated project', () => {
  it('nothing is generated without the option', () => {
    const tree = treeOf({});
    expect(tree.has(PROPS)).toBe(false);
    expect(tree.has(SMOKE)).toBe(false);
    expect(text(tree, BASE)).not.toContain('ChainTest');
    expect(text(tree, 'README.md')).not.toContain('ChainTest');
  });

  it('chaintest.properties turns on only the local simple report', () => {
    const props = text(treeOf({ runner: ['junit5'], ...CT }), PROPS);
    expect(props).toMatch(/^chaintest\.generator\.simple\.enabled=true$/m);
    // Without class-name ChainTest logs "required property ... class-name was not provided" and writes no report.
    expect(props).toMatch(/^chaintest\.generator\.simple\.class-name=com\.aventstack\.chaintest\.generator\.ChainTestSimpleGenerator$/m);
    expect(props).toMatch(/^chaintest\.generator\.simple\.output-file=target\/chaintest\/Index\.html$/m);
    // Empty, but present: ChainTest 1.0.12 throws a NullPointerException when it flushes the report without them.
    expect(props).toMatch(/^chaintest\.generator\.simple\.js=$/m);
    expect(props).toMatch(/^chaintest\.generator\.simple\.css=$/m);
    expect(props).toMatch(/^chaintest\.generator\.chainlp\.enabled=false$/m);
    expect(props).toMatch(/^chaintest\.generator\.email\.enabled=false$/m);
    expect(props).toMatch(/^chaintest\.storage\.service\.enabled=false$/m);
    expect(props).toMatch(/^chaintest\.project\.name=demo-tests$/m);
    expect(props.match(/https?:\/\/[^\s]*/g) ?? []).toEqual([]);
  });

  it('BaseTest registers ChainTestExecutionCallback on JUnit and ChainTestListener on TestNG', () => {
    const junit = text(treeOf({ runner: ['junit5'], ...CT }), BASE);
    expect(junit).toContain('import com.aventstack.chaintest.plugins.ChainTestExecutionCallback;');
    expect(junit).toContain('@ExtendWith({TestNameMdcExtension.class, ChainTestExecutionCallback.class})');
    const bare = text(treeOf({ runner: ['junit5'], logging: [], ...CT }), BASE);
    expect(bare).toContain('@ExtendWith({ChainTestExecutionCallback.class})');
    const all = text(treeOf({ runner: ['junit5'], reports: ['allure', 'reportportal', 'extentreports', 'chaintest'] }), BASE);
    expect(all).toContain(
      '@ExtendWith({TestNameMdcExtension.class, ReportPortalExtension.class, ExtentReportExtension.class, ChainTestExecutionCallback.class})',
    );
    const testng = text(treeOf({ runner: ['testng'], ...CT }), BASE);
    expect(testng).toContain('import com.aventstack.chaintest.plugins.ChainTestListener;');
    expect(testng).toContain('@Listeners({ChainTestListener.class})');
    const testngAll = text(treeOf({ runner: ['testng'], reports: ['allure', 'reportportal', 'extentreports', 'chaintest'] }), BASE);
    expect(testngAll).toContain('@Listeners({ReportPortalTestNGListener.class, ExtentReportListener.class, ChainTestListener.class})');
  });

  it('the smoke test reads the classpath file and asserts ChainLP, email and storage are off', () => {
    for (const runner of ['junit5', 'testng']) {
      const smoke = text(treeOf({ runner: [runner], ...CT }), SMOKE);
      expect(smoke, runner).toContain('onlyTheLocalReportIsOn');
      expect(smoke, runner).toContain('chaintest.properties');
      for (const key of ['chainlp', 'email', 'storage', 'simple']) expect(smoke, `${runner} ${key}`).toContain(key);
      expect(smoke, runner).toContain('smoke');
    }
  });

  it('the pom declares chaintest-junit5 or chaintest-testng', () => {
    expect(text(treeOf({ runner: ['junit5'], ...CT }), 'pom.xml')).toContain('<artifactId>chaintest-junit5</artifactId>');
    expect(text(treeOf({ runner: ['testng'], ...CT }), 'pom.xml')).toContain('<artifactId>chaintest-testng</artifactId>');
  });

  it('README: the ChainTest section names the report file, the local-only set-up and the deprecation', () => {
    const readme = text(treeOf({ runner: ['junit5'], ...CT }), 'README.md');
    expect(readme).toContain('## ChainTest');
    expect(readme).toContain('target/chaintest/Index.html');
    expect(readme).toContain('chaintest.properties');
    expect(readme).toContain('2025-03-28');
  });

  it('multi-module: every tests module gets the properties and the smoke test', () => {
    const tree = treeOf({ runner: ['testng'], ...CT }, 'multi');
    for (const module of ['ui-tests', 'api-tests', 'e2e-tests']) {
      expect(tree.has(`tests/${module}/${PROPS}`), module).toBe(true);
      expect(tree.has(`tests/${module}/${SMOKE}`), module).toBe(true);
    }
    expect(text(tree, `tests/api-tests/${BASE}`)).toContain('ChainTestListener');
  });

  it('README: only the JUnit 5 adapter is said to bring logback-classic; CI uploads target/chaintest', () => {
    const junit = text(treeOf({ runner: ['junit5'], ...CT }), 'README.md');
    expect(junit).toContain('The adapter also brings `logback-classic`');
    const testng = text(treeOf({ runner: ['testng'], ...CT }), 'README.md');
    expect(testng).not.toContain('The adapter also brings `logback-classic`');
    expect(testng).toContain('`chaintest-junit5` brings `logback-classic`');
    expect(text(treeOf({ runner: ['junit5'], ...CT }), '.github/workflows/tests.yml')).toContain('**/target/chaintest/');
    expect(text(treeOf({}), '.github/workflows/tests.yml')).not.toContain('target/chaintest');
    expect(junit).toContain('the ChainTest report');
    expect(junit).toContain('from a CDN');
  });
});
