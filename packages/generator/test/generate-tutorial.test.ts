import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultSelection, resolve } from '@fb/engine';
import type { Catalog, ProjectInfo, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { tutorialSolutions } from '../../../harness/tutorial.mjs';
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

interface Setup {
  choices: Record<string, string[]>;
  structure?: 'single' | 'multi';
  includeExamples?: boolean;
}

function selectionOf({ choices, structure = 'single', includeExamples = true }: Setup): Selection {
  const base = defaultSelection(catalog, { ...project, includeExamples });
  return { ...base, structure, choices: { ...base.choices, ...choices } };
}
const treeOf = (setup: Setup): FileTree => generate(resolve(catalog, selectionOf(setup)), templates, META);
const text = (tree: FileTree, path: string): string => {
  const entry = tree.get(path);
  if (!entry) throw new Error(`missing ${path}`);
  if (typeof entry.content !== 'string') throw new Error(`${path} is binary`);
  return entry.content;
};

/** The setups the tutorial is checked on; each runs with the English and the Ukrainian tutorial. */
const SETUPS: Record<string, Setup> = {
  'defaults single': { choices: {} },
  'defaults multi': { choices: {}, structure: 'multi' },
  'selenium junit5 java17 single': { choices: { build: ['java-17'], runner: ['junit5'], web: ['selenium'] } },
  'playwright testng java25 multi': { choices: { build: ['java-25'], runner: ['testng'], web: ['playwright'] }, structure: 'multi' },
  'selenide junit6 multi': { choices: { web: ['selenide'] }, structure: 'multi' },
  'two web engines multi': { choices: { web: ['playwright', 'selenium'] }, structure: 'multi' },
  'api only multi': { choices: { web: [] }, structure: 'multi' },
  'retrofit only': { choices: { web: [], api: ['retrofit'] } },
  'cucumber selenide testng': { choices: { runner: ['testng'], approach: ['cucumber'], web: ['selenide'] } },
  'serenity multi': { choices: { approach: ['serenity'], web: ['selenium'] }, structure: 'multi' },
  'no examples multi': { choices: {}, structure: 'multi', includeExamples: false },
  'no examples cucumber': { choices: { approach: ['cucumber'] }, includeExamples: false },
  'ci, quality and infrastructure': {
    choices: { ci: ['github-actions', 'jenkins'], quality: ['spotless', 'checkstyle', 'gitleaks'], infrastructure: ['docker'], reports: ['allure', 'allure3', 'extentreports'] },
  },
};

const LANGS = ['en', 'uk'] as const;
const tutorialOf = (setup: Setup, lang: 'en' | 'uk'): { tree: FileTree; tutorial: string } => {
  const tree = treeOf({ ...setup, choices: { ...setup.choices, learning: [`tutorial-${lang}`] } });
  return { tree, tutorial: text(tree, 'TUTORIAL.md') };
};

/** The solutions of the exercises, read as the harness reads them (`expect.tutorial`). */
const solutions = (tutorial: string): { path: string; body: string }[] => tutorialSolutions(tutorial);
const fences = (md: string): string[] => [...md.matchAll(/```[\s\S]*?```/g)].map((m) => m[0]);
const inlineCode = (md: string): string[] => [...md.replace(/```[\s\S]*?```/g, '').matchAll(/`([^`\n]+)`/g)].map((m) => m[1]!);

const PATH_LIKE = /^[\w.\-/]+$/;
const FILE_EXTENSION = /\.(java|xml|properties|md|ya?ml|feature|json|sh|ps1|cmd|toml|conf|env)$/;
const isRuntimeOutput = (path: string): boolean => path.startsWith('target/') || path.includes('/target/') || path.startsWith('.allure');

// Each test generates whole projects (several per test here); under the parallel full suite that can pass 5 s.
describe('Learning step (plan 5d)', { timeout: 60_000 }, () => {
  it('is the last optional single-select step with an English and a Ukrainian tutorial, none chosen by default', () => {
    const steps = [...catalog.steps].sort((a, b) => a.order - b.order);
    expect(steps.at(-1)).toMatchObject({ id: 'learning', select: 'single', required: false });
    expect(catalog.options.filter((o) => o.step === 'learning').map((o) => o.id)).toEqual(['tutorial-en', 'tutorial-uk']);
    expect(defaultSelection(catalog, project).choices['learning'] ?? []).toEqual([]);
  });

  it('every step explains itself for beginners in both languages (learn)', () => {
    for (const step of catalog.steps) {
      expect(step.learn?.en.trim(), step.id).toBeTruthy();
      expect(step.learn?.uk.trim(), step.id).toBeTruthy();
      expect(step.learn?.uk, step.id).toMatch(/[А-Яа-яІіЇїЄєҐґ]/);
    }
  });

  it('without it there is no TUTORIAL.md and the README does not mention it', () => {
    for (const setup of Object.values(SETUPS)) {
      const tree = treeOf(setup);
      expect(tree.has('TUTORIAL.md')).toBe(false);
      expect(text(tree, 'README.md')).not.toContain('TUTORIAL');
    }
  });

  it('with it the README points to TUTORIAL.md, and no other file changes', () => {
    const off = treeOf({ choices: {} });
    const { tree } = tutorialOf({ choices: {} }, 'uk');
    expect(text(tree, 'README.md')).toContain('[TUTORIAL.md](TUTORIAL.md)');
    const changed = [...tree.keys()].filter((path) => {
      const before = off.get(path)?.content;
      return before === undefined || before !== tree.get(path)!.content;
    });
    expect(changed.sort()).toEqual(['README.md', 'TUTORIAL.md', 'framework-builder.json']);
    expect([...off.keys()].filter((path) => !tree.has(path))).toEqual([]);
  });
});

describe.each(Object.entries(SETUPS))('TUTORIAL.md: %s', { timeout: 60_000 }, (_, setup) => {
  it.each(LANGS)('%s: is fully rendered, names every chosen tool and has no broken text', (lang) => {
    const { tree, tutorial } = tutorialOf(setup, lang);
    expect(tutorial).not.toMatch(/\{\{|\}\}|\?\?\?|\uFFFD/);
    expect(tutorial).not.toMatch(/\n{3,}/);
    if (lang === 'uk') expect(tutorial.match(/[\u0400-\u04FF]/g)?.length ?? 0).toBeGreaterThan(2000);
    const resolved = resolve(catalog, selectionOf({ ...setup, choices: { ...setup.choices, learning: [`tutorial-${lang}`] } }));
    for (const { option } of resolved.options) {
      if (option.step === 'learning') continue;
      expect(tutorial, option.id).toContain(option.name);
    }
    expect(tree.has('TUTORIAL.md')).toBe(true);
  });

  it.each(LANGS)('%s: every path and file name it mentions exists in the generated project', (lang) => {
    const { tree, tutorial } = tutorialOf(setup, lang);
    const paths = [...tree.keys()];
    const created = new Set(solutions(tutorial).map((s) => s.path));
    const mentioned = inlineCode(tutorial).filter((t) => PATH_LIKE.test(t) && (t.includes('/') || FILE_EXTENSION.test(t)));
    expect(mentioned.length).toBeGreaterThan(5);
    for (const token of mentioned) {
      if (isRuntimeOutput(token) || created.has(token)) continue;
      const found = token.endsWith('/')
        ? paths.some((p) => p.startsWith(token))
        : token.includes('/')
          ? tree.has(token) || paths.some((p) => p.startsWith(`${token}/`))
          : paths.some((p) => p === token || p.endsWith(`/${token}`));
      expect(found, `${lang}: \`${token}\``).toBe(true);
    }
  });

  it.each(LANGS)('%s: every command runs a wrapper, profile and test class that exist', (lang) => {
    const { tree, tutorial } = tutorialOf(setup, lang);
    const rootPom = text(tree, 'pom.xml');
    const classes = new Set(
      [...[...tree.keys()], ...solutions(tutorial).map((s) => s.path)]
        .filter((p) => p.endsWith('.java'))
        .map((p) => p.slice(p.lastIndexOf('/') + 1, -'.java'.length)),
    );
    const commands = fences(tutorial).flatMap((f) => f.split('\n')).filter((l) => /^(\.\/mvnw|\.\\mvnw\.cmd) /.test(l));
    expect(commands.length).toBeGreaterThan(1);
    for (const command of commands) {
      expect(tree.has(command.startsWith('./') ? 'mvnw' : 'mvnw.cmd')).toBe(true);
      for (const [, profile] of command.matchAll(/ -P(\w+)/g)) expect(rootPom, command).toContain(`<id>${profile}</id>`);
      for (const [, name] of command.matchAll(/ -Dtest=(\w+)/g)) expect(classes.has(name!), command).toBe(true);
      for (const [, env] of command.matchAll(/ -Denv=(\w+)/g)) expect(project.environments).toContain(env);
      for (const [, dir] of command.matchAll(/ -pl (\S+)/g)) expect(tree.has(`${dir}/pom.xml`), command).toBe(true);
    }
  });

  it.each(LANGS)('%s: every exercise solution compiles against classes that exist', (lang) => {
    const { tree, tutorial } = tutorialOf(setup, lang);
    const paths = [...tree.keys()];
    const own = solutions(tutorial);
    const created = new Set(own.map((s) => s.path));
    expect(own.length).toBeGreaterThan(0);
    for (const { path, body } of own) {
      expect(tree.has(path), `${path} must be new`).toBe(false);
      if (path.endsWith('.feature')) {
        const features = path.slice(0, path.indexOf('/features/') + '/features/'.length);
        expect(paths.some((p) => p.startsWith(features) && p.endsWith('.feature')), path).toBe(true);
        for (const step of body.split('\n').filter((l) => /^\s+(Given|When|Then|And) /.test(l))) {
          const phrase = step.trim();
          expect(paths.some((p) => p.startsWith(features) && text(tree, p).includes(phrase)), phrase).toBe(true);
        }
        continue;
      }
      const dir = path.slice(0, path.lastIndexOf('/'));
      expect(paths.some((p) => p.startsWith(`${dir}/`) && p.endsWith('.java')), `${path}: its package has generated classes`).toBe(true);
      const pkg = dir.replace(/^.*?src\/(?:main|test)\/java\//, '').replace(/\//g, '.');
      expect(body, path).toContain(`package ${pkg};`);
      const known = (fqcn: string): boolean => {
        const file = `${fqcn.replace(/\./g, '/')}.java`;
        return paths.some((p) => p.endsWith(`/java/${file}`)) || [...created].some((p) => p.endsWith(`/java/${file}`));
      };
      const imports = [...body.matchAll(/^import (?!static )([\w.]+);/gm)].map((m) => m[1]!);
      for (const fqcn of imports.filter((i) => i.startsWith(project.basePackage))) expect(known(fqcn), `${path}: ${fqcn}`).toBe(true);
      for (const [, parent] of body.matchAll(/ extends (\w+)/g)) {
        const imported = imports.find((i) => i.endsWith(`.${parent}`));
        expect(imported !== undefined || known(`${pkg}.${parent}`), `${path}: extends ${parent}`).toBe(true);
      }
    }
  });

  it('the English and the Ukrainian tutorial show the same code, paths and commands', () => {
    const en = tutorialOf(setup, 'en').tutorial;
    const uk = tutorialOf(setup, 'uk').tutorial;
    expect(fences(uk)).toEqual(fences(en));
    expect([...new Set(inlineCode(uk))].sort()).toEqual([...new Set(inlineCode(en))].sort());
  });
});

