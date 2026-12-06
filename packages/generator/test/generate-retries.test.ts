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

function selectionOf(choices: Record<string, string[]>, structure: 'single' | 'multi' = 'single', includeExamples = true): Selection {
  const base = defaultSelection(catalog, { ...project, includeExamples });
  return { ...base, structure, choices: { ...base.choices, ...choices } };
}

const treeOf = (choices: Record<string, string[]> = {}, structure: 'single' | 'multi' = 'single', includeExamples = true): FileTree =>
  generate(resolve(catalog, selectionOf(choices, structure, includeExamples)), templates, META);

const TESTS = 'src/test/java/com/example/demo/tests';
const EXAMPLE = `${TESTS}/retry/RetryExampleTest.java`;
const ANALYZER = `${TESTS}/support/RetryAnalyzer.java`;
const PLAYWRIGHT_TEST = `${TESTS}/ui/playwright/PlaywrightTest.java`;
const RERUN = '<rerunFailingTestsCount>2</rerunFailingTestsCount>';

const stateOf = (choices: Record<string, string[]>, id: string) => evaluate(catalog, selectionOf(choices))[id];

describe('retry options: constraints', () => {
  it('the Utilities step offers the three retry options next to the other utilities', () => {
    const ids = catalog.options.filter((o) => o.step === 'utilities').map((o) => o.id);
    expect(ids.sort()).toEqual([
      'angus-mail',
      'awaitility',
      'aws-sdk',
      'azure-sdk',
      'bouncy-castle',
      'classgraph',
      'commons-io',
      'commons-lang3',
      'commons-text',
      'google-cloud',
      'greenmail',
      'guava',
      'hibernate-validator',
      'jsch',
      'jsoup',
      'junit-pioneer',
      'lombok',
      'manifold',
      'mapstruct',
      'minio',
      'mockito',
      'mockito-junit',
      'nimbus-jose-jwt',
      'pdfbox',
      'reflections',
      'surefire-rerun',
      'testng-retry',
    ]);
  });

  it('JUnit Pioneer is disabled with JUnit 6, with the runner step as the fix and Surefire re-run as the alternative', () => {
    const state = stateOf({ runner: ['junit6'] }, 'junit-pioneer');
    if (state?.state !== 'disabled') throw new Error(`expected disabled, got ${state?.state}`);
    expect(state.reasons).toHaveLength(1);
    const [reason] = state.reasons;
    expect(reason?.fixStep).toBe('runner');
    expect(reason?.alternatives).toEqual(['surefire-rerun']);
    expect(reason?.reason.en).toContain('3.0.0-RC1');
    expect(reason?.reason.en).toContain('TestNG');
    expect(reason?.reason.uk.length).toBeGreaterThan(10);
  });

  it('JUnit Pioneer is disabled with TestNG, enabled with JUnit 5', () => {
    expect(stateOf({ runner: ['testng'] }, 'junit-pioneer')?.state).toBe('disabled');
    expect(stateOf({ runner: ['junit5'] }, 'junit-pioneer')?.state).toBe('enabled');
  });

  it('the TestNG retry analyzer needs TestNG', () => {
    expect(stateOf({ runner: ['junit6'] }, 'testng-retry')?.state).toBe('disabled');
    expect(stateOf({ runner: ['testng'] }, 'testng-retry')?.state).toBe('enabled');
  });

  it('the three retry mechanisms exclude each other', () => {
    for (const [picked, other] of [
      ['junit-pioneer', 'surefire-rerun'],
      ['surefire-rerun', 'junit-pioneer'],
      ['testng-retry', 'surefire-rerun'],
      ['surefire-rerun', 'testng-retry'],
    ] as const) {
      const runner = picked === 'testng-retry' || other === 'testng-retry' ? 'testng' : 'junit5';
      const state = stateOf({ runner: [runner], utilities: [picked] }, other);
      if (state?.state !== 'disabled') throw new Error(`${other} with ${picked}: expected disabled`);
      expect(
        state.reasons.some((r) => r.fixStep === 'utilities'),
        `${other} with ${picked}`,
      ).toBe(true);
    }
    expect(stateOf({ runner: ['junit5'], utilities: ['junit-pioneer'] }, 'testng-retry')?.state).toBe('disabled');
  });

  it('Surefire re-run with Cucumber or Serenity carries a warning, with plain tests it does not', () => {
    const warningsOf = (approach: string) =>
      evaluate(catalog, selectionOf({ approach: [approach], utilities: ['surefire-rerun'] }))['surefire-rerun'];
    for (const approach of ['cucumber', 'serenity']) {
      const state = warningsOf(approach);
      expect(state?.state, approach).toBe('enabled');
      expect(state?.state === 'hidden' ? [] : state?.warnings, approach).toHaveLength(1);
    }
    const cucumber = warningsOf('cucumber');
    expect(cucumber?.state === 'hidden' ? '' : cucumber?.warnings[0]?.en).toMatch(/Cucumber/);
    const classic = warningsOf('classic');
    expect(classic?.state === 'hidden' ? [] : classic?.warnings).toHaveLength(0);
  });

  it('every retry option has the texts, licence and sources the catalog requires', () => {
    for (const id of ['junit-pioneer', 'testng-retry', 'surefire-rerun']) {
      const option = catalog.options.find((o) => o.id === id);
      expect(option?.verifiedAt, id).toBe('2026-12-05');
      expect(option?.sourceUrls?.length, id).toBeGreaterThan(0);
      expect(option?.license.spdx, id).toBeTruthy();
      for (const field of ['summary', 'details'] as const) {
        expect(option?.[field].en.length, `${id} ${field}`).toBeGreaterThan(20);
        expect(option?.[field].uk.length, `${id} ${field}`).toBeGreaterThan(20);
      }
      expect(option?.details.en, id).toMatch(/Flakes|skipped|aborted/);
      expect(option?.details.en, id).toMatch(/trace/i);
    }
    expect(catalog.options.find((o) => o.id === 'testng-retry')?.license.spdx).toBe('Apache-2.0');
    expect(catalog.options.find((o) => o.id === 'surefire-rerun')?.license.spdx).toBe('Apache-2.0');
  });
});

