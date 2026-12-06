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

function selectionOf(choices: Record<string, string[]>, structure: 'single' | 'multi' = 'single'): Selection {
  const base = defaultSelection(catalog, project);
  return { ...base, structure, choices: { ...base.choices, ...choices } };
}
const treeOf = (choices: Record<string, string[]> = {}, structure: 'single' | 'multi' = 'single'): FileTree =>
  generate(resolve(catalog, selectionOf(choices, structure)), templates, META);
const stateOf = (choices: Record<string, string[]>, id: string) => evaluate(catalog, selectionOf(choices))[id];
const text = (tree: FileTree, path: string): string => {
  const entry = tree.get(path);
  if (!entry) throw new Error(`missing ${path}; have:\n${[...tree.keys()].join('\n')}`);
  if (typeof entry.content !== 'string') throw new Error(`${path} is binary`);
  return entry.content;
};

const PAGES = 'src/main/java/com/example/demo/ui/selenium/pages';
const DATA = 'src/main/java/com/example/demo/core/data';
const TESTS = 'src/test/java/com/example/demo/tests';

describe('Patterns step', () => {
  it('is an optional multi-select step between Test management and Version control; AGENTS.md is its only default', () => {
    const steps = [...catalog.steps].sort((a, b) => a.order - b.order).map((s) => s.id);
    expect(steps.slice(-5)).toEqual(['tms', 'patterns', 'vcs', 'ci', 'quality']);
    expect(catalog.steps.find((s) => s.id === 'patterns')).toMatchObject({ select: 'multi', required: false, order: 14 });
    expect(defaultSelection(catalog, project).choices['patterns']).toEqual(['agents-md']);
    expect(catalog.options.filter((o) => o.step === 'patterns').map((o) => o.id).sort()).toEqual(['agents-md', 'object-mother', 'page-factory']);
  });

  it('adds no artifact to the build', () => {
    const plain = text(treeOf({ patterns: [] }), 'pom.xml');
    expect(text(treeOf({ web: ['selenium'], patterns: ['page-factory', 'object-mother', 'agents-md'] }), 'pom.xml')).toBe(
      text(treeOf({ web: ['selenium'], patterns: [] }), 'pom.xml'),
    );
    expect(text(treeOf({ patterns: ['object-mother', 'agents-md'] }), 'pom.xml')).toBe(plain);
  });
});

describe('Page Factory', () => {
  it('needs Selenium (fix on the web step) and is disabled with Serenity BDD', () => {
    const noSelenium = stateOf({ web: ['playwright'] }, 'page-factory');
    if (noSelenium?.state !== 'disabled') throw new Error(`expected disabled, got ${noSelenium?.state}`);
    expect(noSelenium.reasons.some((r) => r.fixStep === 'web')).toBe(true);
    const serenity = stateOf({ web: ['selenium'], approach: ['serenity'] }, 'page-factory');
    if (serenity?.state !== 'disabled') throw new Error(`expected disabled, got ${serenity?.state}`);
    expect(serenity.reasons.some((r) => r.fixStep === 'approach')).toBe(true);
  });

  it('turns the Selenium LoginPage into @FindBy fields and adds BasePage.visible(WebElement)', () => {
    const tree = treeOf({ web: ['selenium'], patterns: ['page-factory'] });
    const login = text(tree, `${PAGES}/LoginPage.java`);
    expect(login).toContain('@FindBy(id = "username")');
    expect(login).toContain('PageFactory.initElements(driver, this);');
    expect(login).not.toContain('By.id');
    expect(login).not.toContain('import org.openqa.selenium.By;');
    expect(text(tree, `${PAGES}/BasePage.java`)).toContain('protected WebElement visible(WebElement element)');
    expect(text(tree, 'README.md')).toContain('### Page Factory');

    const plain = treeOf({ web: ['selenium'], patterns: [] });
    expect(text(plain, `${PAGES}/LoginPage.java`)).toContain('private static final By USERNAME = By.id("username");');
    expect(text(plain, `${PAGES}/BasePage.java`)).not.toContain('visible(WebElement');
    expect(text(plain, 'README.md')).not.toContain('## Architecture and patterns');
  });
});

describe('Object Mother', () => {
  it('adds UserMother to core.data and a smoke test for the runner', () => {
    for (const runner of ['junit6', 'testng']) {
      const tree = treeOf({ runner: [runner], patterns: ['object-mother'] });
      expect(text(tree, `${DATA}/UserMother.java`)).toContain('public static DemoUser admin()');
      const test = text(tree, `${TESTS}/data/UserMotherTest.java`);
      expect(test, runner).toContain(runner === 'testng' ? 'groups = "smoke"' : '@Tag("smoke")');
      expect(text(tree, 'README.md'), runner).toContain('### Object Mother');
    }
    const plain = treeOf({ patterns: [] });
    expect(plain.has(`${DATA}/UserMother.java`)).toBe(false);
    expect(plain.has(`${TESTS}/data/UserMotherTest.java`)).toBe(false);
  });

  it('places UserMother in the core module of a multi-module project', () => {
    const tree = treeOf({ patterns: ['object-mother'] }, 'multi');
    expect([...tree.keys()].filter((p) => p.endsWith('/UserMother.java'))).toEqual([`framework/framework-core/${DATA}/UserMother.java`]);
  });
});

describe('AGENTS.md and CLAUDE.md', () => {
  const BIG = {
    runner: ['junit6'],
    approach: ['cucumber'],
    web: ['playwright', 'selenium', 'selenide'],
    api: ['rest-assured'],
    db: ['jdbc', 'postgresql'],
    utilities: ['awaitility'],
    tms: ['zephyr-scale'],
    patterns: ['agents-md', 'object-mother', 'page-factory'],
  };

  it('are generated at the root by default; CLAUDE.md imports AGENTS.md', () => {
    for (const structure of ['single', 'multi'] as const) {
      const tree = treeOf({}, structure);
      expect(text(tree, 'AGENTS.md'), structure).toContain('# AGENTS.md');
      expect(text(tree, 'CLAUDE.md').split('\n')[0], structure).toBe('@AGENTS.md');
    }
    const none = treeOf({ patterns: [] });
    expect(none.has('AGENTS.md')).toBe(false);
    expect(none.has('CLAUDE.md')).toBe(false);
  });

  it('stay under 8 KiB and name no library version, even for a large selection', () => {
    for (const structure of ['single', 'multi'] as const) {
      const agents = text(treeOf(BIG, structure), 'AGENTS.md');
      expect(Buffer.byteLength(agents, 'utf8'), structure).toBeLessThanOrEqual(8192);
      expect(agents, structure).not.toMatch(/\d+\.\d+\.\d+/);
      expect(agents, structure).not.toMatch(/\n{3,}/);
    }
  });

  it('follow the selection: runner, suites, layers, structure', () => {
    const testng = text(treeOf({ runner: ['testng'] }), 'AGENTS.md');
    expect(testng).toContain('with TestNG');
    expect(testng).toContain('groups = "smoke"');
    expect(testng).toContain('./mvnw test -Dtest=FrameworkSmokeTest`');
    const junit = text(treeOf({ runner: ['junit6'] }), 'AGENTS.md');
    expect(junit).toContain('@Tag("smoke")');
    const big = text(treeOf(BIG, 'multi'), 'AGENTS.md');
    expect(big).toContain('-Dsurefire.failIfNoSpecifiedTests=false');
    expect(big).toContain('`tests.steps`');
    expect(big).toContain('UserMother');
    expect(big).toContain('Page Factory `@FindBy`');
    expect(big).toContain('`db`');
    expect(big).toContain('framework-core/');
  });
});
