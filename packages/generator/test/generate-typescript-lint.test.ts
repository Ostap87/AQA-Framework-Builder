import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { evaluate, resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { coreSelection, readCombo } from '../../../harness/combo.mjs';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import { printJson } from '../src/typescript/knip-json.ts';

// Plan 7f1d2: strict type-checked ESLint rules, Biome, Knip and Husky + lint-staged for TypeScript projects.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'typescript'));
const META = { generatorVersion: '0.1.0' };

let catalog: Catalog;
let defaults: Selection;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'typescript'));
  defaults = coreSelection(readCombo(join(ROOT, 'harness', 'combos', 'ts-defaults-node24-single.json')).selection as Selection);
});

const withChoices = (choices: Record<string, string[]>, structure: Selection['structure'] = 'single'): Selection => ({
  ...defaults,
  structure,
  choices: { ...defaults.choices, ...choices },
});
const gen = (choices: Record<string, string[]>, structure: Selection['structure'] = 'single'): FileTree =>
  generate(resolve(catalog, withChoices(choices, structure)), TEMPLATES, META);
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}; have:\n${[...tree.keys()].join('\n')}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
const state = (choices: Record<string, string[]>, id: string): string | undefined =>
  evaluate(catalog, withChoices(choices))[id]?.state;

describe('strict type-checked ESLint rules (plan 7f1d2)', () => {
  it('needs ESLint and adds no package or script of its own', () => {
    expect(state({ quality: [] }, 'eslint-strict')).toBe('disabled');
    expect(state({ quality: ['eslint'] }, 'eslint-strict')).not.toBe('disabled');
    expect(text(gen({ quality: ['eslint', 'eslint-strict'] }), 'package.json')).toBe(
      text(gen({ quality: ['eslint'] }), 'package.json'),
    );
  });

  it('switches typescript-eslint to strictTypeChecked through the project service; JavaScript files stay untyped', () => {
    const strict = text(gen({ quality: ['eslint', 'eslint-strict'] }), 'eslint.config.mjs');
    expect(strict).toContain('tseslint.configs.strictTypeChecked,');
    expect(strict).not.toContain('tseslint.configs.recommended');
    expect(strict).toContain('parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname }');
    expect(strict).toContain("'@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }]");
    expect(strict).toMatch(/files: \['\*\*\/\*\.mjs', '\*\*\/\*\.js', '\*\*\/\*\.cjs'\], extends: \[tseslint\.configs\.disableTypeChecked\]/);
    // The rule tuning comes before the block that switches the type-aware rules off for JavaScript.
    expect(strict.indexOf('restrict-template-expressions')).toBeLessThan(strict.indexOf('disableTypeChecked'));
    expect(text(gen({ quality: ['eslint', 'eslint-strict'] }), 'README.md')).toContain('strict type-checked rules');

    const plain = gen({ quality: ['eslint'] });
    expect(text(plain, 'eslint.config.mjs')).toContain('tseslint.configs.recommended,');
    expect(text(plain, 'eslint.config.mjs')).not.toMatch(/strictTypeChecked|projectService/);
    expect(text(plain, 'README.md')).not.toContain('strict type-checked');
  });
});