describe('retry options: generated project', () => {
  const rootPom = (tree: FileTree): string => text(tree, 'pom.xml');

  it('rerunFailingTestsCount is in the root Surefire pluginManagement only with Surefire re-run', () => {
    for (const runner of ['junit5', 'junit6', 'testng']) {
      const pom = rootPom(treeOf({ runner: [runner], utilities: ['surefire-rerun'] }));
      const surefire = pom.slice(pom.indexOf('<artifactId>maven-surefire-plugin</artifactId>'));
      expect(surefire.slice(0, surefire.indexOf('</plugin>')), runner).toContain(RERUN);
      expect(rootPom(treeOf({ runner: [runner] })), runner).not.toContain('rerunFailingTestsCount');
    }
    expect(rootPom(treeOf({ runner: ['junit5'], utilities: ['junit-pioneer'] }))).not.toContain('rerunFailingTestsCount');
    expect(rootPom(treeOf({ runner: ['testng'], utilities: ['testng-retry'] }))).not.toContain('rerunFailingTestsCount');
  });

  it('multi-module: the re-run count is in the root POM', () => {
    expect(rootPom(treeOf({ utilities: ['surefire-rerun'] }, 'multi'))).toContain(RERUN);
  });

  it('JUnit Pioneer adds the dependency and a @RetryingTest example', () => {
    const tree = treeOf({ runner: ['junit5'], utilities: ['junit-pioneer'] });
    expect(rootPom(tree)).toContain('<artifactId>junit-pioneer</artifactId>');
    const example = text(tree, EXAMPLE);
    expect(example).toContain('@RetryingTest(maxAttempts = 3)');
    expect(example).toContain('AtomicInteger');
  });

  it('the TestNG retry analyzer extends RetryAnalyzerCount with MAX_RETRIES = 2 and the example uses it', () => {
    const tree = treeOf({ runner: ['testng'], utilities: ['testng-retry'] });
    const analyzer = text(tree, ANALYZER);
    expect(analyzer).toContain('extends RetryAnalyzerCount');
    expect(analyzer).toContain('MAX_RETRIES = 2');
    expect(text(tree, EXAMPLE)).toContain('retryAnalyzer = RetryAnalyzer.class');
    expect(treeOf({ runner: ['testng'] }).has(ANALYZER)).toBe(false);
  });

  it('Surefire re-run gets an example for both runners', () => {
    expect(text(treeOf({ runner: ['junit6'], utilities: ['surefire-rerun'] }), EXAMPLE)).toContain('org.junit.jupiter.api.Test');
    expect(text(treeOf({ runner: ['testng'], utilities: ['surefire-rerun'] }), EXAMPLE)).toContain('org.testng.annotations.Test');
  });

  it('no retry option: no RetryExampleTest', () => {
    expect(treeOf().has(EXAMPLE)).toBe(false);
  });

  it('no examples or BDD: no RetryExampleTest', () => {
    expect(treeOf({ utilities: ['surefire-rerun'] }, 'single', false).has(EXAMPLE)).toBe(false);
    for (const approach of ['cucumber', 'serenity']) {
      const tree = treeOf({ approach: [approach], runner: ['junit6'], web: ['selenium'], utilities: ['surefire-rerun'] });
      expect(tree.has(EXAMPLE), approach).toBe(false);
    }
  });

  it.each([
    ['junit-pioneer', 'junit5'],
    ['surefire-rerun', 'junit6'],
    ['surefire-rerun', 'testng'],
    ['testng-retry', 'testng'],
  ])('RetryExampleTest with %s on %s extends PlaywrightTest only with Playwright', (utility, runner) => {
    const without = text(treeOf({ runner: [runner], web: ['selenium'], utilities: [utility] }), EXAMPLE);
    expect(without).not.toContain('PlaywrightTest');
    const withPlaywright = text(treeOf({ runner: [runner], web: ['playwright'], utilities: [utility] }), EXAMPLE);
    expect(withPlaywright).toContain('extends PlaywrightTest');
    // The passing attempt checks that every failed attempt left its own evidence.
    for (const dir of ['traces', 'screenshots', 'page-sources']) expect(withPlaywright).toContain(`"${dir}"`);
    expect(withPlaywright).toContain('RetryExampleTest.');
  });

  it('multi-module with Playwright: the example is only in the module that has PlaywrightTest', () => {
    const tree = treeOf({ web: ['playwright'], utilities: ['surefire-rerun'] }, 'multi');
    const examples = [...tree.keys()].filter((p) => p.endsWith('/RetryExampleTest.java'));
    expect(examples).toHaveLength(1);
    expect(examples[0]).toContain('ui-tests');
  });

  it('the README has a Retries section naming the selected mechanism and the trace behaviour', () => {
    const readme = text(treeOf({ utilities: ['surefire-rerun'] }), 'README.md');
    expect(readme).toContain('## Retries');
    expect(readme).toMatch(/rerunFailingTestsCount/);
    expect(readme).toMatch(/trace/i);
    expect(text(treeOf({}), 'README.md')).not.toContain('## Retries');
  });
});

describe('Playwright recordings never break the after-test hook (ledger ruling)', () => {
  it.each(['junit5', 'junit6', 'testng'])('%s: a failure to attach a trace or video is a warning, not an exception', (runner) => {
    const source = text(treeOf({ runner: [runner], web: ['playwright'] }), PLAYWRIGHT_TEST);
    expect(source).toContain('attachRecordings');
    expect(source).not.toContain('UncheckedIOException');
    expect(source).toContain('Could not attach');
    expect(source).toContain('catch (IOException | RuntimeException e)');
  });
});
