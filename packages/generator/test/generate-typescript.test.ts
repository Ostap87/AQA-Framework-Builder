import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseSelectionDocument, resolve } from '@fb/engine';
import type { Catalog, ResolvedProject, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { readCombo } from '../../../harness/combo.mjs';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import { generateTypeScript, tsTemplateFlags } from '../src/typescript/generate-ts.ts';
import { buildPackageJson, packageScripts } from '../src/typescript/package-json.ts';
import { toZip } from '../src/zip.ts';

// Plan 7a, Task 3: the TypeScript generator, package.json and the core templates.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'typescript'));
const META = { generatorVersion: '0.1.0' };

let catalog: Catalog;
let defaults: Selection;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'typescript'));
  defaults = readCombo(join(ROOT, 'harness', 'combos', 'ts-defaults-node24-single.json')).selection as Selection;
});

const withChoices = (choices: Record<string, string[]>, project: Partial<Selection['project']> = {}): Selection => ({
  ...defaults,
  project: { ...defaults.project, ...project },
  choices: { ...defaults.choices, ...choices },
});
const resolveTs = (selection: Selection): ResolvedProject => resolve(catalog, selection);
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
const pkg = (selection: Selection): Record<string, unknown> => JSON.parse(buildPackageJson(resolveTs(selection)));

describe('buildPackageJson (plan 7a)', () => {
  it('writes the defaults project manifest: exact versions, sorted, 2 spaces and a trailing newline', () => {
    expect(buildPackageJson(resolveTs(defaults))).toBe(
      `${JSON.stringify(
        {
          name: 'ts-defaults-node24-single',
          version: '0.1.0',
          description: 'Catalog defaults on Node.js 24 in a single project',
          private: true,
          type: 'module',
          engines: { node: '>=24' },
          scripts: { test: 'playwright test', 'test:smoke': 'playwright test --grep @smoke', typecheck: 'tsc --noEmit' },
          dependencies: { dotenv: '18.0.10' },
          devDependencies: { '@playwright/test': '1.65.2', '@types/node': '24.19.5', typescript: '6.0.3' },
        },
        null,
        2,
      )}\n`,
    );
  });

  it('engines and @types/node follow the Node.js option', () => {
    const manifest = pkg(withChoices({ build: ['node-22'] }));
    expect(manifest['engines']).toEqual({ node: '>=22' });
    expect((manifest['devDependencies'] as Record<string, string>)['@types/node']).toBe('22.20.8');
  });

  it('takes option scripts from the catalog data, after the base scripts', () => {
    const selection = withChoices({ quality: ['eslint', 'prettier'], reports: ['allure-playwright', 'monocart-reporter'] });
    expect(packageScripts(resolveTs(selection))).toEqual({
      test: 'playwright test',
      'test:smoke': 'playwright test --grep @smoke',
      typecheck: 'tsc --noEmit',
      'report:allure': 'npx --yes allure@3.34.1 generate allure-results --output allure-report',
      lint: 'eslint .',
      format: 'prettier --write .',
      'format:check': 'prettier --check .',
    });
    const dev = Object.keys(pkg(selection)['devDependencies'] as Record<string, string>);
    expect(dev).toEqual([...dev].sort());
    expect(dev).toEqual(expect.arrayContaining(['eslint', '@eslint/js', 'typescript-eslint', 'prettier', 'monocart-reporter']));
  });

  it('every option script comes from a version variant (no script without data)', () => {
    const fromData = new Set(catalog.options.flatMap((o) => o.versions.flatMap((v) => Object.keys(v.scripts ?? {}))));
    expect([...fromData].sort()).toEqual(['format', 'format:check', 'lint', 'report:allure']);
  });

  it('puts runtime libraries into dependencies, sorted by name', () => {
    const manifest = pkg(withChoices({ api: ['playwright-request', 'axios'], assertions: ['zod', 'ajv'], data: ['faker'], logging: ['pino'] }));
    expect(manifest['dependencies']).toEqual({
      '@faker-js/faker': '10.6.0',
      ajv: '8.20.0',
      axios: '1.22.0',
      dotenv: '18.0.10',
      pino: '10.4.0',
      zod: '4.6.7',
    });
    expect(Object.keys(manifest['dependencies'] as object)).toEqual(Object.keys(manifest['dependencies'] as object).sort());
  });

  it('without example tests, test and test:smoke pass with no tests', () => {
    const scripts = pkg({ ...defaults, project: { ...defaults.project, includeExamples: false } })['scripts'];
    expect(scripts).toMatchObject({
      test: 'playwright test --pass-with-no-tests',
      'test:smoke': 'playwright test --grep @smoke --pass-with-no-tests',
    });
  });

  it('merges one package named by two options with the same version, and throws on two versions', () => {
    const resolved = resolveTs(withChoices({ assertions: ['zod'] }));
    const zod = resolved.options.find((o) => o.option.id === 'zod')!;
    const same: ResolvedProject = {
      ...resolved,
      options: [...resolved.options, { ...zod, variant: { ...zod.variant, packages: [{ name: 'zod', version: '4.6.7', dev: true }] } }],
    };
    expect((JSON.parse(buildPackageJson(same)) as { dependencies: Record<string, string> }).dependencies['zod']).toBe('4.6.7');
    const other: ResolvedProject = {
      ...resolved,
      options: [...resolved.options, { ...zod, variant: { ...zod.variant, packages: [{ name: 'zod', version: '3.0.0' }] } }],
    };
    expect(() => buildPackageJson(other)).toThrow(/"zod" has two versions: 4\.6\.7 .* and 3\.0\.0/);
  });

  it('throws when two options define the same script', () => {
    const resolved = resolveTs(withChoices({ quality: ['eslint'] }));
    const eslint = resolved.options.find((o) => o.option.id === 'eslint')!;
    const twice: ResolvedProject = {
      ...resolved,
      options: [...resolved.options, { ...eslint, variant: { ...eslint.variant, packages: [], scripts: { lint: 'x' } } }],
    };
    expect(() => buildPackageJson(twice)).toThrow(/npm script "lint"/);
    const base: ResolvedProject = {
      ...resolved,
      options: [...resolved.options, { ...eslint, variant: { ...eslint.variant, packages: [], scripts: { test: 'x' } } }],
    };
    expect(() => buildPackageJson(base)).toThrow(/npm script "test" is defined by both the generator/);
  });
});