describe('TUTORIAL.md exercises', { timeout: 60_000 }, () => {
  const files = (setup: Setup): string[] => solutions(tutorialOf(setup, 'en').tutorial).map((s) => s.path);
  const T = 'src/test/java/com/example/demo/tests';
  const M = 'src/main/java/com/example/demo';

  it('a classic web and REST Assured project: a first test, a page object with its test and an API test', () => {
    expect(files({ choices: { web: ['selenium'] } })).toEqual([
      `${T}/MyFirstTest.java`,
      `${M}/ui/selenium/pages/HomePage.java`,
      `${T}/ui/selenium/MyFirstUiTest.java`,
      `${T}/api/MyFirstApiTest.java`,
    ]);
  });

  it('multi-module: each file goes to the module that owns its kind of code', () => {
    expect(files({ choices: { web: ['playwright'] }, structure: 'multi' })).toEqual([
      'tests/ui-tests/src/test/java/com/example/demo/tests/MyFirstTest.java',
      'framework/framework-ui/src/main/java/com/example/demo/ui/playwright/pages/HomePage.java',
      'tests/ui-tests/src/test/java/com/example/demo/tests/ui/playwright/MyFirstUiTest.java',
      'tests/api-tests/src/test/java/com/example/demo/tests/api/MyFirstApiTest.java',
    ]);
  });

  it('BDD: a first test and a first scenario built from existing steps', () => {
    expect(files({ choices: { approach: ['cucumber'] } })).toEqual([
      `${T}/MyFirstTest.java`,
      'src/test/resources/features/learning/my-first.feature',
    ]);
  });

  it('without the examples or without REST Assured: only what the project has classes for', () => {
    expect(files({ choices: {}, includeExamples: false })).toEqual([`${T}/MyFirstTest.java`]);
    expect(files({ choices: { web: [], api: ['retrofit'] } })).toEqual([`${T}/MyFirstTest.java`]);
  });

  it('the first test follows the runner: JUnit tags or TestNG groups', () => {
    const body = (runner: string) => solutions(tutorialOf({ choices: { runner: [runner] } }, 'en').tutorial)[0]!.body;
    expect(body('junit6')).toContain('@Tag("smoke")');
    expect(body('junit5')).toContain('import org.junit.jupiter.api.Test;');
    expect(body('testng')).toContain('@Test(groups = "smoke"');
  });
});
