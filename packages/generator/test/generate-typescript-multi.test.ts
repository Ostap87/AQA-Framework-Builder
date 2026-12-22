import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { resolve } from '@fb/engine';
import type { Catalog, ResolvedProject, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { coreSelection, readCombo } from '../../../harness/combo.mjs';
import type { FileTree } from '../src/generate.ts';
import { generateTypeScript } from '../src/typescript/generate-ts.ts';
import { tsLayoutOf } from '../src/typescript/layout.ts';

// Plan 7b2: the multi-module (workspaces) layout of a TypeScript project.

const ROOT = join(import.meta.dirname, '..', '..', '..');

let catalog: Catalog;
let defaults: Selection;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'typescript'));
  defaults = coreSelection(readCombo(join(ROOT, 'harness', 'combos', 'ts-defaults-node24-single.json')).selection as Selection);
});

const multi = (choices: Record<string, string[]> = {}, moduleRenames?: Record<string, string>): Selection => ({
  ...defaults,
  structure: 'multi',
  choices: { ...defaults.choices, ...choices },
  ...(moduleRenames === undefined ? {} : { moduleRenames }),
});
const resolveTs = (selection: Selection): ResolvedProject => resolve(catalog, selection);
const layoutOf = (selection: Selection) => tsLayoutOf(resolveTs(selection));
const SCOPE = '@ts-defaults-node24-single';
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'typescript'));
const generateTs = (selection: Selection): FileTree =>
  generateTypeScript(resolveTs(selection), TEMPLATES, { generatorVersion: '0.1.0' });
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
const json = (tree: FileTree, path: string): Record<string, unknown> => JSON.parse(text(tree, path));