describe('Biome (plan 7f1d2)', () => {
  it('replaces ESLint and Prettier: it conflicts with both and gives the same lint and format scripts', () => {
    expect(state({ quality: ['eslint'] }, 'biome')).toBe('disabled');
    expect(state({ quality: ['prettier'] }, 'biome')).toBe('disabled');
    expect(state({ quality: ['biome'] }, 'eslint')).toBe('disabled');
    const manifest = JSON.parse(text(gen({ quality: ['biome'] }), 'package.json')) as Record<string, Record<string, string>>;
    expect(manifest['devDependencies']).toMatchObject({ '@biomejs/biome': '2.6.11' });
    expect(manifest['scripts']).toMatchObject({
      lint: 'biome lint .',
      format: 'biome format --write .',
      'format:check': 'biome format .',
    });
  });

  it('biome.json formats like the Prettier option and skips the lock file, the reports and the generated files', () => {
    const tree = gen({ quality: ['biome'], buildtool: ['pnpm'], api: ['playwright-request', 'openapi'] });
    expect(tree.has('.prettierrc.json') || tree.has('eslint.config.mjs')).toBe(false);
    expect(text(tree, 'biome.json').endsWith('}\n')).toBe(true);
    const config = JSON.parse(text(tree, 'biome.json')) as Record<string, any>;
    expect(config['$schema']).toBe('https://biomejs.dev/schemas/2.6.11/schema.json');
    expect(config['formatter']).toEqual({ indentStyle: 'space', indentWidth: 2, lineWidth: 120, lineEnding: 'lf' });
    expect(config['javascript']['formatter']).toMatchObject({ quoteStyle: 'single', trailingCommas: 'all' });
    expect(config['linter']).toEqual({ enabled: true, rules: { complexity: { useLiteralKeys: 'off' } } });
    const includes = config['files']['includes'] as string[];
    expect(includes[0]).toBe('**');
    expect(includes).toEqual(
      expect.arrayContaining(['!**/pnpm-lock.yaml', '!**/playwright-report', '!**/framework-builder.json', '!**/*.md']),
    );
    expect(includes).toContain('!**/src/api/openapi/schema.d.ts');
    expect(includes.filter((glob) => glob.endsWith('/'))).toEqual([]);

    const multi = gen({ quality: ['biome'], db: ['postgresql', 'drizzle'] }, 'multi');
    const multiIncludes = (JSON.parse(text(multi, 'biome.json')) as Record<string, any>)['files']['includes'] as string[];
    expect(multiIncludes).toContain('!**/package-lock.json');
    expect(multiIncludes.find((glob) => glob.includes('drizzle/migrations'))).toMatch(/^!\*\*\/framework\/[^/]+\/src\/db\/drizzle\/migrations$/);
  });

  it('the CI, the pull request checklist and AGENTS.md run its lint and format check; the fixture gets a biome-ignore', () => {
    const tree = gen({ quality: ['biome'], vcs: ['github'], ci: ['github-actions'], logging: ['pino'], patterns: ['agents-md'] });
    for (const file of ['.github/workflows/tests.yml', '.github/pull_request_template.md', 'AGENTS.md']) {
      expect(text(tree, file), file).toContain('npm run lint');
      expect(text(tree, file), file).toContain('npm run format:check');
    }
    expect(text(tree, 'src/fixtures.ts')).toContain('// biome-ignore lint/correctness/noEmptyPattern:');
    expect(text(tree, 'src/fixtures.ts')).not.toContain('eslint-disable');
    expect(text(tree, 'README.md')).toContain('- **Biome** (`biome.json`)');
  });
});
describe('Knip (plan 7f1d2)', () => {
  it('prints JSON as Prettier and Biome do: objects expanded, an array on one line while the line fits 120 columns', () => {
    const fits = Array.from({ length: 5 }, (_, i) => `package-${i}`);
    const long = Array.from({ length: 12 }, (_, i) => `@scope/package-number-${i}`);
    expect(printJson({ a: fits, b: {}, c: true, d: { e: long } })).toBe(
      [
        '{',
        `  "a": [${fits.map((item) => JSON.stringify(item)).join(', ')}],`,
        '  "b": {},',
        '  "c": true,',
        '  "d": {',
        '    "e": [',
        ...long.map((item, i) => `      ${JSON.stringify(item)}${i < long.length - 1 ? ',' : ''}`),
        '    ]',
        '  }',
        '}',
        '',
      ].join('\n'),
    );
    const edge = 'x'.repeat(120 - '  "k": [""]'.length);
    expect(printJson({ k: [edge] }).split('\n')[1]).toHaveLength(120);
    expect(printJson({ k: [`${edge}x`] }).split('\n')).toHaveLength(6);
  });

  it('adds the knip script, the package and a knip.json with the entry files of a single project', () => {
    const tree = gen({ quality: ['eslint', 'prettier', 'knip'] });
    const manifest = JSON.parse(text(tree, 'package.json')) as Record<string, Record<string, string>>;
    expect(manifest['devDependencies']).toMatchObject({ knip: '6.55.0' });
    expect(manifest['scripts']?.['knip']).toBe('knip --no-config-hints');
    expect(JSON.parse(text(tree, 'knip.json'))).toEqual({
      $schema: 'https://unpkg.com/knip@6/schema.json',
      entry: ['src/**/*.ts'],
      ignoreExportsUsedInFile: true,
    });
    expect(gen({ quality: ['eslint'] }).has('knip.json')).toBe(false);
  });

  it('lists the workspaces, the Allure config, the Prisma config and the packages loaded by name', () => {
    const tree = gen(
      { quality: ['knip'], reports: ['allure-playwright', 'reportportal'], db: ['sqlite', 'prisma'] },
      'multi',
    );
    const config = JSON.parse(text(tree, 'knip.json')) as Record<string, any>;
    const workspaces = config['workspaces'] as Record<string, any>;
    expect(workspaces['.']).toEqual({ entry: ['allurerc.mjs'] });
    const withSources = Object.keys(workspaces).filter((dir) => dir !== '.');
    expect(withSources.length).toBeGreaterThan(0);
    for (const dir of withSources) {
      expect([...tree.keys()].some((path) => path.startsWith(`${dir}/src/`)), dir).toBe(true);
      expect(workspaces[dir]['entry']).toEqual(['src/**/*.ts']);
    }
    const prismaDirs = withSources.filter((dir) => workspaces[dir]['prisma'] !== undefined);
    expect(prismaDirs).toHaveLength(1);
    expect([...tree.keys()].some((path) => path.startsWith(`${prismaDirs[0]}/src/db/prisma/`) && path.endsWith('.config.ts'))).toBe(true);
    const names = [...tree.keys()]
      .filter((path) => path.endsWith('/package.json'))
      .map((path) => (JSON.parse(text(tree, path)) as { name: string }).name);
    expect(config['ignoreDependencies']).toEqual(
      [...names, 'better-sqlite3', '@types/better-sqlite3', '@reportportal/agent-js-playwright'].sort((a, b) => (a < b ? -1 : 1)),
    );
    expect(config['rules']).toBeUndefined();
  });

  it('Vitest and Jest: the demo SUT is a root entry, jest-junit is loaded by name and ESLint has no Playwright plugin', () => {
    const runner = (id: string): Record<string, string[]> => ({
      runner: [id],
      web: [],
      browsers: [],
      api: ['fetch'],
      reporting: [],
      quality: ['eslint', 'knip'],
    });
    for (const id of ['vitest', 'jest']) {
      const single = gen(runner(id));
      const config = JSON.parse(text(single, 'knip.json')) as Record<string, any>;
      expect(config['entry'], id).toEqual(['src/**/*.ts', 'demo-sut/server.mjs']);
      expect(text(single, 'package.json'), id).not.toContain('eslint-plugin-playwright');
      expect(text(single, 'eslint.config.mjs'), id).not.toContain('eslint-plugin-playwright');
      const multi = JSON.parse(text(gen(runner(id), 'multi'), 'knip.json')) as Record<string, any>;
      expect(multi['workspaces']['.'], id).toEqual({ entry: ['demo-sut/server.mjs'] });
    }
    expect(JSON.parse(text(gen(runner('jest')), 'knip.json'))['ignoreDependencies']).toContain('jest-junit');
    expect(text(gen({ quality: ['eslint'] }), 'package.json')).toContain('eslint-plugin-playwright');
  });

  it('external tools: k6 and Gatling scenarios are entries, their CLIs are ignored; Azure Playwright turns the plugin off', () => {
    const choices = {
      quality: ['knip'],
      nonfunctional: ['k6', 'gatling-js', 'artillery'],
      infrastructure: ['sauce-labs-web', 'azure-playwright'],
      reports: ['allure-playwright', 'monocart-reporter'],
    };
    const single = gen(choices);
    expect(single.has('tests/nonfunctional/k6/demoSut.k6.ts')).toBe(true);
    expect(single.has('tests/nonfunctional/gatling/demoSut.gatling.ts')).toBe(true);
    const config = JSON.parse(text(single, 'knip.json')) as Record<string, any>;
    expect(config['entry']).toEqual([
      'src/**/*.ts',
      'allurerc.mjs',
      'playwright.config.ts',
      'playwright.service.config.ts',
      'demo-sut/server.mjs',
      'tests/**/*.spec.ts',
      'tests/nonfunctional/gatling/*.gatling.ts',
      'tests/nonfunctional/k6/*.k6.ts',
    ]);
    expect(config['ignoreBinaries']).toEqual(['saucectl']);
    // The CLIs the launchers start, the modules of the k6 binary and the reporters named in playwright.config.ts.
    expect(config['ignoreDependencies']).toEqual(['@gatling.io/cli', 'allure-playwright', 'artillery', 'k6', 'monocart-reporter']);
    expect(config['playwright']).toBe(false);

    const multi = gen(choices, 'multi');
    const workspaces = JSON.parse(text(multi, 'knip.json'))['workspaces'] as Record<string, { entry?: string[] }>;
    expect(workspaces['.']?.entry).toEqual(['allurerc.mjs', 'playwright.config.ts', 'playwright.service.config.ts', 'demo-sut/server.mjs']);
    const nonfunctional = Object.keys(workspaces).find((dir) => multi.has(`${dir}/k6/demoSut.k6.ts`));
    expect(multi.has(`${nonfunctional}/gatling/demoSut.gatling.ts`)).toBe(true);
    expect(workspaces[nonfunctional!]?.entry).toEqual(['**/*.spec.ts', 'gatling/*.gatling.ts', 'k6/*.k6.ts']);
    for (const path of [...multi.keys()].filter((p) => p.endsWith('.spec.ts'))) {
      const dir = Object.keys(workspaces).find((d) => d !== '.' && path.startsWith(`${d}/`));
      expect(dir, path).toBeDefined();
      expect(workspaces[dir!]?.entry, path).toContain('**/*.spec.ts');
    }

    // Without Azure Playwright Workspaces the Playwright plugin stays on and finds the tests and the web server itself.
    const k6Only = JSON.parse(text(gen({ quality: ['knip'], nonfunctional: ['k6'] }), 'knip.json')) as Record<string, any>;
    expect(k6Only).toEqual({
      $schema: 'https://unpkg.com/knip@6/schema.json',
      entry: ['src/**/*.ts', 'tests/nonfunctional/k6/*.k6.ts'],
      ignoreDependencies: ['k6'],
      ignoreExportsUsedInFile: true,
    });
  });

  it('only warns about unused dependencies without the example tests', () => {
    const resolved = resolve(catalog, { ...withChoices({ quality: ['knip'] }), project: { ...defaults.project, includeExamples: false } });
    const config = JSON.parse(text(generate(resolved, TEMPLATES, META), 'knip.json')) as Record<string, unknown>;
    expect(config['rules']).toEqual({ dependencies: 'warn', devDependencies: 'warn' });
  });

  it('the CI, the pull request checklist, AGENTS.md and the README run it; without Knip they do not mention it', () => {
    const tree = gen({ quality: ['eslint', 'prettier', 'knip'], vcs: ['github'], ci: ['github-actions'], patterns: ['agents-md'] });
    for (const file of ['.github/workflows/tests.yml', '.github/pull_request_template.md', 'AGENTS.md', 'README.md']) {
      expect(text(tree, file), file).toContain('npm run knip');
    }
    expect(text(tree, '.github/workflows/tests.yml')).toMatch(/format check, Knip and the smoke suite/);
    const without = gen({ quality: ['eslint', 'prettier'], vcs: ['github'], ci: ['github-actions'], patterns: ['agents-md'] });
    for (const file of ['.github/workflows/tests.yml', '.github/pull_request_template.md', 'AGENTS.md', 'README.md']) {
      expect(text(without, file), file).not.toMatch(/knip/i);
    }
  });
});