describe('TypeScript template flags (plan 7a)', () => {
  it('are exactly the option ids, their camelCase aliases and the steps with an option', () => {
    const resolved = resolveTs(withChoices({ reports: ['allure-playwright'] }));
    const expected = new Set<string>();
    for (const { option } of resolved.options) {
      expected.add(option.id);
      expected.add(option.id.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase()));
      expected.add(option.step);
    }
    const flags = tsTemplateFlags(resolved);
    expect(new Set(Object.keys(flags))).toEqual(expected);
    expect(Object.values(flags).every((v) => v === true)).toBe(true);
    expect(flags).toMatchObject({ allurePlaywright: true, 'allure-playwright': true, reports: true, node24: true, web: true });
    expect(flags).not.toHaveProperty('logging');
  });
});

describe('generateTypeScript (plan 7a)', () => {
  it('generates the file list of ts-defaults-node24-single', () => {
    const tree = generate(resolveTs(defaults), TEMPLATES, META);
    expect([...tree.keys()]).toEqual([
      'package.json',
      '.editorconfig',
      '.env.example',
      '.env.dev',
      '.env.stage',
      '.gitattributes',
      '.gitignore',
      '.nvmrc',
      'README.md',
      'demo-sut/index.html',
      'demo-sut/login.html',
      'demo-sut/server.mjs',
      'framework-builder.json',
      'init-git.ps1',
      'init-git.sh',
      'playwright.config.ts',
      'src/api/ApiClient.ts',
      'src/api/UsersApi.ts',
      'src/config/env.ts',
      'src/fixtures.ts',
      'src/pages/BasePage.ts',
      'src/pages/HomePage.ts',
      'src/pages/LoginPage.ts',
      'tests/api/users.spec.ts',
      'tests/config.spec.ts',
      'tests/web/login.spec.ts',
      'tsconfig.json',
      '.github/CODEOWNERS',
      '.github/pull_request_template.md',
      '.github/workflows/tests.yml',
    ]);
    expect(tree.get('init-git.sh')?.mode).toBe(0o755);
    expect(tree.get('README.md')?.mode).toBeUndefined();
    for (const [path, file] of tree) expect(String(file.content), path).not.toMatch(/\r|(?<!\$)\{\{|\?\?\?/);
  });

  it('without example tests writes no demo app, page examples or specs', () => {
    const tree = generate(resolveTs({ ...defaults, project: { ...defaults.project, includeExamples: false } }), TEMPLATES, META);
    const paths = [...tree.keys()];
    expect(paths.filter((p) => p.startsWith('demo-sut/') || p.startsWith('tests/'))).toEqual([]);
    expect(paths).toEqual(expect.arrayContaining(['src/config/env.ts', 'src/pages/BasePage.ts', 'src/api/ApiClient.ts']));
    expect(paths).not.toContain('src/pages/LoginPage.ts');
    expect(text(tree, 'playwright.config.ts')).not.toContain('webServer');
    expect(text(tree, 'README.md')).toContain('--pass-with-no-tests');
  });

  it('writes page objects and API code only for the chosen web and API options', () => {
    const tree = generate(resolveTs(withChoices({ web: [], api: [] })), TEMPLATES, META);
    const paths = [...tree.keys()];
    expect(paths.filter((p) => p.startsWith('src/pages/') || p.startsWith('src/api/') || p.startsWith('tests/web') || p.startsWith('tests/api'))).toEqual([]);
    expect(paths).not.toContain('src/fixtures.ts');
    expect(paths).toContain('tests/config.spec.ts');
  });

  it('wires reporters of the chosen report options into playwright.config.ts', () => {
    const plain = text(generate(resolveTs(defaults), TEMPLATES, META), 'playwright.config.ts');
    expect(plain).not.toMatch(/allure|monocart/);
    const config = text(
      generate(resolveTs(withChoices({ reports: ['allure-playwright', 'monocart-reporter'] })), TEMPLATES, META),
      'playwright.config.ts',
    );
    expect(config).toContain("['allure-playwright', { resultsDir: 'allure-results' }]");
    expect(config).toContain("['monocart-reporter', { name: 'TS Defaults Node24 Single', outputFile: 'monocart-report/index.html' }]");
  });

  it('writes one .env file per environment only with dotenv, and .nvmrc with the Node.js major', () => {
    const tree = generate(resolveTs(defaults), TEMPLATES, META);
    expect(text(tree, '.env.stage')).toContain('BASE_URL=https://stage.example.com');
    expect(text(tree, '.nvmrc')).toBe('24\n');
    expect(text(tree, 'src/config/env.ts')).toContain("export const ENVIRONMENTS = ['dev', 'stage'] as const;");
    const plain = generate(resolveTs(withChoices({ config: [], build: ['node-22'] })), TEMPLATES, META);
    expect([...plain.keys()].filter((p) => p.startsWith('.env'))).toEqual(['.env.example']);
    expect(text(plain, 'src/config/env.ts')).not.toContain('dotenv');
    expect(text(plain, '.nvmrc')).toBe('22\n');
  });

  it('framework-builder.json records the language and the canonical selection', () => {
    const tree = generate(resolveTs(defaults), TEMPLATES, META);
    const stamp = JSON.parse(text(tree, 'framework-builder.json')) as Record<string, unknown>;
    expect(Object.keys(stamp)).toEqual(['generatorVersion', 'catalogVersion', 'language', 'selection']);
    expect(stamp['language']).toBe('typescript');
    expect(Object.keys(stamp['selection'] as object)).toEqual(['language', 'project', 'structure', 'choices']);
    const parsed = parseSelectionDocument(text(tree, 'framework-builder.json'));
    expect(parsed.ok && parsed.selection.language).toBe('typescript');
  });

  it('is deterministic: the same files and the same ZIP bytes', async () => {
    const a = generate(resolveTs(defaults), TEMPLATES, META);
    const b = generateTypeScript(resolveTs(structuredClone(defaults)), TEMPLATES, META);
    expect([...b.keys()]).toEqual([...a.keys()]);
    for (const path of a.keys()) expect(text(b, path), path).toBe(text(a, path));
    expect(await toZip(b, 'demo')).toEqual(await toZip(a, 'demo'));
  });

  it('throws on a missing template folder and on a template that produces package.json', () => {
    const resolved = resolveTs(defaults);
    const missing: ResolvedProject = {
      ...resolved,
      options: resolved.options.map((o) => (o.option.id === 'dotenv' ? { ...o, option: { ...o.option, templates: ['no-such'] } } : o)),
    };
    expect(() => generateTypeScript(missing, TEMPLATES, META)).toThrow('Template folder "no-such" required by option "dotenv"');
    const sneaky = {
      list: (folder: string) => (folder === 'core' ? ['core/package.json'] : TEMPLATES.list(folder)),
      read: () => '{}',
    };
    expect(() => generateTypeScript(resolved, sneaky, META)).toThrow(/package\.json, which is built/);
  });
});