describe('TypeScript layout (plan 7b2)', () => {
  it('single: every path stays as it is and imports are relative', () => {
    const layout = layoutOf(defaults);
    expect(layout.multi).toBe(false);
    expect(layout.workspaces).toEqual([]);
    expect(layout.place('src/pages/LoginPage.ts')).toBe('src/pages/LoginPage.ts');
    expect(layout.specifier('tests/web/login.spec.ts', 'src/fixtures.ts')).toBe('../../src/fixtures.ts');
    expect(layout.specifier('src/api/ApiClient.ts', 'src/logging/logger.ts')).toBe('../logging/logger.ts');
    expect(layout.specifier('src/pages/HomePage.ts', 'src/pages/BasePage.ts')).toBe('./BasePage.ts');
    expect(layout.specifier('playwright.config.ts', 'src/config/env.ts')).toBe('./src/config/env.ts');
    expect(layout.upToRoot('src/config/env.ts')).toBe("'..', '..'");
    expect(layout.browserTestDirs).toEqual(['tests/web']);
    expect(layout.tsconfigInclude).toEqual(['playwright.config.ts', 'src/**/*.ts', 'tests/**/*.ts']);
  });

  it('multi with a web and an API tool: framework and test modules, the transitive dependencies of each', () => {
    const layout = layoutOf(multi());
    expect(layout.workspaces.map((w) => [w.dir, w.packageName, w.library, w.dependencies])).toEqual([
      ['framework/framework-core', `${SCOPE}/framework-core`, true, []],
      ['framework/framework-ui', `${SCOPE}/framework-ui`, true, [`${SCOPE}/framework-core`]],
      ['framework/framework-api', `${SCOPE}/framework-api`, true, [`${SCOPE}/framework-core`]],
      ['tests/ui-tests', `${SCOPE}/ui-tests`, false, [`${SCOPE}/framework-core`, `${SCOPE}/framework-ui`]],
      ['tests/api-tests', `${SCOPE}/api-tests`, false, [`${SCOPE}/framework-core`, `${SCOPE}/framework-api`]],
      [
        'tests/e2e-tests',
        `${SCOPE}/e2e-tests`,
        false,
        [`${SCOPE}/framework-core`, `${SCOPE}/framework-ui`, `${SCOPE}/framework-api`],
      ],
    ]);
    expect(layout.browserTestDirs).toEqual(['tests/ui-tests', 'tests/e2e-tests']);
    expect(layout.testGlobs).toEqual([
      'framework/framework-core/tests/**/*.ts',
      'tests/ui-tests/**/*.ts',
      'tests/api-tests/**/*.ts',
      'tests/e2e-tests/**/*.ts',
    ]);
    expect(layout.tsconfigInclude).toEqual(['playwright.config.ts', 'framework/**/*.ts', 'tests/**/*.ts']);
    expect(layout.e2e).toBe(true);
  });

  it.each([
    ['src/pages/LoginPage.ts', 'framework/framework-ui/src/pages/LoginPage.ts'],
    ['src/pages/', 'framework/framework-ui/src/pages/'],
    ['src/api/UsersApi.ts', 'framework/framework-api/src/api/UsersApi.ts'],
    ['src/api/axios/axiosClient.ts', 'framework/framework-api/src/api/axios/axiosClient.ts'],
    ['src/config/env.ts', 'framework/framework-core/src/config/env.ts'],
    ['src/fixtures.ts', 'framework/framework-core/src/fixtures.ts'],
    ['src/schemas/user.schema.json', 'framework/framework-core/src/schemas/user.schema.json'],
    ['tests/web/login.spec.ts', 'tests/ui-tests/login.spec.ts'],
    ['tests/web/', 'tests/ui-tests/'],
    ['tests/api/users.spec.ts', 'tests/api-tests/users.spec.ts'],
    ['tests/e2e/signup.spec.ts', 'tests/e2e-tests/signup.spec.ts'],
    ['tests/config.spec.ts', 'framework/framework-core/tests/config.spec.ts'],
    ['playwright.config.ts', 'playwright.config.ts'],
    ['demo-sut/server.mjs', 'demo-sut/server.mjs'],
    ['.github/workflows/tests.yml', '.github/workflows/tests.yml'],
  ])('multi places %s at %s', (single, out) => {
    expect(layoutOf(multi()).place(single)).toBe(out);
  });

  it('multi with a protocol option: a protocols framework module and its test module (plan 7c2)', () => {
    const layout = layoutOf(multi({ protocols: ['graphql-request'] }));
    expect(layout.workspaces.filter((w) => w.kind.includes('protocols')).map((w) => [w.dir, w.library, w.dependencies])).toEqual([
      ['framework/framework-protocols', true, [`${SCOPE}/framework-core`]],
      ['tests/protocols-tests', false, [`${SCOPE}/framework-core`, `${SCOPE}/framework-protocols`]],
    ]);
    expect(layout.place('src/protocols/graphql/graphqlClient.ts')).toBe(
      'framework/framework-protocols/src/protocols/graphql/graphqlClient.ts',
    );
    expect(layout.place('tests/protocols/graphql.spec.ts')).toBe('tests/protocols-tests/graphql.spec.ts');
    expect(layout.place('tests/protocols/fixtures/streaming/media.m3u8')).toBe('tests/protocols-tests/fixtures/streaming/media.m3u8');
    expect(layout.specifier('tests/protocols-tests/graphql.spec.ts', 'src/protocols/graphql/graphqlClient.ts')).toBe(
      `${SCOPE}/framework-protocols/protocols/graphql/graphqlClient.ts`,
    );
    expect(layout.browserTestDirs).toEqual(['tests/ui-tests', 'tests/e2e-tests']);
    // Without a protocol option the paths fall back to the core module, as for any other missing module.
    expect(layoutOf(multi()).place('src/protocols/x.ts')).toBe('framework/framework-core/src/protocols/x.ts');
  });

  it('multi with a database option: a db framework module and its test module (plan 7d)', () => {
    const layout = layoutOf(multi({ db: ['postgresql', 'testcontainers'] }));
    expect(layout.workspaces.filter((w) => w.kind.includes('db')).map((w) => [w.dir, w.library, w.dependencies])).toEqual([
      ['framework/framework-db', true, [`${SCOPE}/framework-core`]],
      ['tests/db-tests', false, [`${SCOPE}/framework-core`, `${SCOPE}/framework-db`]],
    ]);
    expect(layout.place('src/db/postgresql.ts')).toBe('framework/framework-db/src/db/postgresql.ts');
    expect(layout.place('tests/db/postgresql.spec.ts')).toBe('tests/db-tests/postgresql.spec.ts');
    expect(layout.specifier('tests/db-tests/postgresql.spec.ts', 'src/db/database.ts')).toBe(
      `${SCOPE}/framework-db/db/database.ts`,
    );
    // The shared Docker check stays in the core module, which the protocols and the db modules both reach.
    expect(layout.place('src/docker/dockerRuntime.ts')).toBe('framework/framework-core/src/docker/dockerRuntime.ts');
    expect(layoutOf(multi()).place('src/db/x.ts')).toBe('framework/framework-core/src/db/x.ts');
  });

  it('a multi-name import that outgrows 120 characters wraps one name per line, as Prettier prints it (plan 7c2)', () => {
    const tree = generateTs(multi({ protocols: ['graphql-request', 'soap'] }));
    for (const path of ['tests/protocols-tests/graphql.spec.ts', 'tests/protocols-tests/soap.spec.ts']) {
      const long = text(tree, path)
        .split('\n')
        .filter((line) => line.length > 120 && !/^(import|import type) \{ \w+ \} from /.test(line));
      expect(long, path).toEqual([]);
    }
    expect(text(tree, 'tests/protocols-tests/soap.spec.ts')).toMatch(
      /^import \{\n(?: {2}\w+,\n){2,}\} from '@ts-defaults-node24-single\/framework-protocols\/protocols\/soap\/\w+\.ts';$/m,
    );
    // A specifier that fits keeps the import on one line, as in the single layout.
    const single = { ...defaults, choices: { ...defaults.choices, protocols: ['soap'] } };
    expect(text(generateTs(single), 'tests/protocols/soap.spec.ts')).not.toMatch(/^import \{$/m);
  });

  it('multi imports: relative inside a module and from the root, the package name across modules', () => {
    const layout = layoutOf(multi());
    expect(layout.specifier('tests/ui-tests/login.spec.ts', 'src/fixtures.ts')).toBe(
      `${SCOPE}/framework-core/fixtures.ts`,
    );
    expect(layout.specifier('tests/ui-tests/login.spec.ts', 'src/pages/LoginPage.ts')).toBe(
      `${SCOPE}/framework-ui/pages/LoginPage.ts`,
    );
    expect(layout.specifier('framework/framework-api/src/api/ApiClient.ts', 'src/logging/logger.ts')).toBe(
      `${SCOPE}/framework-core/logging/logger.ts`,
    );
    expect(layout.specifier('framework/framework-ui/src/pages/HomePage.ts', 'src/pages/BasePage.ts')).toBe(
      './BasePage.ts',
    );
    expect(layout.specifier('framework/framework-core/tests/config.spec.ts', 'src/config/env.ts')).toBe(
      '../src/config/env.ts',
    );
    expect(layout.specifier('playwright.config.ts', 'src/config/env.ts')).toBe(
      './framework/framework-core/src/config/env.ts',
    );
    expect(layout.upToRoot('framework/framework-core/src/config/env.ts')).toBe("'..', '..', '..', '..'");
  });

  it('multi refuses an import of a module that is not a dependency, or of a file a module does not export', () => {
    const layout = layoutOf(multi());
    expect(() => layout.specifier('framework/framework-core/src/fixtures.ts', 'src/pages/LoginPage.ts')).toThrow(
      'Module "framework-core" imports "framework/framework-ui/src/pages/LoginPage.ts" of module "framework-ui", which it does not depend on.',
    );
    expect(() => layout.specifier('tests/e2e-tests/a.spec.ts', 'tests/web/login.spec.ts')).toThrow(
      'which it does not depend on',
    );
    expect(() => layout.specifier('tests/ui-tests/a.spec.ts', 'tests/config.spec.ts')).toThrow(
      'which module "framework-core" does not export',
    );
  });

  it('multi refuses a module named after an output folder that Playwright empties and git ignores', () => {
    expect(() => resolveTs(multi({}, { tests: 'test-results' }))).toThrow('"test-results" is a reserved name');
  });

  it('multi with a web tool only: the single test module is promoted to the root, renames apply', () => {
    const layout = layoutOf(multi({ api: [] }, { 'framework-ui': 'pages', 'ui-tests': 'web-tests' }));
    expect(layout.workspaces.map((w) => w.dir)).toEqual(['framework/framework-core', 'framework/pages', 'web-tests']);
    expect(layout.place('tests/web/login.spec.ts')).toBe('web-tests/login.spec.ts');
    expect(layout.place('src/api/ApiClient.ts')).toBe('framework/framework-core/src/api/ApiClient.ts');
    expect(layout.specifier('web-tests/login.spec.ts', 'src/pages/LoginPage.ts')).toBe(
      `${SCOPE}/pages/pages/LoginPage.ts`,
    );
    expect(layout.browserTestDirs).toEqual(['web-tests']);
  });

  it('multi without a web or an API tool: the core module alone, promoted to the root', () => {
    const layout = layoutOf(multi({ web: [], api: [] }));
    expect(layout.workspaces.map((w) => w.dir)).toEqual(['framework-core']);
    expect(layout.place('tests/config.spec.ts')).toBe('framework-core/tests/config.spec.ts');
    expect(layout.browserTestDirs).toEqual([]);
    expect(layout.testGlobs).toEqual(['framework-core/tests/**/*.ts']);
  });
});

describe('TypeScript multi-module generation (plan 7b2)', () => {
  it('npm: the root lists the workspaces, every module has its own manifest with exact-version links', () => {
    const tree = generateTs(multi());
    const root = json(tree, 'package.json');
    expect(root['workspaces']).toEqual([
      'framework/framework-core',
      'framework/framework-ui',
      'framework/framework-api',
      'tests/ui-tests',
      'tests/api-tests',
      'tests/e2e-tests',
    ]);
    expect(root['dependencies']).toEqual({ dotenv: '18.0.10' });
    expect(json(tree, 'framework/framework-core/package.json')).toEqual({
      name: `${SCOPE}/framework-core`,
      version: '0.1.0',
      private: true,
      type: 'module',
      exports: { './*': './src/*' },
    });
    expect(json(tree, 'tests/e2e-tests/package.json')).toEqual({
      name: `${SCOPE}/e2e-tests`,
      version: '0.1.0',
      private: true,
      type: 'module',
      dependencies: {
        [`${SCOPE}/framework-core`]: '0.1.0',
        [`${SCOPE}/framework-ui`]: '0.1.0',
        [`${SCOPE}/framework-api`]: '0.1.0',
      },
    });
    expect(tree.has('pnpm-workspace.yaml')).toBe(false);
  });

  it('places every file in its module and imports other modules by package name', () => {
    const tree = generateTs(multi());
    const paths = [...tree.keys()];
    expect(
      paths.filter((p) => p.startsWith('src/') || p.startsWith('tests/web/') || p.startsWith('tests/api/')),
    ).toEqual([]);
    expect(paths).toEqual(
      expect.arrayContaining([
        'framework/framework-core/src/config/env.ts',
        'framework/framework-core/src/fixtures.ts',
        'framework/framework-core/tests/config.spec.ts',
        'framework/framework-ui/src/pages/LoginPage.ts',
        'framework/framework-api/src/api/UsersApi.ts',
        'tests/ui-tests/login.spec.ts',
        'tests/api-tests/users.spec.ts',
        'tests/e2e-tests/new-user.spec.ts',
      ]),
    );
    expect(text(tree, 'tests/ui-tests/login.spec.ts')).toContain(
      `import { LoginPage } from '${SCOPE}/framework-ui/pages/LoginPage.ts';`,
    );
    const e2e = text(tree, 'tests/e2e-tests/new-user.spec.ts');
    expect(e2e).toContain(`from '${SCOPE}/framework-api/api/UsersApi.ts';`);
    expect(e2e).toContain(`from '${SCOPE}/framework-ui/pages/LoginPage.ts';`);
    const config = text(tree, 'playwright.config.ts');
    expect(config).toContain("import { env } from './framework/framework-core/src/config/env.ts';");
    expect(config).toContain("testDir: '.',");
    expect(text(tree, 'tsconfig.json')).toContain(
      '"include": ["playwright.config.ts", "framework/**/*.ts", "tests/**/*.ts"]',
    );
    expect(text(tree, 'README.md')).toContain(`| \`tests/e2e-tests/\` | \`${SCOPE}/e2e-tests\` |`);
  });

  it('pnpm: pnpm-workspace.yaml lists the workspaces, the links use workspace:*', () => {
    const tree = generateTs(multi({ buildtool: ['pnpm'] }));
    expect(json(tree, 'package.json')['workspaces']).toBeUndefined();
    expect(text(tree, 'pnpm-workspace.yaml')).toContain(
      'packages:\n  - framework/framework-core\n  - framework/framework-ui\n  - framework/framework-api\n',
    );
    expect(json(tree, 'tests/ui-tests/package.json')['dependencies']).toEqual({
      [`${SCOPE}/framework-core`]: 'workspace:*',
      [`${SCOPE}/framework-ui`]: 'workspace:*',
    });
    expect(text(tree, 'README.md')).toContain('├── pnpm-workspace.yaml');
  });

  it('Yarn: the root lists the workspaces, the links use workspace:*', () => {
    const tree = generateTs(multi({ buildtool: ['yarn'], api: [] }));
    expect(json(tree, 'package.json')['workspaces']).toEqual([
      'framework/framework-core',
      'framework/framework-ui',
      'ui-tests',
    ]);
    expect(json(tree, 'ui-tests/package.json')['dependencies']).toEqual({
      [`${SCOPE}/framework-core`]: 'workspace:*',
      [`${SCOPE}/framework-ui`]: 'workspace:*',
    });
    expect(tree.has('pnpm-workspace.yaml')).toBe(false);
  });

  it('long lists wrap one item per line: the ESLint test globs', () => {
    const tree = generateTs(multi({ quality: ['eslint'] }));
    expect(text(tree, 'eslint.config.mjs')).toContain(
      [
        '    files: [',
        "      'framework/framework-core/tests/**/*.ts',",
        "      'tests/ui-tests/**/*.ts',",
        "      'tests/api-tests/**/*.ts',",
        "      'tests/e2e-tests/**/*.ts',",
        '    ],',
      ].join('\n'),
    );
  });

  it('the end-to-end example needs the multi layout, a web and an API tool and the examples', () => {
    const e2e = (tree: FileTree) => [...tree.keys()].filter((p) => p.includes('new-user.spec.ts'));
    expect(e2e(generateTs(defaults))).toEqual([]);
    expect(e2e(generateTs(multi({ api: [] })))).toEqual([]);
    expect(e2e(generateTs(multi({ web: [] })))).toEqual([]);
    expect(
      e2e(
        generateTs({
          ...multi(),
          project: { ...defaults.project, includeExamples: false },
        }),
      ),
    ).toEqual([]);
    expect(e2e(generateTs(multi()))).toEqual(['tests/e2e-tests/new-user.spec.ts']);
  });

  it('single keeps one package.json and no workspaces', () => {
    const tree = generateTs(defaults);
    expect([...tree.keys()].filter((p) => p.endsWith('package.json'))).toEqual(['package.json']);
    expect(json(tree, 'package.json')['workspaces']).toBeUndefined();
  });
});