describe('Husky + lint-staged (plan 7f1d2)', () => {
  const manifestOf = (tree: FileTree): Record<string, Record<string, string>> =>
    JSON.parse(text(tree, 'package.json')) as Record<string, Record<string, string>>;

  it('needs a linter or a formatter; lint-staged 16 on Node.js 22, where lint-staged 17 may not run', () => {
    expect(state({ quality: [] }, 'husky')).toBe('disabled');
    for (const tool of ['eslint', 'prettier', 'biome']) expect(state({ quality: [tool] }, 'husky'), tool).not.toBe('disabled');
    expect(manifestOf(gen({ quality: ['prettier', 'husky'] }))['devDependencies']).toMatchObject({ husky: '9.1.7', 'lint-staged': '17.7.0' });
    expect(manifestOf(gen({ quality: ['prettier', 'husky'], build: ['node-22'] }))['devDependencies']).toMatchObject({
      husky: '9.1.7',
      'lint-staged': '16.4.0',
    });
  });

  it('installs the hook from prepare; Yarn runs no prepare, so there it runs in postinstall, after the Prisma client', () => {
    expect(manifestOf(gen({ quality: ['prettier', 'husky'] }))['scripts']).toMatchObject({ prepare: 'husky' });
    expect(manifestOf(gen({ quality: ['prettier', 'husky'], buildtool: ['pnpm'] }))['scripts']).toMatchObject({ prepare: 'husky' });
    const yarn = manifestOf(gen({ quality: ['prettier', 'husky'], buildtool: ['yarn'] }))['scripts']!;
    expect(yarn['postinstall']).toBe('husky');
    expect(yarn['prepare']).toBeUndefined();
    const prisma = manifestOf(gen({ quality: ['prettier', 'husky'], buildtool: ['yarn'], db: ['sqlite', 'prisma'] }))['scripts']!;
    expect(prisma['postinstall']).toBe('node src/db/prisma/generate.mjs && husky');
    expect(manifestOf(gen({ quality: ['prettier'], buildtool: ['yarn'] }))['scripts']!['postinstall']).toBeUndefined();
  });

  it('lint-staged runs the chosen tools on the staged files, never two globs on one file', () => {
    const config = (quality: string[]): unknown => JSON.parse(text(gen({ quality: [...quality, 'husky'] }), '.lintstagedrc.json'));
    expect(config(['eslint', 'prettier'])).toEqual({
      '*.{ts,mts,cts,js,mjs,cjs}': ['eslint --fix --no-warn-ignored', 'prettier --write'],
      '*.{json,md,yml,yaml,graphql,gql,html,css}': 'prettier --write --ignore-unknown',
    });
    expect(config(['eslint', 'eslint-strict'])).toEqual({ '*.{ts,mts,cts,js,mjs,cjs}': 'eslint --fix --no-warn-ignored' });
    expect(config(['prettier'])).toEqual({ '*': 'prettier --write --ignore-unknown' });
    expect(config(['biome'])).toEqual({ '*': 'biome check --write --no-errors-on-unmatched --files-ignore-unknown=true' });
    const tree = gen({ quality: ['eslint', 'prettier', 'husky'] });
    expect(text(tree, '.lintstagedrc.json')).toBe(printJson(JSON.parse(text(tree, '.lintstagedrc.json'))));
  });

  it('the hook runs the gitleaks scan first; init-git turns Husky on instead of pointing Git at .githooks', () => {
    const tree = gen({ quality: ['prettier', 'husky', 'gitleaks'] });
    const hook = text(tree, '.husky/pre-commit');
    expect(hook.trimEnd().split('\n').filter((line) => !line.startsWith('#'))).toEqual(['sh .githooks/pre-commit', 'lint-staged']);
    expect(text(tree, '.githooks/pre-commit')).toContain('Husky runs it first in .husky/pre-commit.');
    for (const script of ['init-git.sh', 'init-git.ps1']) {
      expect(text(tree, script), script).toContain('node node_modules/husky/bin.js');
      expect(text(tree, script), script).toContain("run 'npm install' to turn on the Husky pre-commit hook");
      expect(text(tree, script), script).not.toContain('core.hooksPath .githooks');
    }
    expect(text(tree, 'README.md')).toContain('- **Husky + lint-staged** (`.husky/pre-commit`, `.lintstagedrc.json`)');
    expect(text(tree, 'README.md')).toContain('Husky runs `.githooks/pre-commit` first');
    expect(text(tree, 'README.md')).not.toContain('git config core.hooksPath .githooks');

    const alone = text(gen({ quality: ['biome', 'husky'] }), '.husky/pre-commit');
    expect(alone.trimEnd().split('\n').filter((line) => !line.startsWith('#'))).toEqual(['lint-staged']);
    const leaksOnly = gen({ quality: ['gitleaks'] });
    expect(text(leaksOnly, 'init-git.sh')).toContain('git config core.hooksPath .githooks');
    expect(text(leaksOnly, '.githooks/pre-commit')).not.toMatch(/husky/i);
    expect([...leaksOnly.keys()].some((path) => path.startsWith('.husky/') || path === '.lintstagedrc.json')).toBe(false);
  });

  it('README and AGENTS.md describe the hook; the Yarn README names postinstall', () => {
    const tree = gen({ quality: ['eslint', 'prettier', 'husky'], patterns: ['agents-md'] });
    expect(text(tree, 'README.md')).toMatch(/lint-staged runs `eslint --fix` and `prettier --write` on the staged files only/);
    expect(text(tree, 'README.md')).toContain('the `prepare` script runs `husky`');
    expect(text(tree, 'AGENTS.md')).toContain('A pre-commit hook (Husky + lint-staged)');
    expect(text(gen({ quality: ['prettier', 'husky'], buildtool: ['yarn'] }), 'README.md')).toContain('the `postinstall` script runs `husky`');
  });
});