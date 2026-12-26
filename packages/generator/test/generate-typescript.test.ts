import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultSelection, evaluate, parseSelectionDocument, resolve } from '@fb/engine';
import type { Catalog, ResolvedProject, Selection, TransitivePin } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { coreSelection, readCombo } from '../../../harness/combo.mjs';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import { generateTypeScript, ormDialectOf, tsTemplateFlags } from '../src/typescript/generate-ts.ts';
import { buildPackageJson, packageScripts, pnpmSettingsSummary, workspaceFiles } from '../src/typescript/package-json.ts';
import { browsersOf } from '../src/typescript/browsers.ts';
import { packageManagerOf } from '../src/typescript/package-manager.ts';
import { toZip } from '../src/zip.ts';

// Plan 7a, Task 3: the TypeScript generator, package.json and the core templates.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'typescript'));
const META = { generatorVersion: '0.1.0' };

let catalog: Catalog;
let defaults: Selection;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'typescript'));
  defaults = coreSelection(readCombo(join(ROOT, 'harness', 'combos', 'ts-defaults-node24-single.json')).selection as Selection);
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
  it('writes the manifest of the defaults core: exact versions, sorted, 2 spaces and a trailing newline', () => {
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
          devDependencies: { '@playwright/test': '1.66.0', '@types/node': '24.19.5', typescript: '6.0.3' },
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
    expect([...fromData].sort()).toEqual([
      'api:types',
      'api:types:check',
      // Plan 7f2: the tool scripts of the nonfunctional step.
      'audit',
      // Plan 7d4: prisma generate (db:generate, and postinstall after an install).
      'db:generate',
      'format',
      'format:check',
      'knip',
      'lighthouse',
      'lint',
      'perf:artillery',
      'perf:gatling',
      'perf:k6',
      'postinstall',
      'prepare',
      'report:allure',
      'security:zap',
      'sonar',
      // Plan 7h: the cloud runs of the infrastructure step.
      'test:azure',
      'test:browserstack',
      'test:sauce',
    ]);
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
  it('generates the file list of the core of ts-defaults-node24-single', () => {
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
      'src/pages/components/LoginForm.ts',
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

describe('peer overrides, blocked install scripts and placed paths (plan 7c)', () => {
  // A synthetic catalog entry on the axios option: a dev tool whose peer range excludes the project's TypeScript and a
  // dependency with an install analytics script.
  const patched = (
    selection: Selection,
    patch: { transitivePins?: TransitivePin[]; acceptPeers?: string[]; pinDependencies?: string[]; blockedScripts?: string[]; scripts?: Record<string, string> },
  ): ResolvedProject => {
    const resolved = resolveTs(selection);
    return {
      ...resolved,
      options: resolved.options.map((o) =>
        o.option.id !== 'axios'
          ? o
          : {
              ...o,
              variant: {
                ...o.variant,
                packages: [
                  ...(o.variant.packages ?? []),
                  {
                    name: 'tool',
                    version: '1.0.0',
                    dev: true,
                    ...(patch.acceptPeers ? { acceptPeers: patch.acceptPeers } : {}),
                    ...(patch.pinDependencies ? { pinDependencies: patch.pinDependencies } : {}),
                  },
                ],
                ...(patch.blockedScripts ? { blockedScripts: patch.blockedScripts } : {}),
                ...(patch.scripts ? { scripts: patch.scripts } : {}),
                ...(patch.transitivePins ? { transitivePins: patch.transitivePins } : {}),
              },
            },
      ),
    };
  };
  const manifestOf = (resolved: ResolvedProject): Record<string, unknown> => JSON.parse(buildPackageJson(resolved));
  const pnpmYaml = (resolved: ResolvedProject): string | undefined => workspaceFiles(resolved).find((f) => f.path === 'pnpm-workspace.yaml')?.content;
  const api = { api: ['axios'] };

  it('npm: overrides accept the project version of the peer, allowScripts denies the scripts; both after devDependencies', () => {
    const resolved = patched(withChoices(api), { acceptPeers: ['typescript'], blockedScripts: ['@scarf/scarf', 'core-js'] });
    const manifest = manifestOf(resolved);
    expect(manifest['overrides']).toEqual({ tool: { typescript: '$typescript' } });
    expect(manifest['allowScripts']).toEqual({ '@scarf/scarf': false, 'core-js': false });
    expect(Object.keys(manifest).slice(-3)).toEqual(['devDependencies', 'overrides', 'allowScripts']);
    expect(pnpmYaml(resolved)).toBeUndefined();
  });

  it('pnpm, single project: pnpm-workspace.yaml holds the settings only (no packages), package.json has neither field', () => {
    const resolved = patched(withChoices({ ...api, buildtool: ['pnpm'] }), { acceptPeers: ['typescript'], blockedScripts: ['@scarf/scarf'] });
    const manifest = manifestOf(resolved);
    expect(manifest).not.toHaveProperty('overrides');
    expect(manifest).not.toHaveProperty('allowScripts');
    expect(pnpmYaml(resolved)).toBe(
      [
        '# Peer dependencies whose declared range excludes the version this project pins: the project version is used.',
        'overrides:',
        "  'tool>typescript:peer': 6.0.3",
        '# Dependencies whose install scripts never run (pnpm fails an install on a build script nobody ruled on).',
        'allowBuilds:',
        "  '@scarf/scarf': false",
        '',
      ].join('\n'),
    );
    const tree = generateTypeScript(resolved, TEMPLATES, META);
    expect(text(tree, 'pnpm-workspace.yaml')).toBe(pnpmYaml(resolved));
  });

  it('pnpm, multi-module: the settings follow the workspaces', () => {
    const resolved = patched({ ...withChoices({ ...api, buildtool: ['pnpm'] }), structure: 'multi' }, { blockedScripts: ['@scarf/scarf'] });
    const yaml = pnpmYaml(resolved)!;
    expect(yaml).toMatch(/^# The modules of this project[^\n]*\npackages:\n( {2}- [^\n]+\n)+# Dependencies whose install scripts never run[^\n]*\nallowBuilds:\n {2}'@scarf\/scarf': false\n$/);
  });

  it('pnpm without settings and Yarn write no pnpm-workspace.yaml for a single project; Yarn writes neither field', () => {
    expect(pnpmYaml(resolveTs(withChoices({ buildtool: ['pnpm'] })))).toBeUndefined();
    const yarn = patched(withChoices({ ...api, buildtool: ['yarn'] }), { acceptPeers: ['typescript'], blockedScripts: ['@scarf/scarf'] });
    expect(pnpmYaml(yarn)).toBeUndefined();
    expect(manifestOf(yarn)).not.toHaveProperty('overrides');
    expect(manifestOf(yarn)).not.toHaveProperty('allowScripts');
  });

  it('throws when an accepted peer is not a package of the project', () => {
    expect(() => buildPackageJson(patched(withChoices(api), { acceptPeers: ['react'] }))).toThrow(
      /npm package "tool" \(option "axios"\) accepts the peer "react", which is not a package of the project/,
    );
  });

  it('pinned dependencies (plan 7d4) take the project version: npm overrides, pnpm overrides, Yarn resolutions', () => {
    const npm = manifestOf(patched(withChoices(api), { acceptPeers: ['typescript'], pinDependencies: ['axios'] }));
    const axios = (npm['dependencies'] as Record<string, string>)['axios'];
    expect(npm['overrides']).toEqual({ tool: { typescript: '$typescript', axios: '$axios' } });
    expect(npm).not.toHaveProperty('resolutions');

    expect(pnpmYaml(patched(withChoices({ ...api, buildtool: ['pnpm'] }), { pinDependencies: ['axios'] }))).toBe(
      [
        '# Dependencies of a package that take the version this project pins instead of their own.',
        'overrides:',
        `  'tool>axios': ${axios}`,
        '',
      ].join('\n'),
    );
    const both = pnpmYaml(patched(withChoices({ ...api, buildtool: ['pnpm'] }), { acceptPeers: ['typescript'], pinDependencies: ['axios'] }));
    expect(both).toContain(`overrides:\n  'tool>typescript:peer': 6.0.3\n  'tool>axios': ${axios}\n`);
    expect(both!.match(/^overrides:/gm)).toHaveLength(1);

    const yarn = manifestOf(patched(withChoices({ ...api, buildtool: ['yarn'] }), { acceptPeers: ['typescript'], pinDependencies: ['axios'] }));
    expect(yarn['resolutions']).toEqual({ 'tool/axios': axios });
    expect(yarn).not.toHaveProperty('overrides');
    expect(Object.keys(yarn).indexOf('resolutions')).toBe(Object.keys(yarn).indexOf('devDependencies') + 1);
  });

  it('transitive pins (R-T793) join the overrides of the same package', () => {
    const transitivePins = [
      { name: 'effect', version: '3.22.6', dependencyOf: 'tool' },
      { name: 'nanoid', version: '5.1.6', dependencyOf: '@scope/deep' },
    ];
    const npm = manifestOf(patched(withChoices(api), { pinDependencies: ['axios'], transitivePins }));
    const axios = (npm['dependencies'] as Record<string, string>)['axios'];
    expect(JSON.stringify(npm['overrides'])).toBe('{"@scope/deep":{"nanoid":"5.1.6"},"tool":{"axios":"$axios","effect":"3.22.6"}}');

    const pnpm = patched(withChoices({ ...api, buildtool: ['pnpm'] }), { pinDependencies: ['axios'], transitivePins });
    expect(pnpmYaml(pnpm)).toBe(
      [
        '# Dependencies of a package that take the version this project pins instead of their own.',
        'overrides:',
        "  '@scope/deep>nanoid': 5.1.6",
        `  'tool>axios': ${axios}`,
        "  'tool>effect': 3.22.6",
        '',
      ].join('\n'),
    );
    expect(pnpmSettingsSummary(pnpm)).toBe('dependency overrides');

    const yarn = manifestOf(patched(withChoices({ ...api, buildtool: ['yarn'] }), { pinDependencies: ['axios'], transitivePins }));
    expect(yarn['resolutions']).toEqual({ '@scope/deep/nanoid': '5.1.6', 'tool/axios': axios, 'tool/effect': '3.22.6' });
  });

  it('throws when a pinned dependency is not a package of the project', () => {
    expect(() => buildPackageJson(patched(withChoices(api), { pinDependencies: ['react'] }))).toThrow(
      /npm package "tool" \(option "axios"\) pins its dependency "react", which is not a package of the project/,
    );
  });

  it('{{path:…}} in a script names the placed path: unchanged in a single project, in its module in a multi-module one', () => {
    const scripts = { 'api:types': 'gen {{path:src/api/x.yaml}} -o {{path:src/api/x.d.ts}}' };
    expect(packageScripts(patched(withChoices(api), { scripts }))['api:types']).toBe('gen src/api/x.yaml -o src/api/x.d.ts');
    const multi = patched({ ...withChoices(api), structure: 'multi' }, { scripts });
    expect(packageScripts(multi)['api:types']).toBe('gen framework/framework-api/src/api/x.yaml -o framework/framework-api/src/api/x.d.ts');
    expect(() => packageScripts(patched(withChoices(api), { scripts: { x: 'gen {{pathOf "a"}}' } }))).toThrow(
      /npm script "x" of option "axios" has an unknown placeholder: \{\{pathOf "a"\}\}/,
    );
  });
});

describe('allowed install scripts and tagged runs (plan 7c3)', () => {
  // A synthetic catalog entry on the axios option: a package with a native binary built by its install script, and
  // tests that run only in a run of their own.
  type Patch = { allowedScripts?: string[]; blockedScripts?: string[]; taggedRuns?: string[]; scripts?: Record<string, string> };
  const patchedMany = (selection: Selection, patches: Record<string, Patch>): ResolvedProject => {
    const resolved = resolveTs(selection);
    return {
      ...resolved,
      options: resolved.options.map((o) => (patches[o.option.id] === undefined ? o : { ...o, variant: { ...o.variant, ...patches[o.option.id] } })),
    };
  };
  const patched = (selection: Selection, patch: Patch): ResolvedProject => patchedMany(selection, { axios: patch });
  const manifestOf = (resolved: ResolvedProject): Record<string, unknown> => JSON.parse(buildPackageJson(resolved));
  const pnpmYaml = (resolved: ResolvedProject): string | undefined => workspaceFiles(resolved).find((f) => f.path === 'pnpm-workspace.yaml')?.content;
  const api = { api: ['axios'] };
  const native = { allowedScripts: ['native-client'], blockedScripts: ['ssh2', 'cpu-features'] };

  it('npm: allowScripts allows the native build and denies the blocked scripts, sorted by name', () => {
    expect(manifestOf(patched(withChoices(api), native))['allowScripts']).toEqual({ 'cpu-features': false, 'native-client': true, ssh2: false });
  });

  it('pnpm: allowBuilds lists the allowed builds, then the blocked ones; the README summary names both', () => {
    const resolved = patched(withChoices({ ...api, buildtool: ['pnpm'] }), native);
    expect(pnpmYaml(resolved)).toBe(
      [
        '# Dependencies whose install scripts build a native binary (true) or never run (false); pnpm fails an install on',
        '# a build script nobody ruled on.',
        'allowBuilds:',
        "  'native-client': true",
        "  'cpu-features': false",
        "  'ssh2': false",
        '',
      ].join('\n'),
    );
    expect(pnpmSettingsSummary(resolved)).toBe('allowed and blocked build scripts');
    expect(pnpmSettingsSummary(patched(withChoices({ ...api, buildtool: ['pnpm'] }), { allowedScripts: ['native-client'] }))).toBe('allowed build scripts');
  });

  it('Yarn: dependenciesMeta builds the allowed packages (Yarn runs no dependency build script otherwise)', () => {
    const manifest = manifestOf(patched(withChoices({ ...api, buildtool: ['yarn'] }), native));
    expect(manifest['dependenciesMeta']).toEqual({ 'native-client': { built: true } });
    expect(manifest).not.toHaveProperty('allowScripts');
    expect(Object.keys(manifest).at(-1)).toBe('dependenciesMeta');
  });

  it('throws when one package is both allowed and blocked', () => {
    expect(() => buildPackageJson(patched(withChoices(api), { allowedScripts: ['ssh2'], blockedScripts: ['ssh2'] }))).toThrow(
      /install scripts of "ssh2" are both allowed and blocked/,
    );
  });

  it('taggedRuns: the default and smoke runs skip the tag, test:<tag> runs it in one worker; two options share one tag', () => {
    const resolved = patched(withChoices(api), { taggedRuns: ['docker'] });
    expect(packageScripts(resolved)).toEqual({
      test: 'playwright test --grep-invert @docker',
      'test:smoke': 'playwright test --grep @smoke --grep-invert @docker',
      'test:docker': 'playwright test --grep @docker --workers=1',
      typecheck: 'tsc --noEmit',
    });
    const two = patchedMany(withChoices({ api: ['axios', 'fetch'] }), { axios: { taggedRuns: ['docker'] }, fetch: { taggedRuns: ['docker', 'cloud'] } });
    expect(packageScripts(two)).toMatchObject({
      test: 'playwright test --grep-invert "@cloud|@docker"',
      'test:smoke': 'playwright test --grep @smoke --grep-invert "@cloud|@docker"',
      'test:cloud': 'playwright test --grep @cloud --workers=1',
      'test:docker': 'playwright test --grep @docker --workers=1',
    });
    const selection = withChoices(api);
    const noExamples = patched({ ...selection, project: { ...selection.project, includeExamples: false } }, { taggedRuns: ['docker'] });
    expect(packageScripts(noExamples)['test:docker']).toBe('playwright test --grep @docker --workers=1 --pass-with-no-tests');
  });

  it('throws when an option defines the script of a tagged run', () => {
    expect(() => packageScripts(patched(withChoices(api), { taggedRuns: ['docker'], scripts: { 'test:docker': 'x' } }))).toThrow(
      /npm script "test:docker" is defined by both the generator and option "axios"/,
    );
  });

  it('the tutorials name the tagged run that test and test:smoke leave out', () => {
    const tutorial = (learning: string, protocols: string[]): string =>
      text(generate(resolveTs(withChoices({ protocols, learning: [learning] })), TEMPLATES, META), 'TUTORIAL.md');
    expect(tutorial('tutorial-en', ['kafka'])).toContain(
      '`npm test` runs every test except the tests tagged `@docker`, which neither command runs: `npm run test:docker` runs them.',
    );
    expect(tutorial('tutorial-uk', ['rabbitmq'])).toContain(
      '`npm test` запускає всі тести, крім тестів із тегом `@docker`, яких не запускає жодна з цих команд: їх запускає `npm run test:docker`.',
    );
    expect(tutorial('tutorial-en', ['grpc-js'])).toContain('`npm test` runs every test.\n');
  });
});

describe('API clients (plan 7c)', () => {
  const clients = { api: ['playwright-request', 'fetch', 'supertest', 'pactum', 'pact', 'openapi'] };
  const CLIENT_FILES = [
    'src/api/fetch/fetchClient.ts',
    'src/api/supertest/supertestClient.ts',
    'src/api/pactum/pactumClient.ts',
    'src/api/pact/contract.ts',
    'src/api/openapi/users.yaml',
    'src/api/openapi/schema.d.ts',
    'src/api/openapi/usersApi.ts',
  ];
  const SPECS = ['fetch', 'supertest', 'pactum', 'pact', 'openapi'].map((id) => `tests/api/users-${id}.spec.ts`);

  it('runtime clients are dependencies, tools and types devDependencies; fetch adds no package', () => {
    const manifest = pkg(withChoices(clients));
    expect(manifest['dependencies']).toEqual({ dotenv: '18.0.10', 'openapi-fetch': '0.17.0', pactum: '3.9.1', supertest: '7.3.2' });
    expect(manifest['devDependencies']).toMatchObject({ '@pact-foundation/pact': '17.1.4', '@types/supertest': '7.2.1', 'openapi-typescript': '7.13.0' });
    expect(pkg(withChoices({ api: ['fetch'] }))['dependencies']).toEqual({ dotenv: '18.0.10' });
  });

  it('npm: openapi-typescript accepts the project TypeScript, and the Pact analytics script never runs', () => {
    const manifest = pkg(withChoices(clients));
    expect(manifest['overrides']).toEqual({ 'openapi-typescript': { typescript: '$typescript' } });
    expect(manifest['allowScripts']).toEqual({ '@scarf/scarf': false });
    expect(manifest['scripts']).toMatchObject({
      'api:types': 'openapi-typescript src/api/openapi/users.yaml -o src/api/openapi/schema.d.ts',
      'api:types:check': 'openapi-typescript src/api/openapi/users.yaml -o src/api/openapi/schema.d.ts --check',
    });
  });

  it('writes each client with its example spec, and ignores pacts/ and the generated schema types', () => {
    const tree = generate(resolveTs(withChoices({ ...clients, quality: ['eslint', 'prettier'] })), TEMPLATES, META);
    expect([...tree.keys()]).toEqual(expect.arrayContaining([...CLIENT_FILES, ...SPECS]));
    expect(text(tree, '.gitignore')).toContain('\npacts/\n');
    expect(text(tree, 'eslint.config.mjs')).toContain("'src/api/openapi/schema.d.ts',");
    expect(text(tree, '.prettierignore')).toContain('src/api/openapi/schema.d.ts');
    expect(text(tree, 'src/api/pact/contract.ts')).toContain("dir: resolve(import.meta.dirname, '..', '..', '..', 'pacts'),");
    expect(text(tree, 'src/api/openapi/usersApi.ts')).toContain('`npm run api:types` regenerates');
    const readme = text(tree, 'README.md');
    for (const name of ['**fetch**', '**SuperTest**', '**PactumJS**', '**Pact**', '**OpenAPI**']) expect(readme).toContain(name);
    expect(readme).toContain('`npm run api:types:check` fails when it is out of date');
  });

  it('without the options, no pacts/ ignore and no schema ignore', () => {
    const tree = generate(resolveTs(withChoices({ quality: ['eslint', 'prettier'] })), TEMPLATES, META);
    expect(text(tree, '.gitignore')).not.toContain('pacts/');
    expect(text(tree, 'eslint.config.mjs')).not.toContain('schema.d.ts');
    expect(text(tree, '.prettierignore')).not.toContain('schema.d.ts');
  });

  it('without example tests writes the clients but no specs', () => {
    const tree = generate(resolveTs(withChoices(clients, { includeExamples: false })), TEMPLATES, META);
    const paths = [...tree.keys()];
    expect(paths).toEqual(expect.arrayContaining(CLIENT_FILES));
    expect(paths.filter((p) => p.startsWith('tests/'))).toEqual([]);
  });

  it('multi-module: clients in the API module, specs in the API tests module, pacts/ at the root', () => {
    const tree = generate(resolveTs({ ...withChoices(clients), structure: 'multi' }), TEMPLATES, META);
    const paths = [...tree.keys()];
    expect(paths).toEqual(expect.arrayContaining(CLIENT_FILES.map((p) => `framework/framework-api/${p}`)));
    expect(paths).toEqual(expect.arrayContaining(SPECS.map((p) => p.replace('tests/api/', 'tests/api-tests/'))));
    expect(text(tree, 'framework/framework-api/src/api/pact/contract.ts')).toContain("resolve(import.meta.dirname, '..', '..', '..', '..', '..', 'pacts')");
    expect(pkg({ ...withChoices(clients), structure: 'multi' })['scripts']).toMatchObject({
      'api:types': 'openapi-typescript framework/framework-api/src/api/openapi/users.yaml -o framework/framework-api/src/api/openapi/schema.d.ts',
    });
  });

  it('pnpm: the settings in pnpm-workspace.yaml are listed in the README tree; Yarn warns about the peer in Known caveats', () => {
    const pnpm = generate(resolveTs(withChoices({ ...clients, buildtool: ['pnpm'] })), TEMPLATES, META);
    expect(text(pnpm, 'pnpm-workspace.yaml')).toContain("'openapi-typescript>typescript:peer': 6.0.3");
    expect(text(pnpm, 'pnpm-workspace.yaml')).toContain("'@scarf/scarf': false");
    expect(text(pnpm, 'README.md')).toContain('├── pnpm-workspace.yaml    pnpm settings (peer overrides, blocked build scripts)');
    expect(text(pnpm, 'src/api/openapi/usersApi.ts')).toContain('`pnpm run api:types` regenerates');
    expect(text(generate(resolveTs(withChoices({ buildtool: ['pnpm'] })), TEMPLATES, META), 'README.md')).not.toContain('pnpm-workspace.yaml');
    expect(text(generate(resolveTs(withChoices({ ...clients, buildtool: ['pnpm'] })), TEMPLATES, META), 'README.md')).not.toContain('YN0060');
    expect(text(generate(resolveTs(withChoices({ ...clients, buildtool: ['yarn'] })), TEMPLATES, META), 'README.md')).toContain('YN0060');
  });

  it('pnpm: the README names only the settings the file has, in the single and the multi tree', () => {
    const pactOnly = generate(resolveTs(withChoices({ api: ['pact'], buildtool: ['pnpm'] })), TEMPLATES, META);
    expect(text(pactOnly, 'pnpm-workspace.yaml')).not.toContain('overrides');
    expect(text(pactOnly, 'README.md')).toContain('├── pnpm-workspace.yaml    pnpm settings (blocked build scripts)\n');
    const multi = generate(resolveTs({ ...withChoices({ api: ['openapi'], buildtool: ['pnpm'] }), structure: 'multi' }), TEMPLATES, META);
    expect(text(multi, 'README.md')).toContain('├── pnpm-workspace.yaml    the workspaces, as pnpm reads them, and pnpm settings (peer overrides)\n');
    const plainMulti = generate(resolveTs({ ...withChoices({ buildtool: ['pnpm'] }), structure: 'multi' }), TEMPLATES, META);
    expect(text(plainMulti, 'README.md')).toContain('├── pnpm-workspace.yaml    the workspaces, as pnpm reads them\n');
  });

  it('with pino every HTTP client logs its calls; fetch returns a body that is not JSON as text', () => {
    const logged = generate(resolveTs(withChoices({ ...clients, logging: ['pino'] })), TEMPLATES, META);
    for (const file of ['src/api/fetch/fetchClient.ts', 'src/api/supertest/supertestClient.ts', 'src/api/pactum/pactumClient.ts', 'src/api/openapi/usersApi.ts']) {
      expect(text(logged, file), file).toContain("'API call'");
    }
    expect(text(logged, 'src/api/pactum/pactumClient.ts')).toContain('pactum.events.pactumEvents.on(pactum.events.EVENT_TYPES.AFTER_RESPONSE');
    const plain = generate(resolveTs(withChoices(clients)), TEMPLATES, META);
    for (const file of ['src/api/supertest/supertestClient.ts', 'src/api/pactum/pactumClient.ts']) expect(text(plain, file), file).not.toContain('componentLogger');
    expect(text(plain, 'src/api/fetch/fetchClient.ts')).toContain("if (!/\\bjson\\b/i.test(headers.get('Content-Type') ?? '')) return text;");
  });
});

describe('protocols (plan 7c2)', () => {
  const ALL = [
    'graphql-request',
    'grpc-js',
    'protobufjs',
    'avsc',
    'ws',
    'playwright-websocket',
    'soap',
    'fhir-kit-client',
    'streaming-manifests',
  ];
  const protocols = { protocols: ALL };
  // Generic clients, codecs and the sample schemas: written with or without the examples.
  const HELPERS = [
    'src/protocols/graphql/graphqlClient.ts',
    'src/protocols/graphql/users.graphql',
    'src/protocols/grpc/grpcClient.ts',
    'src/protocols/grpc/users.proto',
    'src/protocols/grpc/usersGrpc.ts',
    'src/protocols/protobuf/protobufCodec.ts',
    'src/protocols/protobuf/events.proto',
    'src/protocols/avro/avroCodec.ts',
    'src/protocols/avro/user-event.avsc',
    'src/protocols/websocket/wsClient.ts',
    'src/pages/websocket/routeWebSocket.ts',
    'src/protocols/soap/soapClient.ts',
    'src/protocols/soap/users.wsdl',
    'src/protocols/fhir/fhirClient.ts',
    'src/protocols/streaming/manifests.ts',
    'src/protocols/streaming/mpd-parser.d.ts',
  ];
  // In-process stub servers, specs and fixtures: only with the examples.
  const EXAMPLES = [
    'src/protocols/httpStub.ts',
    'src/protocols/graphql/graphqlStub.ts',
    'src/protocols/grpc/usersGrpcStub.ts',
    'src/protocols/websocket/wsEchoServer.ts',
    'src/protocols/soap/soapStub.ts',
    'src/protocols/fhir/fhirStub.ts',
    ...['graphql', 'grpc', 'protobuf', 'avro', 'websocket', 'soap', 'fhir', 'streaming'].map((name) => `tests/protocols/${name}.spec.ts`),
    'tests/protocols/fixtures/streaming/master.m3u8',
    'tests/protocols/fixtures/streaming/media.m3u8',
    'tests/protocols/fixtures/streaming/manifest.mpd',
    'tests/web/websocket-route.spec.ts',
  ];

  it('runtime libraries are dependencies, type packages devDependencies; Playwright WebSocket adds no package', () => {
    const manifest = pkg(withChoices(protocols));
    expect(manifest['dependencies']).toEqual({
      '@grpc/grpc-js': '1.14.7',
      '@grpc/proto-loader': '0.8.1',
      avsc: '5.7.9',
      dotenv: '18.0.10',
      'fhir-kit-client': '2.0.3',
      graphql: '16.15.0',
      'graphql-request': '7.4.0',
      'm3u8-parser': '7.2.1',
      'mpd-parser': '1.4.1',
      protobufjs: '8.8.1',
      soap: '1.14.2',
      ws: '8.23.2',
    });
    expect(manifest['devDependencies']).toMatchObject({ '@types/fhir': '0.0.44', '@types/m3u8-parser': '7.2.6', '@types/ws': '8.18.2' });
    expect(pkg(withChoices({ protocols: ['playwright-websocket'] }))['dependencies']).toEqual({ dotenv: '18.0.10' });
  });

  it('gRPC never runs the install script of the protobufjs copy it pulls in (npm and pnpm)', () => {
    expect(pkg(withChoices({ protocols: ['grpc-js'] }))['allowScripts']).toEqual({ protobufjs: false });
    const pnpm = generate(resolveTs(withChoices({ protocols: ['grpc-js'], buildtool: ['pnpm'] })), TEMPLATES, META);
    expect(text(pnpm, 'pnpm-workspace.yaml')).toContain("allowBuilds:\n  'protobufjs': false\n");
    expect(pkg(withChoices({ protocols: ['protobufjs'] }))).not.toHaveProperty('allowScripts');
  });

  it('writes the helpers with the stubs and specs, and only the helpers without examples', () => {
    const paths = [...generate(resolveTs(withChoices(protocols)), TEMPLATES, META).keys()];
    expect(paths).toEqual(expect.arrayContaining([...HELPERS, ...EXAMPLES]));
    const bare = [...generate(resolveTs(withChoices(protocols, { includeExamples: false })), TEMPLATES, META).keys()];
    expect(bare).toEqual(expect.arrayContaining(HELPERS));
    expect(bare.filter((p) => p.startsWith('tests/') || EXAMPLES.includes(p))).toEqual([]);
  });

  it('each option writes only its own files; the HTTP stub comes with the first HTTP-based protocol', () => {
    const paths = (ids: string[]): string[] => [...generate(resolveTs(withChoices({ protocols: ids })), TEMPLATES, META).keys()].filter((p) => p.includes('protocols/') || p.includes('websocket'));
    expect(paths(['protobufjs'])).toEqual(['src/protocols/protobuf/events.proto', 'src/protocols/protobuf/protobufCodec.ts', 'tests/protocols/protobuf.spec.ts']);
    for (const id of ['graphql-request', 'soap', 'fhir-kit-client']) expect(paths([id]), id).toContain('src/protocols/httpStub.ts');
    expect(paths(['graphql-request', 'soap'])).toContain('src/protocols/httpStub.ts');
    expect(paths(['ws', 'grpc-js'])).not.toContain('src/protocols/httpStub.ts');
    expect(paths(['playwright-websocket'])).toEqual(['src/pages/websocket/routeWebSocket.ts', 'tests/web/websocket-route.spec.ts']);
  });

  it('Playwright WebSocket needs the browser tests of the Web UI step', () => {
    const state = evaluate(catalog, withChoices({ web: [], protocols: ['playwright-websocket'] }))['playwright-websocket'];
    expect(state?.state).toBe('disabled');
    expect(state?.state === 'disabled' && state.reasons.map((r) => r.fixStep)).toEqual(['web']);
    expect(evaluate(catalog, withChoices(protocols))['playwright-websocket']?.state).toBe('enabled');
  });

  it('with pino every client logs its calls; without pino no client imports the logger', () => {
    const logged = generate(resolveTs(withChoices({ ...protocols, logging: ['pino'] })), TEMPLATES, META);
    const messages: [string, string][] = [
      ['src/protocols/graphql/graphqlClient.ts', "'GraphQL call'"],
      ['src/protocols/grpc/grpcClient.ts', "'gRPC call'"],
      ['src/protocols/protobuf/protobufCodec.ts', "'protobuf encode'"],
      ['src/protocols/avro/avroCodec.ts', "'Avro encode'"],
      ['src/protocols/websocket/wsClient.ts', "'WebSocket send'"],
      ['src/pages/websocket/routeWebSocket.ts', "'WebSocket message mocked'"],
      ['src/protocols/soap/soapClient.ts', "'SOAP call'"],
      ['src/protocols/fhir/fhirClient.ts', "'FHIR read'"],
      ['src/protocols/streaming/manifests.ts', "'HLS playlist parsed'"],
    ];
    for (const [file, message] of messages) expect(text(logged, file), file).toContain(message);
    expect(text(logged, 'tests/protocols/graphql.spec.ts')).toContain("from '../../src/fixtures.ts';");
    const plain = generate(resolveTs(withChoices(protocols)), TEMPLATES, META);
    for (const [file] of messages) expect(text(plain, file), file).not.toMatch(/componentLogger|log\./);
    expect(text(plain, 'tests/protocols/graphql.spec.ts')).toContain("import { expect, test } from '@playwright/test';");
  });

  it('multi-module: helpers in the protocols module, specs in its test module, the browser spec in the UI tests', () => {
    const tree = generate(resolveTs({ ...withChoices(protocols), structure: 'multi' }), TEMPLATES, META);
    const paths = [...tree.keys()];
    const placed = (path: string): string =>
      path.startsWith('src/pages/')
        ? `framework/framework-ui/${path}`
        : path.startsWith('src/')
          ? `framework/framework-protocols/${path}`
          : path.replace('tests/protocols/', 'tests/protocols-tests/').replace('tests/web/', 'tests/ui-tests/');
    expect(paths).toEqual(expect.arrayContaining([...HELPERS, ...EXAMPLES].map(placed)));
    expect(text(tree, 'tests/protocols-tests/protobuf.spec.ts')).toContain(
      "from '@ts-defaults-node24-single/framework-protocols/protocols/protobuf/protobufCodec.ts';",
    );
    expect(text(tree, 'tests/ui-tests/websocket-route.spec.ts')).toContain(
      "from '@ts-defaults-node24-single/framework-ui/pages/websocket/routeWebSocket.ts';",
    );
  });

  it('the README describes the protocol modules', () => {
    const readme = text(generate(resolveTs(withChoices(protocols)), TEMPLATES, META), 'README.md');
    for (const name of ['**GraphQL**', '**gRPC**', '**Protobuf**', '**Avro**', '**WebSocket**', '**WebSocket in the browser**', '**SOAP**', '**FHIR**', '**Streaming manifests**']) {
      expect(readme).toContain(name);
    }
    expect(readme).toContain('`src/protocols/`');
    const multiReadme = text(generate(resolveTs({ ...withChoices(protocols), structure: 'multi' }), TEMPLATES, META), 'README.md');
    expect(multiReadme).toContain('| `framework/framework-protocols/` | `@ts-defaults-node24-single/framework-protocols` | protocol clients (`src/protocols/`) |');
    expect(multiReadme).toContain('| `tests/protocols-tests/` | `@ts-defaults-node24-single/protocols-tests` | protocol specs |');
  });
});

describe('test data files and Fishery (plan 7e1)', () => {
  const FILES = ['data-json', 'data-yaml', 'data-csv', 'data-excel'];
  const dataPaths = (tree: FileTree): string[] => [...tree.keys()].filter((p) => p.includes('data/') || p.startsWith('testdata/')).sort();
  const tree = (data: string[], project: Partial<Selection['project']> = {}): FileTree => generate(resolveTs(withChoices({ data }, project)), TEMPLATES, META);

  it('parsers are dependencies; JSON adds no package; Excel reads with read-excel-file and writes with fflate', () => {
    expect(pkg(withChoices({ data: [...FILES, 'fishery'] }))['dependencies']).toEqual({
      'csv-parse': '7.0.3',
      dotenv: '18.0.10',
      fflate: '0.8.4',
      fishery: '2.4.0',
      'read-excel-file': '9.3.26',
      yaml: '2.9.1',
    });
    expect(pkg(withChoices({ data: ['data-json'] }))['dependencies']).toEqual({ dotenv: '18.0.10' });
  });

  it('each option writes only its own files; the data files are per environment', () => {
    expect(dataPaths(tree(['data-json']))).toEqual(['src/data/testData.ts', 'testdata/dev/users.json', 'testdata/stage/users.json', 'tests/data/users-data.spec.ts']);
    expect(dataPaths(tree(['data-yaml']))).toEqual(['src/data/testData.ts', 'testdata/dev/users.yaml', 'testdata/stage/users.yaml', 'tests/data/users-data.spec.ts']);
    expect(dataPaths(tree(['data-csv']))).toEqual(['src/data/testData.ts', 'testdata/dev/users.csv', 'testdata/stage/users.csv', 'tests/data/users-data.spec.ts']);
    expect(dataPaths(tree(['data-excel']))).toEqual(['src/data/testData.ts', 'src/data/workbook.ts', 'tests/data/users-data.spec.ts']);
    expect(dataPaths(tree(['fishery']))).toEqual(['src/data/factories.ts', 'tests/data/factories.spec.ts']);
    const all = tree(FILES);
    expect(text(all, 'testdata/stage/users.csv')).toBe(
      'id,name,email\nstage-user-1,Ada Lovelace,ada.lovelace@example.test\nstage-user-2,Grace Hopper,grace.hopper@example.test\nstage-user-3,Alan Turing,alan.turing@example.test\n',
    );
    expect(JSON.parse(text(all, 'testdata/dev/users.json'))).toEqual(
      expect.arrayContaining([{ id: 'dev-user-2', name: 'Grace Hopper', email: 'grace.hopper@example.test' }]),
    );
  });

  it('without example tests writes the readers, the factories and the data files but no specs', () => {
    const paths = dataPaths(tree([...FILES, 'fishery'], { includeExamples: false }));
    expect(paths).toEqual(expect.arrayContaining(['src/data/testData.ts', 'src/data/workbook.ts', 'src/data/factories.ts', 'testdata/dev/users.yaml']));
    expect(paths.filter((p) => p.startsWith('tests/'))).toEqual([]);
  });

  it('testData.ts imports only the parsers of the chosen formats', () => {
    const json = text(tree(['data-json']), 'src/data/testData.ts');
    expect(json).toContain("import { readFileSync } from 'node:fs';");
    expect(json).not.toMatch(/csv-parse|read-excel-file|from 'yaml'|usersFromExcel/);
    const excel = text(tree(['data-excel']), 'src/data/testData.ts');
    expect(excel).toContain("import { existsSync } from 'node:fs';");
    expect(excel).toContain("import readXlsxFile from 'read-excel-file/node';");
    expect(excel).not.toMatch(/readFileSync|function readText|usersFromJson/);
    const all = text(tree(FILES), 'src/data/testData.ts');
    for (const reader of ['usersFromJson', 'usersFromYaml', 'usersFromCsv', 'usersFromExcel']) expect(all).toContain(`export ${reader === 'usersFromExcel' ? 'async ' : ''}function ${reader}(`);
    expect(text(tree(FILES, { includeExamples: true }), 'tests/data/users-data.spec.ts')).toContain('writeWorkbook(path, [');
  });

  it('Fishery builds on newUser() with Faker, on a sequence without; both share the run id of env.ts', () => {
    const withFaker = tree(['faker', 'fishery']);
    expect(text(withFaker, 'src/data/factories.ts')).toContain('Factory.define<User>(() => newUser());');
    const alone = tree(['fishery']);
    expect(text(alone, 'src/data/factories.ts')).toContain('Factory.define<User>(({ sequence }) => {');
    expect(text(alone, 'src/data/factories.ts')).not.toContain('newUser');
    expect(text(alone, 'src/config/env.ts')).toContain("const runId = read('RUN_ID'");
    expect(text(tree(['data-json']), 'src/config/env.ts')).not.toContain('runId');
  });

  it('multi-module: readers and factories in the core module, the data files at the root', () => {
    const multi = generate(resolveTs({ ...withChoices({ data: [...FILES, 'fishery'] }), structure: 'multi' }), TEMPLATES, META);
    const paths = [...multi.keys()];
    expect(paths).toEqual(
      expect.arrayContaining([
        'framework/framework-core/src/data/testData.ts',
        'framework/framework-core/src/data/workbook.ts',
        'framework/framework-core/src/data/factories.ts',
        'framework/framework-core/tests/data/users-data.spec.ts',
        'framework/framework-core/tests/data/factories.spec.ts',
        'testdata/dev/users.json',
        'testdata/stage/users.csv',
      ]),
    );
    expect(text(multi, 'framework/framework-core/src/data/testData.ts')).toContain(
      "export const TEST_DATA_DIR = resolve(import.meta.dirname, '..', '..', '..', '..', 'testdata', env.name);",
    );
    expect(text(tree(FILES), 'src/data/testData.ts')).toContain("export const TEST_DATA_DIR = resolve(import.meta.dirname, '..', '..', 'testdata', env.name);");
  });

  it('the README describes the readers and the factories', () => {
    const readme = text(tree([...FILES, 'fishery']), 'README.md');
    expect(readme).toContain('- **Fishery** (`src/data/factories.ts`)');
    expect(readme).toContain('- **Test data files** (`src/data/testData.ts`)');
    expect(readme).toContain("`usersFromJson('users.json')`, `usersFromYaml('users.yaml')`, `usersFromCsv('users.csv')`, `await usersFromExcel('users.xlsx')`");
    expect(readme).toContain('root (`testdata/dev/`, `testdata/stage/`)');
    expect(readme).not.toContain('ships no workbook');
    // A heading only for the groups that have a chosen option, one blank line around it.
    expect(readme).toContain('\n\n### Test data\n\n- **');
    expect(readme).not.toMatch(/\n\n\n/);
    expect(text(tree([]), 'README.md')).not.toContain('### Test data');
    expect(text(tree(['data-excel']), 'README.md')).toContain('The project ships no workbook: put your `users.xlsx` into these folders.');
    const pino = generate(resolveTs(withChoices({ data: ['data-json'], logging: ['pino'] })), TEMPLATES, META);
    expect(text(pino, 'README.md')).toMatch(/data-driven tests\)\.( Example: `[^`]+`\.)?\n\n### Logging\n\n- \*\*pino\*\*/);
  });

  it('the CSV reader ignores the case of the headers; JSON, YAML and CSV drop a byte order mark', () => {
    const csv = text(tree(['data-csv']), 'src/data/testData.ts');
    expect(csv).toContain('columns: (header: string[]) => header.map((title) => title.trim().toLowerCase()),');
    expect(csv).toContain("return readFileSync(path, 'utf8').replace(/^\\uFEFF/, '');");
    expect(text(tree(['data-csv'], { includeExamples: true }), 'tests/data/users-data.spec.ts')).toContain(
      "writeFileSync(path, '\\uFEFFId,Name,Email\\n",
    );
  });
});

describe('winston and the configuration layers (plan 7e2)', () => {
  const tree = (choices: Record<string, string[]>, project: Partial<Selection['project']> = {}): FileTree =>
    generate(resolveTs(withChoices(choices, project)), TEMPLATES, META);
  const stateOf = (config: string[], id: string) => evaluate(catalog, withChoices({ config }))[id];
  const allText = (files: FileTree): string => [...files.keys()].map((path) => text(files, path)).join('\n');

  it('winston replaces pino: the same Logger API in src/logging/logger.ts, no pino import anywhere', () => {
    expect(pkg(withChoices({ logging: ['winston'] }))['dependencies']).toEqual({ dotenv: '18.0.10', winston: '3.19.0' });
    const files = tree({ logging: ['winston'] });
    const logger = text(files, 'src/logging/logger.ts');
    expect(logger).toContain("import winston from 'winston';");
    expect(logger).toContain('new winston.transports.Stream({ stream: fileStream })');
    expect(logger).toContain('export function componentLogger(component: string): Logger {');
    expect(allText(files)).not.toMatch(/from 'pino'/);
    expect(text(files, 'src/api/ApiClient.ts')).toContain("import { componentLogger, type Logger } from '../logging/logger.ts';");
    expect(text(files, 'src/fixtures.ts')).toContain("import { logger, type Logger } from './logging/logger.ts';");
    expect(text(files, 'src/config/env.ts')).toContain('Level of the winston logger (LOG_LEVEL): error, warn, info (default)');
    expect(text(files, 'README.md')).toContain('- **winston**');
    expect(text(files, 'src/logging/logger.ts')).toContain('{ ...fields, payload }');
  });

  it('node-config and convict are one file layer: they exclude each other; envalid fits both', () => {
    expect(stateOf(['node-config'], 'convict')?.state).toBe('disabled');
    expect(stateOf(['convict'], 'node-config')?.state).toBe('disabled');
    expect(stateOf(['node-config'], 'envalid')?.state).toBe('enabled');
    expect(stateOf(['convict', 'envalid'], 'dotenv')?.state).toBe('enabled');
    expect(pkg(withChoices({ config: ['node-config'] }))['dependencies']).toEqual({ config: '5.0.1' });
    const convict = pkg(withChoices({ config: ['convict', 'envalid'] }));
    expect(convict['dependencies']).toEqual({ convict: '6.2.5', envalid: '9.0.0' });
    expect(convict['devDependencies']).toHaveProperty('@types/convict', '6.1.6');
  });

  it('a file layer writes config/<env>.json and reads it after the environment variable', () => {
    const files = tree({ config: ['dotenv', 'node-config'] });
    expect(JSON.parse(text(files, 'config/stage.json'))).toEqual({
      baseUrl: 'https://stage.example.com',
      apiBaseUrl: 'https://api.stage.example.com',
      demoSut: true,
    });
    const env = text(files, 'src/config/env.ts');
    expect(env).toContain("process.env['NODE_CONFIG_ENV'] = name;");
    expect(env).toContain("const fileConfig = createRequire(import.meta.url)('config') as Config;");
    expect(env).toContain('return process.env[key]?.trim() || fileSetting(fileKey) || fallback;');
    // The .env file keeps the secrets only, so it does not hide the JSON settings.
    expect(text(files, '.env.dev')).not.toMatch(/^BASE_URL=/m);
    expect(text(files, '.env.example')).toContain('config/<env>.json (read with node-config)');
    expect(text(files, 'README.md')).toContain('3. `config/<env>.json` at the project root (see below).');
    expect(text(files, 'README.md')).toContain('(`BASE_URL` →\n`baseUrl`, `API_BASE_URL` → `apiBaseUrl`)');
    expect(text(files, '.env.example')).toContain('(BASE_URL → baseUrl)');
    expect(JSON.parse(text(tree({ config: ['convict'] }, { includeExamples: false }), 'config/dev.json'))).toEqual({
      baseUrl: 'https://dev.example.com',
      apiBaseUrl: 'https://api.dev.example.com',
    });
  });

  it('the convict schema has the keys of the selected settings only', () => {
    const plain = text(tree({ config: ['convict'] }, { includeExamples: false }), 'src/config/env.ts');
    expect(plain).toContain("baseUrl: setting('Base URL of the web application (BASE_URL).'),");
    expect(plain).toContain("fileConfig.validate({ allowed: 'strict' });");
    expect(plain).not.toMatch(/demoSut: setting|logLevel: setting|dbUrl: setting|from 'dotenv'/);
    const full = text(tree({ config: ['convict'], logging: ['winston'], db: ['postgresql'] }), 'src/config/env.ts');
    expect(full).toContain("demoSutPort: setting('Port of the demo app (DEMO_SUT_PORT).', 'port'),");
    expect(full).toContain("logLevel: setting('Level of the logger (LOG_LEVEL).'),");
    expect(full).toContain("dbUrl: setting('URL of the SQL database (DB_URL).'),");
  });

  it('envalid imports only the validators it uses and checks the log levels of the chosen logger', () => {
    const bare = text(tree({ config: ['envalid'] }, { includeExamples: false }), 'src/config/env.ts');
    expect(bare).toContain("import { cleanEnv, url } from 'envalid';");
    expect(bare).not.toContain('LOG_LEVEL');
    const full = text(tree({ config: ['envalid'], logging: ['pino'] }), 'src/config/env.ts');
    expect(full).toContain("import { cleanEnv, port, str, url } from 'envalid';");
    expect(full).toContain("DEMO_SUT_PORT: port({ default: undefined, desc: 'Port of the demo app' }),");
    expect(full).toContain("choices: ['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent']");
    expect(full).toContain('if (invalid.length > 0) throw new Error(`Invalid environment variables: ${invalid.join');
  });

  it('multi-module: config/ at the root, found from the core module', () => {
    const multi = generate(resolveTs({ ...withChoices({ config: ['convict'] }), structure: 'multi' }), TEMPLATES, META);
    expect([...multi.keys()]).toEqual(expect.arrayContaining(['config/dev.json', 'config/stage.json']));
    expect(text(multi, 'framework/framework-core/src/config/env.ts')).toContain(
      "const configFile = resolve(import.meta.dirname, '..', '..', '..', '..', 'config', `${name}.json`);",
    );
  });
});

describe('ReportPortal, Qase and Allure TestOps (plan 7e3)', () => {
  const tree = (choices: Record<string, string[]>, project: Partial<Selection['project']> = {}): FileTree =>
    generate(resolveTs(withChoices(choices, project)), TEMPLATES, META);
  const stateOf = (choices: Record<string, string[]>, id: string) => evaluate(catalog, withChoices(choices))[id];

  it('ReportPortal: a dev dependency, a reporter only with RP_ENABLE=true, the settings in env.ts', () => {
    expect(pkg(withChoices({ reports: ['reportportal'] }))['devDependencies']).toHaveProperty('@reportportal/agent-js-playwright', '5.5.0');
    const files = tree({ reports: ['reportportal'] });
    const config = text(files, 'playwright.config.ts');
    expect(config).toContain("import { reportPortalReporter } from './src/reporting/reportPortal.ts';");
    expect(config).toContain('...reportPortalReporter(env.reportPortal, env.name),');
    const reporter = text(files, 'src/reporting/reportPortal.ts');
    expect(reporter).toContain('if (!settings.enabled) return [];');
    expect(reporter).toContain("'@reportportal/agent-js-playwright',");
    const env = text(files, 'src/config/env.ts');
    expect(env).toContain("enabled: read('RP_ENABLE', 'false') === 'true',");
    expect(env).toContain("launch: read('RP_LAUNCH', 'ts-defaults-node24-single'),");
    expect(env).not.toContain('qaseMode');
    expect(text(files, '.env.example')).toContain('REPORTPORTAL_CLIENT_JS_NO_ANALYTICS=');
    const workflow = text(files, '.github/workflows/tests.yml');
    expect(workflow).toContain("RP_ENABLE: ${{ (github.event_name == 'schedule' || github.event_name == 'workflow_dispatch') && secrets.RP_API_KEY != '' && 'true' || 'false' }}");
    expect(workflow).not.toMatch(/QASE_|ALLURE_/);
    expect(text(files, 'README.md')).toContain('ReportPortal: with `RP_ENABLE=true`');
    expect(text(files, 'tests/reporting/reportportal.spec.ts')).toContain("from '../../src/reporting/reportPortal.ts';");
  });

  it('Qase: the reporter only when QASE_MODE is not off, a linked example test, the local report ignored', () => {
    expect(pkg(withChoices({ tms: ['qase'] }))['devDependencies']).toHaveProperty('playwright-qase-reporter', '2.10.0');
    const files = tree({ tms: ['qase'] });
    expect(text(files, 'playwright.config.ts')).toContain(
      "...(env.qaseMode === 'off' ? [] : [['./src/reporting/qaseReporter.ts', {}] as const]),",
    );
    expect(text(files, 'src/config/env.ts')).toContain("qaseMode: process.env['QASE_MODE']?.trim() || 'off',");
    expect(text(files, 'tests/tms/qase.spec.ts')).toContain("annotation: { type: 'QaseID', description: '1' }");
    expect(text(files, '.gitignore')).toContain('build/qase-report/');
    expect(text(files, '.github/workflows/tests.yml')).toContain(
      "QASE_MODE: ${{ (github.event_name == 'schedule' || github.event_name == 'workflow_dispatch') && secrets.QASE_TESTOPS_API_TOKEN != '' && 'testops' || 'off' }}",
    );
    expect(text(files, 'README.md')).toContain('## Test management');
    const noExamples = tree({ tms: ['qase'] }, { includeExamples: false });
    expect(noExamples.has('tests/tms/qase.spec.ts')).toBe(false);
    expect(text(noExamples, 'README.md')).not.toContain('tests/tms/qase.spec.ts');
  });

  it('envalid checks RP_ENABLE, RP_ENDPOINT and QASE_MODE only when they are chosen', () => {
    const both = text(tree({ config: ['envalid'], reports: ['reportportal'], tms: ['qase'] }), 'src/config/env.ts');
    expect(both).toContain("RP_ENDPOINT: url({ default: undefined, desc: 'API URL of the ReportPortal server' }),");
    expect(both).toContain("choices: ['off', 'report', 'testops'],");
    const none = text(tree({ config: ['envalid'] }), 'src/config/env.ts');
    expect(none).not.toMatch(/RP_|QASE_/);
  });

  it('convict reads the non-secret ReportPortal settings from config/<env>.json, never the API key', () => {
    const env = text(tree({ config: ['convict'], reports: ['reportportal'] }), 'src/config/env.ts');
    expect(env).toContain("rpEnable: setting('Send the results to ReportPortal (RP_ENABLE).', Boolean),");
    expect(env).toContain("rpProject: setting('ReportPortal project (RP_PROJECT).'),");
    expect(env).not.toMatch(/rpApiKey/);
    expect(env).toContain("apiKey: process.env['RP_API_KEY']?.trim() || '',");
  });

  it('Allure TestOps needs allure-playwright and wraps the CI run in allurectl watch', () => {
    expect(stateOf({}, 'allure-testops')?.state).toBe('disabled');
    expect(stateOf({ reports: ['allure-playwright'] }, 'allure-testops')?.state).toBe('enabled');
    const files = tree({ reports: ['allure-playwright'], tms: ['allure-testops'] });
    expect(pkg(withChoices({ reports: ['allure-playwright'], tms: ['allure-testops'] }))['devDependencies']).not.toHaveProperty('allurectl');
    const workflow = text(files, '.github/workflows/tests.yml');
    expect(workflow).toContain('https://github.com/allure-framework/allurectl/releases/download/2.24.3/allurectl_linux_amd64');
    expect(workflow).toContain('if [ -n "$ALLURE_TOKEN" ]; then allurectl watch -- "$@"; else "$@"; fi');
    expect(workflow).toContain('ALLURE_RESULTS: allure-results');
    // The binary is checked against the pinned SHA-256 before it is made executable (FU-3).
    expect(workflow).toMatch(
      /allurectl_linux_amd64\n(?: {10}#.*\n)+ {10}echo "1e357ea587a0c51327eae6a15ba64be5a26eaaebbbae805a9158bf806ff86461 {2}\$RUNNER_TEMP\/allurectl\/allurectl" \| sha256sum -c -\n {10}chmod \+x /,
    );
    expect(workflow).toContain('          set -euo pipefail\n          mkdir -p "$RUNNER_TEMP/allurectl"');
    expect(text(files, 'README.md')).toContain('allurectl watch -- npm test');
    expect([...files.keys()].some((p) => p.includes('tms'))).toBe(false);
  });

  it('the CI secrets reach only the test step: not the job env, the install or the allurectl download', () => {
    // The TMS secrets come with a condition: a pull request run gets an empty value (R-T780).
    const testStep = (workflow: string, secrets: Record<string, string>) => {
      const runStep = workflow.indexOf('      - name: Run the ${{ env.SUITE }} suite');
      expect(runStep).toBeGreaterThan(0);
      const beforeRun = workflow.slice(0, runStep);
      expect(beforeRun).not.toMatch(/secrets\.[A-Z_]+( \|\| '')? \}\}/);
      const runEnv = workflow.slice(runStep, workflow.indexOf('        run:', runStep));
      for (const [secret, value] of Object.entries(secrets)) expect(runEnv).toContain(`          ${secret}: \${{ ${value} }}\n`);
      expect(workflow.match(/secrets\.[A-Z_]+( \|\| '')? \}\}/g)).toHaveLength(Object.keys(secrets).length);
      return beforeRun;
    };
    const rpAllure = text(tree({ reports: ['allure-playwright', 'reportportal'], tms: ['allure-testops'] }), '.github/workflows/tests.yml');
    const beforeRun = testStep(rpAllure, {
      RP_API_KEY: "(github.event_name == 'schedule' || github.event_name == 'workflow_dispatch') && secrets.RP_API_KEY || ''",
      ALLURE_TOKEN: "env.HAS_ALLURE_TOKEN == 'true' && secrets.ALLURE_TOKEN || ''",
    });
    expect(beforeRun).toContain("HAS_ALLURE_TOKEN: ${{ (github.event_name == 'schedule' || github.event_name == 'workflow_dispatch') && secrets.ALLURE_TOKEN != '' }}");
    expect(beforeRun).toContain("if: env.HAS_ALLURE_TOKEN == 'true'");
    testStep(text(tree({ tms: ['qase'] }), '.github/workflows/tests.yml'), {
      QASE_TESTOPS_API_TOKEN: "(github.event_name == 'schedule' || github.event_name == 'workflow_dispatch') && secrets.QASE_TESTOPS_API_TOKEN || ''",
    });
  });

  it('README has no triple blank lines with Allure TestOps and a CI other than GitHub Actions', () => {
    const readme = text(tree({ reports: ['allure-playwright'], tms: ['allure-testops'], ci: ['jenkins'] }), 'README.md');
    expect(readme).toContain('## Test management');
    expect(readme).not.toContain('The GitHub Actions workflow installs allurectl');
    expect(readme).not.toMatch(/\n\n\n/);
  });
});

describe('Xray, Zephyr Scale, TestRail and Azure Test Plans (plan 7e4)', () => {
  const tree = (choices: Record<string, string[]>, project: Partial<Selection['project']> = {}): FileTree =>
    generate(resolveTs(withChoices(choices, project)), TEMPLATES, META);
  const junit = "['junit', { outputFile: 'test-results/junit.xml' }],";
  /** The text of the workflow step named `name`, up to the next step. */
  const step = (workflow: string, name: string): string => {
    const start = workflow.indexOf(`      - name: ${name}`);
    expect(start, name).toBeGreaterThan(0);
    const next = workflow.indexOf('\n      - ', start + 1);
    return workflow.slice(start, next === -1 ? undefined : next);
  };
  /** Every `${{ secrets.X }}` of the workflow is in the env of the step `name`, and nowhere else. */
  const secretsOnlyIn = (workflow: string, name: string, secrets: string[]) => {
    const env = step(workflow, name);
    for (const secret of secrets) expect(env).toContain(`          ${secret}: \${{ secrets.${secret} }}`);
    expect(workflow.match(/secrets\.[A-Z_]+ \}\}/g)).toHaveLength(secrets.length);
  };

  it('Xray, Zephyr Scale and TestRail add no package; their JUnit report is written even without a CI', () => {
    const base = pkg(withChoices({}))['devDependencies'];
    for (const id of ['xray', 'zephyr-scale', 'testrail']) {
      expect(pkg(withChoices({ tms: [id] }))['devDependencies'], id).toEqual(base);
      expect(text(tree({ tms: [id], ci: [] }), 'playwright.config.ts'), id).toContain(junit);
    }
    expect(text(tree({ ci: [] }), 'playwright.config.ts')).not.toContain("'junit'");
    expect(text(tree({}), 'playwright.config.ts')).toContain(junit);
  });

  it('Xray: an example test with test_key and requirements; the workflow imports the report after the tests', () => {
    const files = tree({ tms: ['xray'] });
    const example = text(files, 'tests/tms/xray.spec.ts');
    expect(example).toContain("{ type: 'test_key', description: 'DEMO-1' }");
    expect(example).toContain("{ type: 'requirements', description: 'DEMO-2' }");
    const workflow = text(files, '.github/workflows/tests.yml');
    expect(workflow).toContain("HAS_XRAY: ${{ secrets.XRAY_CLIENT_ID != '' && secrets.XRAY_CLIENT_SECRET != '' }}");
    const upload = step(workflow, 'Import the results into Xray');
    expect(upload).toContain("if: always() && github.event_name != 'pull_request' && env.HAS_XRAY == 'true' && hashFiles('test-results/junit.xml') != ''");
    expect(upload).toContain('https://xray.cloud.getxray.app/api/v2/authenticate');
    expect(upload).toContain('"https://xray.cloud.getxray.app/api/v2/import/execution/junit?projectKey=$XRAY_PROJECT_KEY"');
    expect(upload).toContain('XRAY_PROJECT_KEY: ${{ vars.XRAY_PROJECT_KEY }}');
    secretsOnlyIn(workflow, 'Import the results into Xray', ['XRAY_CLIENT_ID', 'XRAY_CLIENT_SECRET']);
    const readme = text(files, 'README.md');
    expect(readme).toContain('## Test management');
    expect(readme).toContain('tests/tms/xray.spec.ts');
    const noExamples = tree({ tms: ['xray'] }, { includeExamples: false });
    expect(noExamples.has('tests/tms/xray.spec.ts')).toBe(false);
    expect(text(noExamples, 'README.md')).not.toContain('tests/tms/xray.spec.ts');
  });

  it('Zephyr Scale: no files of its own; the workflow sends the zipped report with autoCreateTestCases', () => {
    const files = tree({ tms: ['zephyr-scale'] });
    expect([...files.keys()].some((p) => p.includes('tms'))).toBe(false);
    const workflow = text(files, '.github/workflows/tests.yml');
    expect(workflow).toContain("HAS_ZEPHYR_TOKEN: ${{ secrets.ZEPHYR_TOKEN != '' }}");
    const upload = step(workflow, 'Send the results to Zephyr Scale');
    expect(upload).toContain('zip -j');
    expect(upload).toContain('/v2/automations/executions/junit?projectKey=$ZEPHYR_PROJECT_KEY&autoCreateTestCases=true');
    secretsOnlyIn(workflow, 'Send the results to Zephyr Scale', ['ZEPHYR_TOKEN']);
    expect(text(files, 'README.md')).toContain('PROJ_T12_');
  });

  it('TestRail: an example test with test_id; trcli 1.16.1 matches the case by that property', () => {
    const files = tree({ tms: ['testrail'] });
    expect(text(files, 'tests/tms/testrail.spec.ts')).toContain("annotation: { type: 'test_id', description: 'C1' }");
    const workflow = text(files, '.github/workflows/tests.yml');
    expect(workflow).toContain("HAS_TESTRAIL_API_KEY: ${{ secrets.TESTRAIL_API_KEY != '' }}");
    expect(workflow).toContain('uses: actions/setup-python@v7');
    const upload = step(workflow, 'Send the results to TestRail');
    expect(upload).toContain('pip install trcli==1.16.1');
    expect(upload).toContain('parse_junit -f test-results/junit.xml --case-matcher property');
    // trcli reads the key from TR_CLI_KEY (plan z1): the secret is in the env of this step and nowhere else.
    expect(upload).toContain('          TR_CLI_KEY: ${{ secrets.TESTRAIL_API_KEY }}');
    expect(workflow.match(/secrets\.[A-Z_]+ \}\}/g)).toHaveLength(1);
    expect(text(files, 'README.md')).toContain('--case-matcher property');
  });

  it('Azure Test Plans: a dev dependency, a reporter only with AZURE_TEST_PLAN_ID, the settings in env.ts', () => {
    expect(pkg(withChoices({ tms: ['azure-test-plans'] }))['devDependencies']).toHaveProperty(
      '@alex_neo/playwright-azure-reporter',
      '1.23.0',
    );
    const files = tree({ tms: ['azure-test-plans'] });
    const config = text(files, 'playwright.config.ts');
    expect(config).toContain("import { azureTestPlansReporter } from './src/reporting/azureTestPlans.ts';");
    expect(config).toContain('...azureTestPlansReporter(env.azureTestPlans, env.name),');
    const reporter = text(files, 'src/reporting/azureTestPlans.ts');
    expect(reporter).toContain("if (settings.planId === '') return [];");
    expect(reporter).toContain("testCaseIdZone: 'annotation',");
    const env = text(files, 'src/config/env.ts');
    expect(env).toContain("planId: read('AZURE_TEST_PLAN_ID', '').replace(/^none$/i, ''),");
    expect(env).toContain("token: process.env['AZURE_DEVOPS_TOKEN']?.trim() || '',");
    expect(text(files, '.env.example')).toContain('AZURE_TEST_PLAN_ID=');
    expect(text(files, 'tests/tms/azureTestPlans.spec.ts')).toContain("annotation: { type: 'TestCase', description: '1' }");
    const workflow = text(files, '.github/workflows/tests.yml');
    const run = step(workflow, 'Run the ${{ env.SUITE }} suite');
    expect(run).toContain("          AZURE_DEVOPS_TOKEN: ${{ (github.event_name == 'schedule' || github.event_name == 'workflow_dispatch') && secrets.AZURE_DEVOPS_TOKEN || '' }}");
    expect(workflow.replace(run, '')).not.toContain('secrets.AZURE_DEVOPS_TOKEN');
    expect(workflow.match(/secrets\.[A-Z_]+/g)).toEqual(['secrets.AZURE_DEVOPS_TOKEN', 'secrets.AZURE_DEVOPS_TOKEN']);
    // Without the secret (a pull request from a fork) the plan stays empty, so the reporter is off instead of failing the run.
    expect(workflow).toContain("AZURE_TEST_PLAN_ID: ${{ !((github.event_name == 'schedule' || github.event_name == 'workflow_dispatch') && secrets.AZURE_DEVOPS_TOKEN != '') && 'none' || vars.AZURE_TEST_PLAN_ID }}");
    expect(text(files, 'README.md')).toContain('AZURE_TEST_PLAN_ID');
    expect(tree({ tms: ['azure-test-plans'] }, { includeExamples: false }).has('tests/tms/azureTestPlans.spec.ts')).toBe(false);
  });

  it('Azure Pipelines passes the job access token and the test plan of the run to the reporter', () => {
    const pipeline = text(tree({ tms: ['azure-test-plans'], ci: ['azure-pipelines'] }), 'azure-pipelines.yml');
    expect(pipeline).toContain('  - name: testPlan');
    expect(pipeline).toContain('AZURE_DEVOPS_TOKEN: $(System.AccessToken)');
    expect(pipeline).toContain('AZURE_DEVOPS_AUTH_TYPE: accessToken');
    expect(pipeline).toContain("${{ if ne(parameters.testPlan, 'none') }}:");
    expect(text(tree({ ci: ['azure-pipelines'] }), 'azure-pipelines.yml')).not.toMatch(/AZURE_DEVOPS|testPlan/);
  });

  it('envalid and convict know the Azure DevOps settings; the token stays in the environment', () => {
    const envalid = text(tree({ config: ['envalid'], tms: ['azure-test-plans'] }), 'src/config/env.ts');
    expect(envalid).toContain("AZURE_DEVOPS_ORG_URL: url({ default: undefined, desc: 'URL of the Azure DevOps organization' }),");
    expect(envalid).toContain("choices: ['pat', 'accessToken'],");
    expect(text(tree({ config: ['envalid'] }), 'src/config/env.ts')).not.toContain('AZURE_');
    const convict = text(tree({ config: ['convict'], tms: ['azure-test-plans'] }), 'src/config/env.ts');
    expect(convict).toContain("azureTestPlanId: setting('Azure Test Plans plan that receives the results (AZURE_TEST_PLAN_ID).'),");
    expect(convict).not.toMatch(/azureDevopsToken/);
  });

  it('README has no triple blank lines with each of them and a CI other than GitHub Actions', () => {
    for (const id of ['xray', 'zephyr-scale', 'testrail', 'azure-test-plans']) {
      const readme = text(tree({ tms: [id], ci: ['jenkins'] }), 'README.md');
      expect(readme, id).toContain('## Test management');
      expect(readme, id).not.toMatch(/\n\n\n/);
      expect(text(tree({ tms: [id], ci: ['jenkins'] }), 'playwright.config.ts'), id).toContain(junit);
    }
  });
});

describe('patterns, ADRs, AGENTS.md and Object Mother (plan 7f1a)', () => {
  const tree = (choices: Record<string, string[]>, project: Partial<Selection['project']> = {}, structure: Selection['structure'] = 'single'): FileTree =>
    generate(resolveTs({ ...withChoices(choices, project), structure }), TEMPLATES, META);

  it('the patterns step lists the built-in patterns and chooses ADRs and AGENTS.md by default', () => {
    const step = catalog.steps.find((s) => s.id === 'patterns')!;
    expect(step.select).toBe('multi');
    expect(step.defaults?.map((d) => d.id)).toEqual([
      'page-object', 'base-page', 'page-component', 'driver-factory', 'fixtures', 'service-object', 'test-isolation', 'config-module', 'reporters',
    ]);
    const options = catalog.options.filter((o) => o.step === 'patterns');
    expect(options.map((o) => [o.id, o.default === true])).toEqual([
      ['adr', true],
      ['agents-md', true],
      ['object-mother', false],
      ['page-fixtures', false],
    ]);
    expect(defaultSelection(catalog, defaults.project).choices['patterns']).toEqual(['adr', 'agents-md']);
  });

  it('nothing of the step is written when no option of it is chosen; the README still lists the built-in patterns', () => {
    const files = tree({});
    expect([...files.keys()].filter((p) => /^docs\/adr\/|AGENTS\.md|CLAUDE\.md|userMother|pageFixtures/.test(p))).toEqual([]);
    const readme = text(files, 'README.md');
    expect(readme).toContain('## Architecture and patterns');
    expect(readme).toContain('### Built-in patterns');
    expect(readme).toContain('### Deliberately not used');
    for (const optional of ['### Page fixtures', '### Object Mother', '### Instructions for coding agents', '### Architecture decision records']) expect(readme).not.toContain(optional);
  });

  it('the README describes page objects and per-file sessions only when the examples generate them', () => {
    const architecture = (md: string): string => md.slice(md.indexOf('## Architecture and patterns')).split(/\n## /)[0]!;
    const bare = architecture(text(tree({ web: ['selenium-webdriver'], runner: ['vitest'], api: ['fetch'] }, { includeExamples: false }), 'README.md'));
    expect(bare).not.toMatch(/src\/pages\/|\*\*Page Object\*\*|Singleton WebDriver|spec file starts/);
    expect(bare).toContain('- **Test isolation**: the test files run in parallel worker processes and share no state.');
    const examples = architecture(text(tree({ web: ['selenium-webdriver'], runner: ['vitest'], api: ['fetch'] }), 'README.md'));
    expect(examples).toContain('**Page Object**');
    expect(examples).toMatch(/Selenium WebDriver spec file starts its own browser session in `beforeAll`/);
  });

  it('ADRs: one MADR record per step with a choice, listed in docs/adr/README.md; versions pinned in package.json', () => {
    const files = tree({ patterns: ['adr'] });
    const records = [...files.keys()].filter((p) => p.startsWith('docs/adr/')).sort();
    expect(records[0]).toBe('docs/adr/0001-build.md');
    expect(records).toContain('docs/adr/README.md');
    expect(records.some((p) => /^docs\/adr\/\d{4}-patterns\.md$/.test(p))).toBe(true);
    const index = text(files, 'docs/adr/README.md');
    expect(index).toContain('| 0001 | [Node.js version: Node.js 24 LTS](0001-build.md) | accepted |');
    const build = text(files, 'docs/adr/0001-build.md');
    expect(build).toMatch(/^---\nstatus: accepted\ndate: \d{4}-\d{2}-\d{2}\n/);
    expect(build).toContain('* Node.js 24 LTS (chosen)');
    expect(build).toContain('* Node.js 22 LTS');
    expect(build).toContain('the versions are pinned in `package.json`');
    expect(build).not.toMatch(/pom\.xml|Maven|Gradle|mvnw/);
    expect(text(files, 'README.md')).toContain('### Architecture decision records');
    expect(tree({ patterns: ['adr'] }, {}, 'multi').has('docs/adr/README.md')).toBe(true);
    const patternsRecord = (f: FileTree): string => text(f, [...f.keys()].find((p) => /^docs\/adr\/\d{4}-patterns\.md$/.test(p))!);
    expect(patternsRecord(files)).toContain('* Fixtures (dependency injection): ');
    const vitest = tree({ patterns: ['adr'], runner: ['vitest'], web: ['selenium-webdriver'], api: ['fetch'] });
    expect(patternsRecord(vitest)).not.toContain('Fixtures (dependency injection)');
  });

  it('AGENTS.md: the commands of the package manager, the layout and the conventions; CLAUDE.md imports it', () => {
    const files = tree({ patterns: ['agents-md'], quality: ['eslint', 'prettier'] });
    const agents = text(files, 'AGENTS.md');
    expect(agents).toContain('`npm run test:smoke`');
    expect(agents).toContain('`npm run typecheck`, `npm run lint` and `npm run format:check`');
    expect(agents).toContain('`src/pages/`');
    expect(agents).toContain("{ tag: '@smoke' }");
    expect(agents).not.toMatch(/mvnw|pom\.xml|Thread\.sleep|ADR/);
    expect(Buffer.byteLength(agents)).toBeLessThan(8192);
    expect(text(files, 'CLAUDE.md').split('\n')[0]).toBe('@AGENTS.md');
    expect(text(files, 'README.md')).toContain('### Instructions for coding agents');

    const yarnMulti = text(tree({ patterns: ['agents-md', 'adr'], buildtool: ['yarn'] }, {}, 'multi'), 'AGENTS.md');
    expect(yarnMulti).toContain('`yarn run test:smoke`');
    expect(yarnMulti).toContain('`framework/framework-core/`');
    expect(yarnMulti).toContain('`docs/adr/`');
  });

  it('AGENTS.md stays under 8 KiB with every module and many options', () => {
    const full = readCombo(join(ROOT, 'harness', 'combos', 'ts-pnpm-full-multi.json')).selection as Selection;
    const selection = { ...full, choices: { ...full.choices, patterns: ['adr', 'agents-md', 'object-mother'] } };
    expect(Buffer.byteLength(text(generate(resolveTs(selection), TEMPLATES, META), 'AGENTS.md'))).toBeLessThan(8192);
  });

  it('Object Mother: personas on the run id, on Faker or on the Fishery factory, with a smoke spec', () => {
    const plain = tree({ patterns: ['object-mother'] });
    const mother = text(plain, 'src/data/userMother.ts');
    expect(mother).toContain("import { env } from '../config/env.ts';");
    expect(mother).toContain('export const UserMother = {');
    expect(text(plain, 'src/config/env.ts')).toContain('runId,');
    const spec = text(plain, 'tests/data/userMother.spec.ts');
    expect(spec).toContain("from '../../src/data/userMother.ts'");
    expect(spec.match(/tag: '@smoke'/g)).toHaveLength(1);
    expect(text(plain, 'README.md')).toContain('### Object Mother');

    expect(text(tree({ patterns: ['object-mother'], data: ['faker'] }), 'src/data/userMother.ts')).toContain(
      "import { newUser, type TestUser as User } from './users.ts';",
    );
    expect(text(tree({ patterns: ['object-mother'], data: ['faker', 'fishery'] }), 'src/data/userMother.ts')).toContain(
      "import { userFactory, type User } from './factories.ts';",
    );
    expect(tree({ patterns: ['object-mother'] }, { includeExamples: false }).has('tests/data/userMother.spec.ts')).toBe(false);
    expect(text(tree({ patterns: ['object-mother'] }), 'README.md')).toContain('- **Service Object**: `UsersApi`');
    const bareReadme = text(tree({ patterns: ['object-mother'] }, { includeExamples: false }), 'README.md');
    expect(bareReadme).not.toContain('UsersApi');
    expect(bareReadme).toContain('built on `ApiClient`');
    const multi = tree({ patterns: ['object-mother'] }, {}, 'multi');
    expect(multi.has('framework/framework-core/src/data/userMother.ts')).toBe(true);
    expect(multi.has('framework/framework-core/tests/data/userMother.spec.ts')).toBe(true);
  });
});

describe('hardware and QAT (plan 7f1b)', () => {
  const ALL = ['modbus-serial', 'mqtt', 'node-opcua', 'net-snmp', 'scpi-socket', 'serialport'];
  const hardware = { hardware: ALL };
  const tree = (ids: string[], project: Partial<Selection['project']> = {}, extra: Record<string, string[]> = {}): FileTree =>
    generate(resolveTs(withChoices({ hardware: ids, ...extra }, project)), TEMPLATES, META);
  const QAT = ['src/hardware/qat/device.ts', 'src/hardware/qat/evidence.ts', 'src/hardware/qat/limits.ts', 'src/hardware/qat/testRecord.ts'];
  const OWN: Record<string, string[]> = {
    'modbus-serial': ['src/hardware/modbus/modbusDevice.ts', 'src/hardware/modbus/modbusSimulator.ts'],
    mqtt: ['src/hardware/mqtt/mqttDevice.ts', 'src/hardware/mqtt/mqttSimulator.ts'],
    'node-opcua': ['src/hardware/opcua/opcUaDevice.ts', 'src/hardware/opcua/opcUaSimulator.ts'],
    'net-snmp': ['src/hardware/snmp/snmpDevice.ts', 'src/hardware/snmp/snmpSimulator.ts'],
    'scpi-socket': ['src/hardware/scpi/scpiInstrument.ts', 'src/hardware/scpi/scpiSimulator.ts'],
    serialport: ['src/hardware/serial/serialDevice.ts', 'src/hardware/serial/serialSimulator.ts'],
  };
  const SPEC: Record<string, string> = {
    'modbus-serial': 'tests/hardware/modbus.spec.ts',
    mqtt: 'tests/hardware/mqtt.spec.ts',
    'node-opcua': 'tests/hardware/opcua.spec.ts',
    'net-snmp': 'tests/hardware/snmp.spec.ts',
    'scpi-socket': 'tests/hardware/scpi.spec.ts',
    serialport: 'tests/hardware/serial.spec.ts',
  };
  const hardwarePaths = (files: FileTree): string[] => [...files.keys()].filter((p) => p.includes('hardware')).sort();

  it('the hardware step comes after the databases, optional and multi-select, with the protocols and instruments groups', () => {
    const ids = catalog.steps.map((s) => s.id);
    expect(ids.indexOf('hardware')).toBe(ids.indexOf('db') + 1);
    const step = catalog.steps.find((s) => s.id === 'hardware')!;
    expect(step.select).toBe('multi');
    expect(step.required).toBe(false);
    expect(step.groups?.map((g) => g.id)).toEqual(['protocols', 'instruments']);
    const options = catalog.options.filter((o) => o.step === 'hardware');
    expect(options.map((o) => [o.id, o.group]).sort()).toEqual([
      ['modbus-serial', 'protocols'],
      ['mqtt', 'protocols'],
      ['net-snmp', 'protocols'],
      ['node-opcua', 'protocols'],
      ['scpi-socket', 'instruments'],
      ['serialport', 'instruments'],
    ]);
    expect(defaultSelection(catalog, defaults.project).choices['hardware'] ?? []).toEqual([]);
  });

  it('pins the libraries; the SCPI socket adds no package; the broker of the MQTT simulator is a dependency', () => {
    const manifest = pkg(withChoices(hardware));
    expect(manifest['dependencies']).toMatchObject({
      aedes: '2.1.0',
      'modbus-serial': '8.0.25',
      mqtt: '5.17.0',
      'net-snmp': '3.29.3',
      'node-opcua': '2.193.0',
      serialport: '13.0.0',
    });
    expect(manifest['devDependencies']).toMatchObject({ '@types/net-snmp': '3.23.0' });
    expect(pkg(withChoices({ hardware: ['scpi-socket'] }))['dependencies']).toEqual({ dotenv: '18.0.10' });
  });

  it('serialport and modbus-serial never run the install script of the native serial binding (npm and pnpm)', () => {
    for (const id of ['serialport', 'modbus-serial']) {
      expect(pkg(withChoices({ hardware: [id] }))['allowScripts'], id).toEqual({ '@serialport/bindings-cpp': false });
    }
    const pnpm = generate(resolveTs(withChoices({ hardware: ['serialport'], buildtool: ['pnpm'] })), TEMPLATES, META);
    expect(text(pnpm, 'pnpm-workspace.yaml')).toContain("allowBuilds:\n  '@serialport/bindings-cpp': false\n");
    for (const id of ['mqtt', 'node-opcua', 'net-snmp', 'scpi-socket']) expect(pkg(withChoices({ hardware: [id] })), id).not.toHaveProperty('allowScripts');
  });

  it('MQTT and OPC UA warn on Node.js 22 (their packages need a newer 22.x)', () => {
    const on22 = evaluate(catalog, withChoices({ ...hardware, build: ['node-22'] }));
    for (const id of ['mqtt', 'node-opcua']) {
      const state = on22[id];
      expect(state?.state, id).toBe('enabled');
      expect(state?.state === 'enabled' ? state.warnings.map((w) => w.en) : [], id).toEqual([expect.stringContaining('22.')]);
    }
    const on24 = evaluate(catalog, withChoices(hardware));
    for (const id of ALL) expect(on24[id]?.state === 'enabled' ? on24[id].warnings : ['not enabled'], id).toEqual([]);
  });

  it('writes the devices and simulators always and the specs only with the examples', () => {
    const own = Object.values(OWN).flat();
    expect(hardwarePaths(tree(ALL))).toEqual([...QAT, ...own, 'tests/hardware/qatCore.spec.ts', ...Object.values(SPEC)].sort());
    const bare = hardwarePaths(tree(ALL, { includeExamples: false }));
    expect(bare).toEqual([...QAT, ...own].sort());
  });

  it('each option writes the QAT core and only its own files', () => {
    for (const id of ALL) {
      expect(hardwarePaths(tree([id])), id).toEqual([...QAT, ...OWN[id]!, 'tests/hardware/qatCore.spec.ts', SPEC[id]!].sort());
    }
    expect(hardwarePaths(tree([]))).toEqual([]);
  });

  it('the specs take test and expect from the fixtures with pino, from Playwright Test without', () => {
    const logged = tree(['mqtt'], {}, { logging: ['pino'] });
    expect(text(logged, 'tests/hardware/mqtt.spec.ts')).toContain("import { expect, test } from '../../src/fixtures.ts';");
    const plain = tree(['mqtt']);
    expect(text(plain, 'tests/hardware/mqtt.spec.ts')).toContain("import { expect, test } from '@playwright/test';");
    expect(text(plain, 'tests/hardware/mqtt.spec.ts')).toContain("import { finishAndAssert } from '../../src/hardware/qat/evidence.ts';");
    expect(text(plain, 'src/hardware/qat/evidence.ts')).toContain("test.info().attach(`QAT record ${record.procedure}`");
  });

  it('multi-module: the devices in the hardware module, the specs in its test module', () => {
    const files = generate(resolveTs({ ...withChoices(hardware), structure: 'multi' }), TEMPLATES, META);
    const paths = [...files.keys()];
    expect(paths).toEqual(
      expect.arrayContaining([
        ...[...QAT, ...Object.values(OWN).flat()].map((p) => `framework/framework-hardware/${p}`),
        ...['qatCore', 'modbus', 'mqtt', 'opcua', 'scpi', 'serial', 'snmp'].map((n) => `tests/hardware-tests/${n}.spec.ts`),
      ]),
    );
    expect(text(files, 'tests/hardware-tests/modbus.spec.ts')).toContain(
      "from '@ts-defaults-node24-single/framework-hardware/hardware/modbus/modbusDevice.ts';",
    );
  });

  it('the README describes the QAT core, the bench and each library; the module table lists the hardware modules', () => {
    const readme = text(tree(ALL), 'README.md');
    expect(readme).toContain('## Hardware and QAT');
    for (const name of ['**Modbus TCP**', '**MQTT**', '**OPC UA**', '**SNMP**', '**SCPI**', '**Serial port**']) expect(readme).toContain(name);
    for (const variable of ['QAT_STATION', 'QAT_OPERATOR', 'QAT_RECORDS_DIR']) expect(readme).toContain(variable);
    expect(readme).toContain('`src/hardware/`');
    expect(text(tree(['scpi-socket']), 'README.md')).not.toContain('**Modbus TCP**');
    expect(text(tree([]), 'README.md')).not.toContain('## Hardware and QAT');
    const multiReadme = text(generate(resolveTs({ ...withChoices(hardware), structure: 'multi' }), TEMPLATES, META), 'README.md');
    expect(multiReadme).toContain('| `framework/framework-hardware/` | `@ts-defaults-node24-single/framework-hardware` | devices, simulators and the QAT core (`src/hardware/`) |');
    expect(multiReadme).toContain('| `tests/hardware-tests/` | `@ts-defaults-node24-single/hardware-tests` | hardware and QAT specs |');
  });
});

describe('utilities (plan 7f1c1)', () => {
  const ALL = ['lodash', 'dayjs', 'cheerio', 'pdfjs-dist', 'jose', 'ssh2', 'msw', 'sinon'];
  const tree = (ids: string[], project: Partial<Selection['project']> = {}, extra: Record<string, string[]> = {}): FileTree =>
    generate(resolveTs(withChoices({ utilities: ids, ...extra }, project)), TEMPLATES, META);
  const SPEC: Record<string, string> = {
    lodash: 'tests/utilities/lodash.spec.ts',
    dayjs: 'tests/utilities/dayjs.spec.ts',
    cheerio: 'tests/utilities/cheerio.spec.ts',
    'pdfjs-dist': 'tests/utilities/pdf.spec.ts',
    jose: 'tests/utilities/jose.spec.ts',
    ssh2: 'tests/utilities/ssh.spec.ts',
    msw: 'tests/utilities/msw.spec.ts',
    sinon: 'tests/utilities/sinon.spec.ts',
  };
  const OWN: Record<string, string[]> = { 'pdfjs-dist': ['src/utilities/pdf.ts'], ssh2: ['src/utilities/ssh.ts', 'src/utilities/sshTestServer.ts'] };
  const utilityPaths = (files: FileTree): string[] => [...files.keys()].filter((p) => p.includes('utilities/')).sort();

  it('the utilities step comes after the reports, optional and multi-select, with groups and the built-in helpers', () => {
    const ids = catalog.steps.map((s) => s.id);
    expect(ids.indexOf('utilities')).toBe(ids.indexOf('reports') + 1);
    expect(ids.indexOf('tms')).toBe(ids.indexOf('utilities') + 1);
    const step = catalog.steps.find((s) => s.id === 'utilities')!;
    expect(step.select).toBe('multi');
    expect(step.required).toBe(false);
    expect(step.groups?.map((g) => g.id)).toEqual(['helpers', 'documents', 'security', 'ssh', 'mocks', 'cloud', 'mail']);
    expect(step.defaults?.map((d) => d.id)).toEqual(['waiting', 'retries', 'crypto', 'files']);
    const options = catalog.options.filter((o) => o.step === 'utilities' && ALL.includes(o.id));
    expect(options.map((o) => [o.id, o.group]).sort()).toEqual([
      ['cheerio', 'documents'],
      ['dayjs', 'helpers'],
      ['jose', 'security'],
      ['lodash', 'helpers'],
      ['msw', 'mocks'],
      ['pdfjs-dist', 'documents'],
      ['sinon', 'mocks'],
      ['ssh2', 'ssh'],
    ]);
    expect(defaultSelection(catalog, defaults.project).choices['utilities'] ?? []).toEqual([]);
  });

  it('pins the libraries: the ones of src/ and the specs as dependencies, the mocks and the types as dev dependencies', () => {
    const manifest = pkg(withChoices({ utilities: ALL }));
    expect(manifest['dependencies']).toEqual({
      cheerio: '1.2.0',
      dayjs: '1.11.23',
      dotenv: '18.0.10',
      jose: '6.3.1',
      lodash: '4.18.1',
      'pdfjs-dist': '6.5.438',
      ssh2: '1.17.0',
    });
    expect(manifest['devDependencies']).toMatchObject({
      '@types/lodash': '4.17.28',
      '@types/sinon': '22.0.2',
      '@types/ssh2': '1.15.6',
      msw: '3.0.10',
      sinon: '22.1.0',
    });
  });

  it('ssh2 never runs its install script nor that of cpu-features (npm and pnpm); the other utilities run none', () => {
    expect(pkg(withChoices({ utilities: ['ssh2'] }))['allowScripts']).toEqual({ 'cpu-features': false, ssh2: false });
    const pnpm = generate(resolveTs(withChoices({ utilities: ['ssh2'], buildtool: ['pnpm'] })), TEMPLATES, META);
    expect(text(pnpm, 'pnpm-workspace.yaml')).toContain("allowBuilds:\n  'cpu-features': false\n  'ssh2': false\n");
    for (const id of ALL.filter((i) => i !== 'ssh2')) expect(pkg(withChoices({ utilities: [id] })), id).not.toHaveProperty('allowScripts');
  });

  it('pdf.js and MSW warn on Node.js 22 (they need a newer 22.x); the others do not', () => {
    const on22 = evaluate(catalog, withChoices({ utilities: ALL, build: ['node-22'] }));
    for (const id of ALL) {
      const state = on22[id];
      expect(state?.state, id).toBe('enabled');
      const warnings = state?.state === 'enabled' ? state.warnings.map((w) => w.en) : [];
      expect(warnings, id).toEqual(['pdfjs-dist', 'msw'].includes(id) ? [expect.stringContaining('22.1')] : []);
    }
    const on24 = evaluate(catalog, withChoices({ utilities: ALL }));
    for (const id of ALL) expect(on24[id]?.state === 'enabled' ? on24[id].warnings : ['not enabled'], id).toEqual([]);
  });

  it('writes the helpers of pdf.js and ssh2 always and one spec per library only with the examples', () => {
    expect(utilityPaths(tree(ALL))).toEqual([...Object.values(OWN).flat(), ...Object.values(SPEC)].sort());
    expect(utilityPaths(tree(ALL, { includeExamples: false }))).toEqual(Object.values(OWN).flat().sort());
    for (const id of ALL) expect(utilityPaths(tree([id])), id).toEqual([...(OWN[id] ?? []), SPEC[id]!].sort());
    expect(utilityPaths(tree([]))).toEqual([]);
  });

  it('the specs take test and expect from the fixtures with pino, from Playwright Test without; ssh2 is imported as a CommonJS default', () => {
    const logged = tree(['jose'], {}, { logging: ['pino'] });
    expect(text(logged, 'tests/utilities/jose.spec.ts')).toContain("import { expect, test } from '../../src/fixtures.ts';");
    const plain = tree(ALL);
    for (const spec of Object.values(SPEC)) expect(text(plain, spec), spec).toContain("import { expect, test } from '@playwright/test';");
    expect(text(plain, 'tests/utilities/pdf.spec.ts')).toContain("import { pdfText } from '../../src/utilities/pdf.ts';");
    expect(text(plain, 'src/utilities/ssh.ts')).toContain("import ssh2 from 'ssh2';");
    expect(text(plain, 'tests/utilities/msw.spec.ts')).toContain("server.listen({ onUnhandledFrame: 'error' })");
  });

  it('multi-module: the helpers and the specs in the core module', () => {
    const files = generate(resolveTs({ ...withChoices({ utilities: ALL }), structure: 'multi' }), TEMPLATES, META);
    const paths = [...files.keys()];
    expect(paths).toEqual(
      expect.arrayContaining([
        ...Object.values(OWN).flat().map((p) => `framework/framework-core/${p}`),
        ...Object.values(SPEC).map((p) => `framework/framework-core/${p}`),
      ]),
    );
    expect(text(files, 'framework/framework-core/tests/utilities/ssh.spec.ts')).toContain("import { SshClient } from '../../src/utilities/ssh.ts';");
  });

  it('the README describes the built-in helpers and each chosen library', () => {
    const readme = text(tree(ALL), 'README.md');
    expect(readme).toContain('## Utilities');
    for (const name of ['expect.poll', 'toPass', 'retries', 'node:crypto', 'node:fs/promises']) expect(readme).toContain(name);
    for (const name of ['### lodash', '### Day.js', '### cheerio', '### pdf.js', '### jose', '### ssh2', '### Mock Service Worker', '### Sinon']) {
      expect(readme).toContain(name);
    }
    expect(readme).toContain('`src/utilities/`');
    expect(text(tree(['jose']), 'README.md')).not.toContain('### lodash');
    expect(text(tree([]), 'README.md')).not.toContain('## Utilities');
  });

  it('"Added by the chosen options" lists utilities only when they add files (a helper or an example spec)', () => {
    const heading = 'Added by the chosen options';
    const readme = (ids: string[], includeExamples: boolean): string => text(tree(ids, { includeExamples }), 'README.md');
    expect(readme([], false)).not.toContain(heading);
    expect(readme(['lodash', 'msw'], false)).not.toContain(heading);
    expect(readme(['lodash'], true)).toContain(heading);
    expect(readme(['ssh2'], false)).toContain(heading);
    expect(readme(['pdfjs-dist'], false)).toContain(heading);
  });
});

describe('cloud storage and mail (plan 7f1c2)', () => {
  const ALL = ['aws-sdk-s3', 'minio', 'azure-storage-blob', 'google-cloud-storage', 'nodemailer', 'mailpit'];
  const DOCKER = ALL.filter((id) => id !== 'nodemailer');
  const tree = (ids: string[], project: Partial<Selection['project']> = {}, extra: Record<string, string[]> = {}): FileTree =>
    generate(resolveTs(withChoices({ utilities: ids, ...extra }, project)), TEMPLATES, META);
  const SPEC: Record<string, string> = {
    'aws-sdk-s3': 'tests/utilities/s3.spec.ts',
    minio: 'tests/utilities/minio.spec.ts',
    'azure-storage-blob': 'tests/utilities/azureBlob.spec.ts',
    'google-cloud-storage': 'tests/utilities/gcs.spec.ts',
    nodemailer: 'tests/utilities/nodemailer.spec.ts',
    mailpit: 'tests/utilities/mailpit.spec.ts',
  };
  const OWN: Record<string, string[]> = {
    'aws-sdk-s3': ['src/utilities/s3.ts', 'src/utilities/s3TestServer.ts'],
    minio: ['src/utilities/s3TestServer.ts'],
    mailpit: ['src/utilities/mailpit.ts'],
  };
  const DOCKER_RUNTIME = 'src/docker/dockerRuntime.ts';
  const LOCAL_CONTAINER = 'src/docker/localContainer.ts';
  const paths = (files: FileTree): string[] => [...files.keys()].filter((p) => p.includes('utilities/') || p.includes('docker/')).sort();
  const unique = (list: string[]): string[] => [...new Set(list)].sort();

  it('adds the groups Cloud storage and Mail to the utilities step', () => {
    const step = catalog.steps.find((s) => s.id === 'utilities')!;
    expect(step.groups?.find((g) => g.id === 'cloud')?.title.en).toBe('Cloud storage');
    expect(step.groups?.find((g) => g.id === 'mail')?.title.en).toBe('Mail');
    const options = catalog.options.filter((o) => o.step === 'utilities' && ALL.includes(o.id));
    expect(options.map((o) => [o.id, o.group]).sort()).toEqual([
      ['aws-sdk-s3', 'cloud'],
      ['azure-storage-blob', 'cloud'],
      ['google-cloud-storage', 'cloud'],
      ['mailpit', 'mail'],
      ['minio', 'cloud'],
      ['nodemailer', 'mail'],
    ]);
    expect(catalog.options.filter((o) => o.step === 'utilities').length).toBe(14);
  });

  it('pins the clients as dependencies and Testcontainers with its modules as dev dependencies', () => {
    const manifest = pkg(withChoices({ utilities: ALL }));
    expect(manifest['dependencies']).toEqual({
      '@aws-sdk/client-s3': '3.1189.0',
      '@azure/storage-blob': '12.34.0',
      '@google-cloud/storage': '9.0.0',
      dotenv: '18.0.10',
      'google-auth-library': '11.4.0',
      minio: '8.0.7',
      nodemailer: '10.6.6',
    });
    expect(manifest['devDependencies']).toMatchObject({
      '@testcontainers/azurite': '12.2.2',
      '@testcontainers/gcloud': '12.2.2',
      testcontainers: '12.2.2',
    });
    expect(manifest['devDependencies']).not.toHaveProperty('@types/nodemailer');
    expect(pkg(withChoices({ utilities: ['nodemailer'] }))['devDependencies']).not.toHaveProperty('testcontainers');
    expect(pkg(withChoices({ utilities: ['mailpit'] }))['dependencies']).toEqual({ dotenv: '18.0.10' });
  });

  it('Google Cloud Storage takes the project google-auth-library (one copy, so the pass-through client type fits)', () => {
    expect(pkg(withChoices({ utilities: ['google-cloud-storage'] }))['overrides']).toEqual({
      '@google-cloud/storage': { 'google-auth-library': '$google-auth-library' },
    });
    const pnpm = generate(resolveTs(withChoices({ utilities: ['google-cloud-storage'], buildtool: ['pnpm'] })), TEMPLATES, META);
    expect(text(pnpm, 'pnpm-workspace.yaml')).toContain("overrides:\n  '@google-cloud/storage>google-auth-library': 11.4.0\n");
    const yarn = JSON.parse(text(generate(resolveTs(withChoices({ utilities: ['google-cloud-storage'], buildtool: ['yarn'] })), TEMPLATES, META), 'package.json')) as Record<string, unknown>;
    expect(yarn['resolutions']).toEqual({ '@google-cloud/storage/google-auth-library': '11.4.0' });
    expect(pkg(withChoices({ utilities: ['aws-sdk-s3', 'minio', 'azure-storage-blob', 'nodemailer', 'mailpit'] }))).not.toHaveProperty('overrides');
  });

  it('the container options add test:docker and block the install scripts of the Testcontainers dependencies; Nodemailer does neither', () => {
    for (const id of DOCKER) {
      const manifest = pkg(withChoices({ utilities: [id] }));
      expect((manifest['scripts'] as Record<string, string>)['test:docker'], id).toBe('playwright test --grep @docker --workers=1');
      expect(manifest['allowScripts'], id).toEqual({ 'cpu-features': false, protobufjs: false, ssh2: false });
    }
    const mail = pkg(withChoices({ utilities: ['nodemailer'] }));
    expect(mail['scripts']).not.toHaveProperty('test:docker');
    expect(mail).not.toHaveProperty('allowScripts');
  });

  it('the container options warn on Node.js 22 (Testcontainers needs 22.22); Nodemailer does not', () => {
    const on22 = evaluate(catalog, withChoices({ utilities: ALL, build: ['node-22'] }));
    for (const id of ALL) {
      const state = on22[id];
      expect(state?.state, id).toBe('enabled');
      const warnings = state?.state === 'enabled' ? state.warnings.map((w) => w.en) : [];
      expect(warnings, id).toEqual(DOCKER.includes(id) ? [expect.stringContaining('22.22')] : []);
    }
    const on24 = evaluate(catalog, withChoices({ utilities: ALL }));
    for (const id of ALL) expect(on24[id]?.state === 'enabled' ? on24[id].warnings : ['not enabled'], id).toEqual([]);
  });

  it('writes the helpers always, the Docker check with a container option and one spec per library only with the examples', () => {
    const helpers = unique([...Object.values(OWN).flat(), DOCKER_RUNTIME, LOCAL_CONTAINER]);
    expect(paths(tree(ALL))).toEqual(unique([...helpers, ...Object.values(SPEC)]));
    expect(paths(tree(ALL, { includeExamples: false }))).toEqual(helpers);
    for (const id of ALL) {
      const docker = DOCKER.includes(id) ? [DOCKER_RUNTIME, LOCAL_CONTAINER] : [];
      expect(paths(tree([id])), id).toEqual(unique([...(OWN[id] ?? []), ...docker, SPEC[id]!]));
    }
    expect(paths(tree(['aws-sdk-s3', 'minio'])).filter((p) => p.endsWith('s3TestServer.ts'))).toEqual(['src/utilities/s3TestServer.ts']);
  });

  it('the specs import the helpers, the fixtures with pino and skip the container tests without Docker', () => {
    const logged = tree(['aws-sdk-s3'], {}, { logging: ['pino'] });
    expect(text(logged, 'tests/utilities/s3.spec.ts')).toContain("import { expect, test } from '../../src/fixtures.ts';");
    const plain = tree(ALL);
    for (const spec of Object.values(SPEC)) expect(text(plain, spec), spec).toContain("import { expect, test } from '@playwright/test';");
    for (const id of DOCKER) {
      const spec = text(plain, SPEC[id]!);
      expect(spec, id).toContain("import { dockerAvailable } from '../../src/docker/dockerRuntime.ts';");
      expect(spec, id).toContain("{ tag: '@docker' }");
      expect(spec, id).toContain("test.skip(!(await dockerAvailable()), 'Docker is not available');");
    }
    expect(text(plain, 'tests/utilities/s3.spec.ts')).toContain("from '../../src/utilities/s3.ts';");
    expect(text(plain, 'tests/utilities/minio.spec.ts')).toContain("from '../../src/utilities/s3TestServer.ts';");
    expect(text(plain, 'tests/utilities/gcs.spec.ts')).toContain('authClient: new PassThroughClient()');
    expect(text(plain, 'src/utilities/s3TestServer.ts')).toContain("Wait.forHttp('/health/ready', S3_PORT)");
    expect(text(plain, 'tests/utilities/nodemailer.spec.ts')).not.toContain('@docker');
  });

  it('the S3 client leaves the AWS region to the SDK chain and defaults it only for an S3-compatible server', () => {
    const s3 = text(tree(['aws-sdk-s3']), 'src/utilities/s3.ts');
    expect(s3).toContain("environment['S3_REGION'] ?? (endpoint ? (environment['AWS_REGION'] ?? 'us-east-1') : undefined)");
    expect(s3).toContain('...(region ? { region } : {})');
    const spec = text(tree(['aws-sdk-s3']), 'tests/utilities/s3.spec.ts');
    expect(spec).toContain('expect(s3Config({ AWS_REGION: \'eu-west-1\' })).toEqual({});');
  });

  it('the Mailpit spec sends over SMTP with Nodemailer when it is chosen, through the HTTP API otherwise', () => {
    const both = text(tree(['nodemailer', 'mailpit']), 'tests/utilities/mailpit.spec.ts');
    expect(both).toContain("import nodemailer from 'nodemailer';");
    expect(both).toContain('a message sent over SMTP arrives');
    expect(both).toContain('a message sent through the HTTP API');
    const alone = text(tree(['mailpit']), 'tests/utilities/mailpit.spec.ts');
    expect(alone).not.toContain('nodemailer');
    expect(alone).toContain('a message sent through the HTTP API');
  });

  it('multi-module: the helpers, the Docker check and the specs in the core module', () => {
    const files = generate(resolveTs({ ...withChoices({ utilities: ALL }), structure: 'multi' }), TEMPLATES, META);
    expect([...files.keys()]).toEqual(
      expect.arrayContaining(
        [...Object.values(OWN).flat(), DOCKER_RUNTIME, ...Object.values(SPEC)].map((p) => `framework/framework-core/${p}`),
      ),
    );
  });

  it('the README describes each chosen library, Docker for the container tests and the helpers', () => {
    const readme = text(tree(ALL), 'README.md');
    for (const name of ['### Amazon S3', '### MinIO', '### Azure Blob Storage', '### Google Cloud Storage', '### Nodemailer', '### Mailpit']) {
      expect(readme).toContain(name);
    }
    expect(readme).toContain('the S3 client, the S3 test server, and the Mailpit client');
    expect(readme).toContain('`src/docker/`');
    expect(readme).toContain('Docker');
    expect(text(tree(['nodemailer']), 'README.md')).not.toContain('`src/docker/`');
    expect(text(tree(['minio']), 'README.md')).not.toContain('### Amazon S3');
    const ssh = text(generate(resolveTs(withChoices({ utilities: ['pdfjs-dist', 'ssh2'] })), TEMPLATES, META), 'README.md');
    expect(ssh).toContain('the PDF text reader and the SSH client and test server');
  });

  it('"Added by the chosen options" lists a container option without the examples (its helpers and the Docker check)', () => {
    const heading = 'Added by the chosen options';
    expect(text(tree(['nodemailer'], { includeExamples: false }), 'README.md')).not.toContain(heading);
    for (const id of DOCKER) expect(text(tree([id], { includeExamples: false }), 'README.md'), id).toContain(heading);
  });
});

describe('databases (plan 7d)', () => {
  const SQL = ['postgresql', 'mysql', 'mariadb', 'mssql', 'oracle', 'sqlite'];
  const ALL = [...SQL, 'mongodb', 'ioredis', 'node-redis', 'testcontainers'];
  const tree = (db: string[], project: Partial<Selection['project']> = {}): FileTree => generate(resolveTs(withChoices({ db }, project)), TEMPLATES, META);

  it('drivers are dependencies; types and the Testcontainers modules of the chosen databases devDependencies; SQLite adds no package', () => {
    const manifest = pkg(withChoices({ db: ALL }));
    expect(manifest['dependencies']).toEqual({
      dotenv: '18.0.10',
      ioredis: '6.1.1',
      mariadb: '3.5.5',
      mongodb: '7.10.0',
      mssql: '12.8.4',
      mysql2: '3.26.6',
      oracledb: '26.1.0',
      pg: '8.23.1',
      redis: '6.4.0',
    });
    expect(manifest['devDependencies']).toMatchObject({
      '@testcontainers/mariadb': '12.2.2',
      '@testcontainers/mongodb': '12.2.2',
      '@testcontainers/mssqlserver': '12.2.2',
      '@testcontainers/mysql': '12.2.2',
      '@testcontainers/oraclefree': '12.2.2',
      '@testcontainers/postgresql': '12.2.2',
      '@testcontainers/redis': '12.2.2',
      '@types/mssql': '12.3.2',
      '@types/oracledb': '26.0.1',
      '@types/pg': '8.23.1',
      testcontainers: '12.2.2',
    });
    const devOf = (db: string[]): string[] => Object.keys(pkg(withChoices({ db }))['devDependencies'] as object).filter((name) => name.includes('testcontainers'));
    expect(devOf(['mysql', 'testcontainers'])).toEqual(['@testcontainers/mysql', 'testcontainers']);
    expect(devOf(['ioredis', 'node-redis', 'testcontainers'])).toEqual(['@testcontainers/redis', 'testcontainers']);
    expect(pkg(withChoices({ db: ['sqlite'] }))['dependencies']).toEqual({ dotenv: '18.0.10' });
  });

  it('Testcontainers needs a database whose container it can start', () => {
    const state = evaluate(catalog, withChoices({ db: ['sqlite', 'testcontainers'] }))['testcontainers'];
    expect(state?.state).toBe('disabled');
    expect(state?.state === 'disabled' && state.reasons.map((r) => r.fixStep)).toEqual(['db']);
    expect(evaluate(catalog, withChoices({ db: ['postgresql', 'testcontainers'] }))['testcontainers']?.state).toBe('enabled');
  });

  it('openDatabase registers only the chosen drivers', () => {
    const database = text(tree(['postgresql', 'sqlite']), 'src/db/database.ts');
    expect(database).toContain("import { openPostgres } from './postgresql.ts';");
    expect(database).toContain("import { openSqlite } from './sqlite.ts';");
    expect(database).toMatch(/postgresql: openPostgres,\s+postgres: openPostgres,\s+sqlite: openSqlite,\s+};/);
    expect(database).not.toMatch(/mysql|mariadb|mssql|oracle/i);
  });

  it('the settings come with their clients; with SQLite, DB_URL defaults to an in-memory database', () => {
    const env = (db: string[]): string => text(tree(db), 'src/config/env.ts');
    expect(env(['sqlite'])).toContain("dbUrl: read('DB_URL', 'sqlite::memory:'),");
    expect(env(['postgresql'])).toContain("dbUrl: read('DB_URL', ''),");
    expect(env(['mongodb', 'node-redis'])).toContain("mongodbUri: read('MONGODB_URI', 'mongodb://localhost:27017/tests'),");
    expect(env(['mongodb', 'node-redis'])).toContain("redisUrl: read('REDIS_URL', 'redis://localhost:6379'),");
    expect(env(['mongodb'])).not.toMatch(/dbUrl|redisUrl/);
    expect(env([])).not.toMatch(/dbUrl|mongodbUri|redisUrl/);
    const example = text(tree(['mssql', 'ioredis']), '.env.example');
    expect(example).toContain('#   mssql://user:password@host:1433/database');
    expect(example).not.toContain('postgresql://');
    expect(example).toMatch(/\nDB_URL=\n/);
    expect(example).toMatch(/\nREDIS_URL=\n/);
  });

  it('writes the clients always, the specs with the examples; the container suites only with Testcontainers', () => {
    const paths = [...tree(ALL).keys()].filter((p) => p.includes('/db/') || p.includes('docker'));
    expect(paths).toEqual(expect.arrayContaining(['src/docker/dockerRuntime.ts', 'tests/db/usersSuite.ts', 'tests/db/keyValueSuite.ts', 'tests/db/mongodb.spec.ts', 'tests/db/ioredis.spec.ts']));
    const bare = [...tree(ALL, { includeExamples: false }).keys()].filter((p) => p.includes('/db/')).sort();
    expect(bare).toEqual([
      'src/db/database.ts',
      'src/db/ioredis.ts',
      'src/db/keyValueStore.ts',
      'src/db/mariadb.ts',
      'src/db/mongodb.ts',
      'src/db/mssql.ts',
      'src/db/mysql.ts',
      'src/db/nodeRedis.ts',
      'src/db/oracle.ts',
      'src/db/postgresql.ts',
      'src/db/sql.ts',
      'src/db/sqlite.ts',
    ]);
    const plain = tree(['postgresql', 'sqlite', 'ioredis']);
    expect([...plain.keys()].filter((p) => p.startsWith('tests/db/')).sort()).toEqual([
      'tests/db/keyValueStore.spec.ts',
      'tests/db/postgresql.spec.ts',
      'tests/db/sql.spec.ts',
      'tests/db/sqlite.spec.ts',
      'tests/db/usersSuite.ts',
    ]);
    expect(text(plain, 'tests/db/sqlite.spec.ts')).toContain("usersSuite('SQLite (in memory)'");
    expect(pkg(withChoices({ db: ['postgresql'] }))['scripts']).not.toHaveProperty('test:docker');
    expect(text(tree(['postgresql', 'testcontainers']), 'tests/db/postgresql.spec.ts')).toContain("usersSuite('PostgreSQL (container)', {");
  });

  it('multi-module: clients in the db module, specs in its test module, the Docker helper in core', () => {
    const multi = generate(resolveTs({ ...withChoices({ db: ['postgresql', 'testcontainers'] }), structure: 'multi' }), TEMPLATES, META);
    const paths = [...multi.keys()];
    expect(paths).toEqual(expect.arrayContaining(['framework/framework-db/src/db/postgresql.ts', 'tests/db-tests/postgresql.spec.ts', 'framework/framework-core/src/docker/dockerRuntime.ts']));
    const readme = text(multi, 'README.md');
    expect(readme).toContain('| `framework/framework-db/` | `@ts-defaults-node24-single/framework-db` | database clients (`src/db/`) |');
    expect(readme).toContain('| `tests/db-tests/` | `@ts-defaults-node24-single/db-tests` | database specs |');
  });

  it('the README describes the database modules and their settings', () => {
    const readme = text(tree(ALL), 'README.md');
    for (const name of ['**SQL**', '**MongoDB**', '**Redis**', '**Testcontainers**']) expect(readme).toContain(name);
    expect(readme).toContain('`openIoredis(env.redisUrl)` (ioredis) or `openNodeRedis(env.redisUrl)`');
    expect(readme).toContain('`DB_URL` (the SQL database; `sqlite::memory:` by default), `MONGODB_URI`, `REDIS_URL`.');
    const sqliteOnly = text(tree(['sqlite']), 'README.md');
    expect(sqliteOnly).not.toMatch(/\*\*(MongoDB|Redis|Testcontainers)\*\*|Docker\*\* \(optional\)/);
  });
});

describe('query builders and migrations (plan 7d2)', () => {
  const tree = (db: string[], project: Partial<Selection['project']> = {}): FileTree => generate(resolveTs(withChoices({ db }, project)), TEMPLATES, META);
  const paths = (db: string[], project: Partial<Selection['project']> = {}): string[] =>
    [...tree(db, project).keys()].filter((p) => p.includes('/db/')).sort();
  const stateOf = (db: string[], id: string) => evaluate(catalog, withChoices({ db }))[id];

  it('Knex and Kysely bring the drivers they need: tedious for SQL Server, better-sqlite3 for SQLite, mysql2 for MariaDB', () => {
    const deps = (db: string[]): Record<string, string> => pkg(withChoices({ db }))['dependencies'] as Record<string, string>;
    expect(deps(['postgresql', 'knex'])).toEqual({ dotenv: '18.0.10', knex: '3.3.0', pg: '8.23.1' });
    expect(deps(['mssql', 'sqlite', 'knex'])).toEqual({ 'better-sqlite3': '13.2.0', dotenv: '18.0.10', knex: '3.3.0', mssql: '12.8.4', tedious: '20.4.4' });
    expect(deps(['mariadb', 'mssql', 'kysely'])).toEqual({ dotenv: '18.0.10', kysely: '0.29.9', mariadb: '3.5.5', mssql: '12.8.4', mysql2: '3.26.6', tarn: '3.1.2', tedious: '20.4.4' });
    expect(deps(['mysql', 'mariadb', 'knex'])).not.toHaveProperty('tedious');
    expect(deps(['postgresql', 'umzug'])).toEqual({ dotenv: '18.0.10', pg: '8.23.1', umzug: '3.8.3' });
    expect(deps(['postgresql', 'node-pg-migrate'])).toEqual({ dotenv: '18.0.10', 'node-pg-migrate': '9.0.1', pg: '8.23.1' });
    const sqlite = pkg(withChoices({ db: ['sqlite', 'kysely'] }));
    expect(sqlite['devDependencies']).toHaveProperty('@types/better-sqlite3', '9.6.0');
    expect(sqlite['allowScripts']).toEqual({ 'better-sqlite3': false });
  });

  it('each needs its databases: Kysely warns about Oracle, node-pg-migrate needs PostgreSQL and excludes Umzug', () => {
    for (const id of ['knex', 'kysely', 'umzug', 'node-pg-migrate']) expect(stateOf([], id)?.state, id).toBe('disabled');
    expect(stateOf(['oracle'], 'kysely')?.state).toBe('disabled');
    const kysely = stateOf(['postgresql', 'oracle'], 'kysely');
    expect(kysely?.state === 'hidden' ? [] : kysely?.warnings.map((w) => w.en)).toEqual([expect.stringContaining('no working Oracle dialect')]);
    expect(stateOf(['mysql'], 'node-pg-migrate')?.state).toBe('disabled');
    expect(stateOf(['postgresql'], 'node-pg-migrate')?.state).toBe('enabled');
    expect(stateOf(['postgresql', 'umzug'], 'node-pg-migrate')?.state).toBe('disabled');
    expect(stateOf(['postgresql', 'node-pg-migrate'], 'umzug')?.state).toBe('disabled');
    for (const hidden of ['tedious', 'tarn', 'better-sqlite3', 'mariadb-mysql2']) expect(stateOf(['postgresql'], hidden)?.state, hidden).toBe('hidden');
  });

  it('writes the runners and the migration folders always, the example migrations and specs with the examples', () => {
    const all = ['postgresql', 'mssql', 'sqlite', 'knex', 'kysely', 'umzug', 'testcontainers'];
    expect(paths(all, { includeExamples: false }).filter((p) => /knex|kysely|migrat/.test(p))).toEqual([
      'src/db/knex/knex.ts',
      'src/db/knex/migrations/README.md',
      'src/db/kysely/kysely.ts',
      'src/db/kysely/migrations/README.md',
      'src/db/migrate.ts',
      'src/db/migrations/README.md',
    ]);
    expect(paths(all).filter((p) => /knex|kysely|migrat|Containers/.test(p))).toEqual([
      'src/db/knex/knex.ts',
      'src/db/knex/migrations/20260101000000_create_users.ts',
      'src/db/knex/migrations/README.md',
      'src/db/knex/users.ts',
      'src/db/kysely/kysely.ts',
      'src/db/kysely/migrations/2026_01_01_create_users.ts',
      'src/db/kysely/migrations/README.md',
      'src/db/kysely/users.ts',
      'src/db/migrate.ts',
      'src/db/migrations/2026.01.01T00.00.00.create-users.ts',
      'src/db/migrations/README.md',
      'tests/db/knex.spec.ts',
      'tests/db/kysely.spec.ts',
      'tests/db/sqlContainers.ts',
    ]);
    expect(paths(['postgresql', 'node-pg-migrate'], { includeExamples: false })).toEqual(
      expect.arrayContaining(['src/db/pgMigrate.ts', 'src/db/pg-migrations/README.md']),
    );
    expect(paths(['postgresql', 'node-pg-migrate'])).toContain('src/db/pg-migrations/1767225600000_create-users.ts');
  });

  it('the URL scheme selects only the chosen clients and dialects', () => {
    const knex = text(tree(['postgresql', 'sqlite', 'knex']), 'src/db/knex/knex.ts');
    expect(knex).toContain("client: 'pg'");
    expect(knex).toContain("client: 'better-sqlite3'");
    expect(knex).not.toMatch(/mysql2|tedious|oracledb|mariadb/);
    const kysely = text(tree(['mssql', 'kysely']), 'src/db/kysely/kysely.ts');
    expect(kysely).toContain('MssqlDialect');
    expect(kysely).not.toMatch(/PostgresDialect|MysqlDialect|SqliteDialect/);
  });

  it('with Umzug the migrations create the users table; without it users.ts creates it', () => {
    const migrated = tree(['postgresql', 'umzug', 'testcontainers']);
    expect(text(migrated, 'src/db/users.ts')).not.toContain('createUsersTable');
    expect(text(migrated, 'tests/db/usersSuite.ts')).toContain('await migrate(database);');
    expect(text(migrated, 'tests/db/postgresql.spec.ts')).toContain('migrations: true');
    const plain = tree(['postgresql', 'testcontainers']);
    expect(text(plain, 'src/db/users.ts')).toContain('export async function createUsersTable(');
    expect(text(plain, 'tests/db/postgresql.spec.ts')).not.toContain('migrations');
    const pgMigrated = tree(['postgresql', 'mysql', 'node-pg-migrate', 'testcontainers']);
    expect(text(pgMigrated, 'tests/db/postgresql.spec.ts')).toContain('migrations: true');
    expect(text(pgMigrated, 'tests/db/mysql.spec.ts')).not.toContain('migrations');
  });

  it('multi-module: the runners in the db module, the specs in its test module', () => {
    const multi = generate(resolveTs({ ...withChoices({ db: ['postgresql', 'knex', 'kysely', 'node-pg-migrate', 'testcontainers'], buildtool: ['pnpm'] }), structure: 'multi' }), TEMPLATES, META);
    expect([...multi.keys()]).toEqual(
      expect.arrayContaining([
        'framework/framework-db/src/db/knex/knex.ts',
        'framework/framework-db/src/db/kysely/kysely.ts',
        'framework/framework-db/src/db/pgMigrate.ts',
        'tests/db-tests/knex.spec.ts',
        'tests/db-tests/kysely.spec.ts',
        'tests/db-tests/sqlContainers.ts',
      ]),
    );
    // The CLI command needs the README excluded (node-pg-migrate treats every other file as a migration).
    const cli = 'pnpm exec node-pg-migrate up -m framework/framework-db/src/db/pg-migrations --ignore-pattern "\\..*|.*\\.md"';
    expect(text(multi, 'framework/framework-db/src/db/pg-migrations/README.md')).toContain(cli);
    expect(text(multi, 'README.md')).toContain(cli);
  });

  it('the README describes the query builders and the migrations', () => {
    const readme = text(tree(['postgresql', 'oracle', 'knex', 'kysely', 'umzug', 'testcontainers']), 'README.md');
    for (const name of ['**Knex**', '**Kysely**', '**Umzug**']) expect(readme).toContain(name);
    expect(readme).toContain('on every database but Oracle in a container');
    expect(readme).not.toContain('**node-pg-migrate**');
    expect(text(tree(['postgresql', 'node-pg-migrate']), 'README.md')).toContain('**node-pg-migrate**');
  });
});

describe('ORMs (plan 7d3)', () => {
  const tree = (db: string[], project: Partial<Selection['project']> = {}): FileTree => generate(resolveTs(withChoices({ db }, project)), TEMPLATES, META);
  const paths = (db: string[], project: Partial<Selection['project']> = {}): string[] =>
    [...tree(db, project).keys()].filter((p) => /drizzle|typeorm/.test(p)).sort();
  const stateOf = (db: string[], id: string) => evaluate(catalog, withChoices({ db }))[id];
  const deps = (db: string[]): Record<string, string> => pkg(withChoices({ db }))['dependencies'] as Record<string, string>;

  it('Drizzle pins drizzle-orm and drizzle-kit; both bring mysql2 for MariaDB, TypeORM better-sqlite3 for SQLite, nothing reflect-metadata', () => {
    expect(deps(['postgresql', 'mariadb', 'drizzle'])).toEqual({ dotenv: '18.0.10', 'drizzle-orm': '1.0.0-rc.6', mariadb: '3.5.5', mysql2: '3.26.6', pg: '8.23.1' });
    expect(pkg(withChoices({ db: ['postgresql', 'drizzle'] }))['devDependencies']).toHaveProperty('drizzle-kit', '1.0.0-rc.6');
    // Drizzle drives the built-in node:sqlite.
    expect(deps(['sqlite', 'drizzle'])).toEqual({ dotenv: '18.0.10', 'drizzle-orm': '1.0.0-rc.6' });
    expect(deps(['mariadb', 'oracle', 'sqlite', 'typeorm'])).toEqual({
      'better-sqlite3': '13.2.0',
      dotenv: '18.0.10',
      mariadb: '3.5.5',
      mysql2: '3.26.6',
      oracledb: '26.1.0',
      typeorm: '1.1.4',
    });
    const typeorm = pkg(withChoices({ db: ['sqlite', 'typeorm'] }));
    expect(typeorm['allowScripts']).toEqual({ 'better-sqlite3': false });
    expect(JSON.stringify(typeorm)).not.toContain('reflect-metadata');
  });

  it('Drizzle needs a SQL database other than Oracle and warns about Oracle; TypeORM drives all six', () => {
    for (const id of ['drizzle', 'typeorm']) expect(stateOf([], id)?.state, id).toBe('disabled');
    expect(stateOf(['oracle'], 'drizzle')?.state).toBe('disabled');
    const drizzle = stateOf(['postgresql', 'oracle'], 'drizzle');
    expect(drizzle?.state === 'hidden' ? [] : drizzle?.warnings.map((w) => w.en)).toEqual([expect.stringContaining('no Oracle')]);
    expect(stateOf(['oracle'], 'typeorm')?.state).toBe('enabled');
    expect(stateOf(['mongodb'], 'typeorm')?.state).toBe('disabled');
    // Drizzle's node:sqlite driver needs StatementSync.setReturnArrays (Node.js 22.16).
    const onNode22 = evaluate(catalog, withChoices({ db: ['sqlite', 'drizzle'], build: ['node-22'] }))['drizzle'];
    expect(onNode22?.state === 'hidden' ? [] : onNode22?.warnings.map((w) => w.en)).toEqual([expect.stringContaining('Node.js 22.16')]);
    expect(evaluate(catalog, withChoices({ db: ['sqlite', 'drizzle'], build: ['node-24'] }))['drizzle']).toEqual({ state: 'enabled', warnings: [] });
  });

  it('writes the runners, the drizzle-kit configs, their schemas and the migration folders always; example migrations and specs with the examples', () => {
    const all = ['postgresql', 'mysql', 'mssql', 'oracle', 'sqlite', 'drizzle', 'typeorm', 'testcontainers'];
    const runners = [
      'src/db/drizzle/drizzle.ts',
      'src/db/drizzle/migrations/README.md',
      'src/db/drizzle/mssql.config.ts',
      'src/db/drizzle/mysql.config.ts',
      'src/db/drizzle/postgresql.config.ts',
      'src/db/drizzle/schema/mssql.ts',
      'src/db/drizzle/schema/mysql.ts',
      'src/db/drizzle/schema/postgresql.ts',
      'src/db/drizzle/schema/sqlite.ts',
      'src/db/drizzle/sqlite.config.ts',
      'src/db/typeorm/migrations/README.md',
      'src/db/typeorm/typeorm.ts',
    ];
    expect(paths(all, { includeExamples: false })).toEqual(runners);
    expect(paths(all)).toEqual(
      [
        ...runners,
        ...['mssql', 'mysql', 'postgresql', 'sqlite'].flatMap((dialect) => [
          `src/db/drizzle/migrations/${dialect}/20260101000000_create_users/migration.sql`,
          `src/db/drizzle/migrations/${dialect}/20260101000000_create_users/snapshot.json`,
        ]),
        'src/db/drizzle/users.ts',
        'src/db/typeorm/migrations/1767225600000-CreateUsers.ts',
        'src/db/typeorm/users.ts',
        'tests/db/drizzle.spec.ts',
        'tests/db/typeorm.spec.ts',
      ].sort(),
    );
    // MariaDB shares the MySQL schema and migrations of Drizzle.
    expect(paths(['mariadb', 'drizzle']).filter((p) => p.includes('config') || p.includes('schema'))).toEqual([
      'src/db/drizzle/mysql.config.ts',
      'src/db/drizzle/schema/mysql.ts',
    ]);
    // Without the examples each drizzle-kit config still finds its schema: an empty module to add the tables to.
    const bare = tree(all, { includeExamples: false });
    for (const dialect of ['mssql', 'mysql', 'postgresql', 'sqlite']) {
      expect(text(bare, `src/db/drizzle/${dialect}.config.ts`)).toContain(`schema: 'src/db/drizzle/schema/${dialect}.ts',`);
      expect(text(bare, `src/db/drizzle/schema/${dialect}.ts`), dialect).toMatch(/^\/\*\*[^]*\*\/\nexport \{\};\n$/);
    }
    expect(text(tree(['postgresql', 'drizzle']), 'src/db/drizzle/schema/postgresql.ts')).toContain("export const users = pgTable('users', {");
    const full = tree(all);
    expect(text(full, 'tests/db/usersSuite.ts')).toContain('applying the migrations again changes nothing');
    expect(text(full, 'tests/db/drizzle.spec.ts')).toContain('SQL_CONTAINERS.filter((container) => container !== ORACLE)');
    expect(text(full, 'tests/db/typeorm.spec.ts')).toContain('for (const container of SQL_CONTAINERS) {');
    expect(text(tree(['sqlite', 'typeorm']), 'tests/db/typeorm.spec.ts')).toContain("usersSuite('TypeORM on SQLite (in memory)'");
  });

  it('the URL scheme selects only the chosen drivers', () => {
    const drizzle = text(tree(['postgresql', 'sqlite', 'drizzle']), 'src/db/drizzle/drizzle.ts');
    expect(drizzle).toContain("from 'drizzle-orm/node-postgres'");
    expect(drizzle).toContain("from 'drizzle-orm/node-sqlite'");
    expect(drizzle).not.toMatch(/mysql|mssql/);
    const typeorm = text(tree(['mssql', 'typeorm']), 'src/db/typeorm/typeorm.ts');
    expect(typeorm).toContain("type: 'mssql'");
    expect(typeorm).not.toMatch(/postgres|better-sqlite3|oracle|mysql|mariadb/);
  });

  it('TypeORM keeps the query settings of the URL: the whole URL for PostgreSQL, all of them as mysql2 settings', () => {
    const postgres = text(tree(['postgresql', 'typeorm']), 'src/db/typeorm/typeorm.ts');
    expect(postgres).toContain("return { ...COMMON, type: 'postgres', url };");
    expect(postgres).not.toContain('serverUrl');
    const mysql = text(tree(['mysql', 'mariadb', 'typeorm']), 'src/db/typeorm/typeorm.ts');
    expect(mysql).toContain('extra[key] = JSON.parse(value);');
    expect(mysql).toContain("type: 'mysql', host, port, username, password, database, extra: mysqlSettings(settings) };");
    expect(mysql).toContain("type: 'mariadb', host, port, username, password, database, extra: mysqlSettings(settings) };");
    expect(text(tree(['mssql', 'typeorm']), 'src/db/typeorm/typeorm.ts')).not.toContain('mysqlSettings');
  });

  it('Drizzle surfaces the driver error; TypeORM maps entities with EntitySchema, without decorators', () => {
    expect(text(tree(['sqlite', 'drizzle']), 'src/db/drizzle/users.ts')).toContain(
      'throw error instanceof DrizzleQueryError && error.cause instanceof Error ? error.cause : error;',
    );
    const typeorm = tree(['postgresql', 'sqlite', 'typeorm', 'testcontainers']);
    const files = [...typeorm.keys()].filter((p) => p.includes('typeorm'));
    for (const file of files) expect(text(typeorm, file), file).not.toMatch(/@Entity|@Column|reflect-metadata|experimentalDecorators/);
    expect(text(typeorm, 'src/db/typeorm/users.ts')).toContain('new EntitySchema<User>({');
    expect(text(typeorm, 'src/db/typeorm/typeorm.ts')).toContain("migrationsTableName: 'typeorm_migrations',");
    expect(text(typeorm, 'src/db/typeorm/typeorm.ts')).toContain('migrations: [CreateUsers1767225600000],');
    expect(text(tree(['postgresql', 'typeorm'], { includeExamples: false }), 'src/db/typeorm/typeorm.ts')).toContain('migrations: [],');
  });

  it('multi-module: in the db module; drizzle-kit runs from the root through the package manager', () => {
    const multi = generate(resolveTs({ ...withChoices({ db: ['postgresql', 'drizzle', 'typeorm', 'testcontainers'], buildtool: ['pnpm'] }), structure: 'multi' }), TEMPLATES, META);
    expect([...multi.keys()]).toEqual(
      expect.arrayContaining([
        'framework/framework-db/src/db/drizzle/drizzle.ts',
        'framework/framework-db/src/db/drizzle/postgresql.config.ts',
        'framework/framework-db/src/db/drizzle/schema/postgresql.ts',
        'framework/framework-db/src/db/typeorm/typeorm.ts',
        'tests/db-tests/drizzle.spec.ts',
        'tests/db-tests/typeorm.spec.ts',
      ]),
    );
    const cli = 'pnpm exec drizzle-kit generate --config framework/framework-db/src/db/drizzle/postgresql.config.ts --name';
    expect(text(multi, 'framework/framework-db/src/db/drizzle/migrations/README.md')).toContain(cli);
    expect(text(multi, 'README.md')).toContain(cli);
    expect(text(multi, 'framework/framework-db/src/db/drizzle/postgresql.config.ts')).toContain(
      "schema: 'framework/framework-db/src/db/drizzle/schema/postgresql.ts',",
    );
    expect(text(multi, 'tests/db-tests/drizzle.spec.ts')).toContain("from '@ts-defaults-node24-single/framework-db/db/drizzle/drizzle.ts'");
    for (const file of ['README.md', 'framework/framework-db/src/db/drizzle/migrations/README.md']) expect(text(multi, file)).not.toContain('npx');
  });

  it('the README describes the ORMs', () => {
    const readme = text(tree(['postgresql', 'oracle', 'drizzle', 'typeorm', 'testcontainers']), 'README.md');
    for (const name of ['**Drizzle ORM**', '**TypeORM**']) expect(readme).toContain(name);
    expect(readme).toContain('`npx drizzle-kit generate --config src/db/drizzle/postgresql.config.ts --name');
    expect(readme).toMatch(/Drizzle[^]*on every database but Oracle in a container/);
  });
});

describe('Prisma ORM (plan 7d4)', () => {
  const tree = (db: string[], project: Partial<Selection['project']> = {}): FileTree => generate(resolveTs(withChoices({ db }, project)), TEMPLATES, META);
  const paths = (db: string[], project: Partial<Selection['project']> = {}): string[] =>
    [...tree(db, project).keys()].filter((p) => p.includes('prisma')).sort();
  const stateOf = (db: string[], id: string) => evaluate(catalog, withChoices({ db }))[id];

  it('pins the client, the CLI and the driver adapter of each chosen database; the adapter of SQLite takes the catalog better-sqlite3', () => {
    const json = pkg(withChoices({ db: ['postgresql', 'mariadb', 'mssql', 'sqlite', 'prisma'] }));
    expect(json['dependencies']).toMatchObject({
      '@prisma/adapter-better-sqlite3': '7.10.1',
      '@prisma/adapter-mariadb': '7.10.1',
      '@prisma/adapter-mssql': '7.10.1',
      '@prisma/adapter-pg': '7.10.1',
      '@prisma/client': '7.10.1',
      'better-sqlite3': '13.2.0',
    });
    expect(json['devDependencies']).toHaveProperty('prisma', '7.10.1');
    expect(json['overrides']).toEqual({
      '@prisma/adapter-better-sqlite3': { 'better-sqlite3': '$better-sqlite3' },
      '@prisma/config': { effect: '3.22.6' },
      prisma: { mysql2: '3.26.6' },
    });
    expect(json['scripts']).toMatchObject({ 'db:generate': 'node src/db/prisma/generate.mjs', postinstall: 'node src/db/prisma/generate.mjs' });
    expect(json['allowScripts']).toMatchObject({ '@prisma/engines': true, prisma: true, 'better-sqlite3': false });
    const postgres = JSON.stringify(pkg(withChoices({ db: ['postgresql', 'prisma'] })));
    expect(postgres).not.toMatch(/adapter-(mariadb|mssql|better-sqlite3)|better-sqlite3/);
  });

  it('needs a SQL database other than Oracle and warns about Oracle', () => {
    expect(stateOf([], 'prisma')?.state).toBe('disabled');
    expect(stateOf(['oracle'], 'prisma')?.state).toBe('disabled');
    expect(stateOf(['mongodb'], 'prisma')?.state).toBe('disabled');
    const prisma = stateOf(['postgresql', 'oracle'], 'prisma');
    expect(prisma?.state === 'hidden' ? [] : prisma?.warnings.map((w) => w.en)).toEqual([expect.stringContaining('Oracle')]);
  });

  it('writes a schema, a config and a migration folder per provider; the example model and migration come with the examples', () => {
    const all = ['postgresql', 'mysql', 'mssql', 'oracle', 'sqlite', 'prisma', 'testcontainers'];
    const providers = ['mssql', 'mysql', 'postgresql', 'sqlite'];
    const runners = [
      'src/db/prisma/README.md',
      'src/db/prisma/cliUrl.ts',
      'src/db/prisma/generate.mjs',
      'src/db/prisma/prisma.ts',
      ...providers.flatMap((p) => [`src/db/prisma/${p}.config.ts`, `src/db/prisma/${p}/migrations/migration_lock.toml`, `src/db/prisma/${p}/schema.prisma`]),
    ].sort();
    expect(paths(all, { includeExamples: false })).toEqual(runners);
    expect(paths(all)).toEqual(
      [
        ...runners,
        ...providers.map((p) => `src/db/prisma/${p}/migrations/20260101000000_create_users/migration.sql`),
        'src/db/prisma/users.ts',
        'tests/db/prisma.spec.ts',
      ].sort(),
    );
    // MariaDB uses the MySQL provider.
    expect(paths(['mariadb', 'prisma'], { includeExamples: false }).filter((p) => p.endsWith('.prisma'))).toEqual(['src/db/prisma/mysql/schema.prisma']);
    const bare = tree(all, { includeExamples: false });
    for (const p of providers) expect(text(bare, `src/db/prisma/${p}/schema.prisma`), p).not.toContain('model ');
    expect(text(bare, 'src/db/prisma/mssql/schema.prisma')).toContain('provider = "sqlserver"');
    const full = tree(all);
    expect(text(full, 'src/db/prisma/postgresql/schema.prisma')).toContain('model User {');
    expect(text(full, 'tests/db/prisma.spec.ts')).toContain('SQL_CONTAINERS.filter((container) => container !== ORACLE)');
  });

  it('the generated clients are ignored by git and ESLint; the CLI URL converts only the schemes of the chosen databases', () => {
    const files = generate(resolveTs(withChoices({ db: ['postgresql', 'prisma'], quality: ['eslint'] })), TEMPLATES, META);
    expect(text(files, '.gitignore')).toContain('/src/db/prisma/generated/');
    expect(text(files, 'eslint.config.mjs')).toContain("'src/db/prisma/generated/',");
    expect(text(files, 'src/db/prisma/cliUrl.ts')).toMatch(/export function prismaCliUrl\(url: string\): string \{\n {2}return url;\n\}/);
    const all = text(tree(['mariadb', 'mssql', 'sqlite', 'prisma']), 'src/db/prisma/cliUrl.ts');
    for (const fn of ['sqlServerUrl', 'sqliteFileUrl', "replace(/^mariadb:/i, 'mysql:')"]) expect(all).toContain(fn);
    expect(text(tree(['postgresql']), '.gitignore')).not.toContain('prisma');
  });

  it('multi-module: in the db module; the root postinstall generates the clients there', () => {
    const raw = { ...withChoices({ db: ['postgresql', 'prisma', 'testcontainers'], buildtool: ['pnpm'] }), structure: 'multi' as const };
    const multi = generate(resolveTs(raw), TEMPLATES, META);
    expect([...multi.keys()]).toEqual(
      expect.arrayContaining([
        'framework/framework-db/src/db/prisma/prisma.ts',
        'framework/framework-db/src/db/prisma/postgresql.config.ts',
        'framework/framework-db/src/db/prisma/postgresql/schema.prisma',
        'tests/db-tests/prisma.spec.ts',
      ]),
    );
    expect(pkg(raw)['scripts']).toMatchObject({ postinstall: 'node framework/framework-db/src/db/prisma/generate.mjs' });
    expect(text(multi, 'tests/db-tests/prisma.spec.ts')).toContain("from '@ts-defaults-node24-single/framework-db/db/prisma/prisma.ts'");
  });

  it('the README describes Prisma', () => {
    const readme = text(tree(['postgresql', 'oracle', 'prisma', 'testcontainers']), 'README.md');
    expect(readme).toContain('**Prisma ORM**');
    expect(readme).toMatch(/Prisma[^]*on every database but Oracle in a container/);
  });
});

describe('Drizzle and Prisma on one SQL dialect (plan 7f1d2)', () => {
  const tree = (db: string[]): FileTree => generate(resolveTs(withChoices({ db })), TEMPLATES, META);
  const files = ['src/db/drizzle/drizzle.ts', 'src/db/drizzle/users.ts', 'src/db/prisma/prisma.ts', 'src/db/prisma/users.ts'];

  it('ormDialect is the one dialect (MariaDB and MySQL share one), else null; Oracle does not count', () => {
    expect(ormDialectOf({ postgresql: true, oracle: true })).toBe('postgresql');
    expect(ormDialectOf({ mysql: true, mariadb: true })).toBe('mysql');
    expect(ormDialectOf({ sqlite: true })).toBe('sqlite');
    expect(ormDialectOf({ postgresql: true, sqlite: true })).toBeNull();
    expect(ormDialectOf({ oracle: true })).toBeNull();
  });

  it('takes the dialect directly: no switch with one case (an always-true comparison for the strict lint rules)', () => {
    for (const dialect of ['postgresql', 'mariadb', 'mssql', 'sqlite']) {
      const one = tree([dialect, 'drizzle', 'prisma', ...(dialect === 'sqlite' ? [] : ['testcontainers'])]);
      for (const file of files) expect(text(one, file), `${dialect} ${file}`).not.toMatch(/switch \((dialect|provider|connection\.)/);
    }
    const sqlite = tree(['sqlite', 'drizzle', 'prisma']);
    // node:sqlite migrates synchronously: no async function without an await.
    expect(text(sqlite, 'src/db/drizzle/drizzle.ts')).toContain(
      'export function migrateDrizzle(connection: DrizzleConnection): Promise<void> {',
    );
    expect(text(sqlite, 'src/db/drizzle/users.ts')).toContain('await connection.db.insert(sqliteUsers).values(user);');
    expect(text(tree(['mariadb', 'drizzle']), 'src/db/drizzle/users.ts')).toContain('.from(mysqlUsers).where(eq(mysqlUsers.username, username));');
    expect(text(tree(['postgresql', 'drizzle', 'testcontainers']), 'src/db/drizzle/drizzle.ts')).toContain(
      '  await migratePostgres(connection.db, { migrationsFolder });',
    );
    const two = tree(['postgresql', 'sqlite', 'drizzle', 'prisma', 'testcontainers']);
    for (const file of files) expect(text(two, file), file).toMatch(/switch \((dialect|provider|connection\.)/);
  });
});

describe('package manager (plan 7b)', () => {
  // A command of npm that must not appear in a pnpm or Yarn project (npm itself only installs Corepack there).
  const NPM_COMMAND = /\bnpm (?:run|test|ci)\b|\bnpx\b|package-lock\.json|\bnpm install(?! --global corepack@latest)/;
  const textFiles = (tree: FileTree): [string, string][] =>
    [...tree].filter(([, f]) => typeof f.content === 'string').map(([p, f]) => [p, f.content as string]);
  const everything = {
    quality: ['eslint', 'prettier'],
    learning: ['tutorial-en'],
  };
  const GITHUB_CI = ['github-actions', 'azure-pipelines', 'circleci', 'jenkins', 'teamcity'];

  it('is npm without a buildtool option: no packageManager field, npm commands', () => {
    const pm = packageManagerOf(resolveTs(defaults));
    expect(pm).toMatchObject({ name: 'npm', spec: '', setup: '', run: 'npm run', exec: 'npx', lockFile: 'package-lock.json' });
    expect(pkg(defaults)).not.toHaveProperty('packageManager');
  });

  it.each([
    ['pnpm', 'pnpm@12.29.0', 'pnpm exec', 'pnpm-lock.yaml'],
    ['yarn', 'yarn@4.19.0', 'yarn', 'yarn.lock'],
  ])('%s: packageManager after engines and its own commands in every file', (id, spec, exec, lockFile) => {
    const selection = withChoices({ buildtool: [id], ...everything, ci: GITHUB_CI });
    const manifest = pkg(selection);
    expect(manifest['packageManager']).toBe(spec);
    expect(Object.keys(manifest).indexOf('packageManager')).toBe(Object.keys(manifest).indexOf('engines') + 1);
    const tree = generate(resolveTs(selection), TEMPLATES, META);
    const others = [
      withChoices({ buildtool: [id], vcs: ['gitlab'], ci: ['gitlab-ci'] }),
      withChoices({ buildtool: [id], vcs: ['bitbucket'], ci: ['bitbucket-pipelines'] }),
    ].map((s) => generate(resolveTs(s), TEMPLATES, META));
    for (const each of [tree, ...others]) {
      for (const [path, content] of textFiles(each)) {
        if (path === 'package.json') continue;
        expect(content, path).not.toMatch(NPM_COMMAND);
      }
    }
    expect(text(tree, 'README.md')).toContain(`\`${exec} playwright install chromium\``);
    expect(text(tree, 'README.md')).toContain('`npm install --global corepack@latest`, then\n  `corepack enable`');
    expect(text(tree, 'TUTORIAL.md')).toContain(`writes \`${lockFile}\``);
    expect(text(tree, '.prettierignore')).toContain(`\n${lockFile}\n`);
    const workflow = text(tree, '.github/workflows/tests.yml');
    expect(workflow).toContain('npm install --global corepack@latest && corepack enable && if [ -f');
    expect(workflow).not.toContain('cache: npm');
    expect(text(others[0]!, '.gitlab-ci.yml')).not.toContain('.npm');
  });

  it.each([
    ['pnpm', 'pnpm install --frozen-lockfile'],
    ['yarn', 'yarn install --immutable'],
  ])('%s on Jenkins and TeamCity: nothing is installed globally, the agent enables Corepack once', (id, frozen) => {
    const setup = 'sudo npm install --global corepack@latest && sudo corepack enable';
    const check = `command -v ${id} >/dev/null 2>&1 || { echo "${id} is not on the PATH: run ${setup} on the agent once"; exit 1; }; `;
    const jenkins = text(generate(resolveTs(withChoices({ buildtool: [id], ci: ['jenkins'] })), TEMPLATES, META), 'Jenkinsfile');
    const teamcity = text(generate(resolveTs(withChoices({ buildtool: [id], ci: ['teamcity'] })), TEMPLATES, META), '.teamcity/settings.kts');
    for (const file of [jenkins, teamcity]) {
      expect(file).toContain(`\`${setup}\` on the agent`);
      expect(file).toContain(`${check}if [ -f`);
      expect(file).toContain(frozen);
      expect(file).not.toContain('corepack@latest && corepack enable');
    }
    expect(jenkins).toContain(`sh '${check}if [ -f`);
    const npm = text(generate(resolveTs(withChoices({ ci: ['jenkins'] })), TEMPLATES, META), 'Jenkinsfile');
    expect(npm).not.toContain('corepack');
    expect(npm).toContain("sh 'if [ -f package-lock.json ]; then npm ci; else npm install; fi'");
  });

  it.each([
    [[], 'package-lock.json', 'npm install --package-lock-only --ignore-scripts'],
    [['pnpm'], 'pnpm-lock.yaml', 'pnpm install --lockfile-only --ignore-scripts'],
    [['yarn'], 'yarn.lock', 'yarn install --mode=update-lockfile'],
  ])('init-git with buildtool %j writes a missing %s before the first commit', (buildtool, lockFile, lockOnly) => {
    const tree = generate(resolveTs(withChoices({ buildtool })), TEMPLATES, META);
    const sh = text(tree, 'init-git.sh');
    expect(tree.get('init-git.sh')!.mode).toBe(0o755);
    expect(sh).toContain(`if [ ! -f ${lockFile} ]; then`);
    expect(sh).toContain(`  if ! ${lockOnly}; then`);
    expect(sh.indexOf(lockOnly)).toBeLessThan(sh.indexOf('git add -A'));
    const ps1 = text(tree, 'init-git.ps1');
    expect(ps1).toContain(`if (-not (Test-Path -Path '${lockFile}')) {`);
    expect(ps1).toContain(`        ${lockOnly}\n`);
    expect(ps1.indexOf(`        ${lockOnly}`)).toBeLessThan(ps1.indexOf('Invoke-Git add -A'));
  });

  it('Yarn installs a node_modules folder and ignores its own state; pnpm and npm need neither', () => {
    const yarn = generate(resolveTs(withChoices({ buildtool: ['yarn'] })), TEMPLATES, META);
    expect(text(yarn, '.yarnrc.yml')).toContain('nodeLinker: node-modules');
    expect(text(yarn, '.gitignore')).toContain('.yarn/*\n');
    for (const id of [[], ['pnpm']]) {
      const tree = generate(resolveTs(withChoices({ buildtool: id })), TEMPLATES, META);
      expect(tree.has('.yarnrc.yml')).toBe(false);
      expect(text(tree, '.gitignore')).not.toContain('.yarn');
    }
  });

  it('throws on two package managers, an unknown one and npm named by an option', () => {
    const resolved = resolveTs(withChoices({ buildtool: ['pnpm'] }));
    const pnpm = resolved.options.find((o) => o.option.id === 'pnpm')!;
    const named = (packageManager: string): ResolvedProject => ({
      ...resolved,
      options: [...resolved.options, { ...pnpm, option: { ...pnpm.option, id: 'other' }, variant: { ...pnpm.variant, packageManager } }],
    });
    expect(() => packageManagerOf(named('yarn@4.19.0'))).toThrow(/Two package managers .*pnpm@12\.29\.0.*yarn@4\.19\.0 \(option "other"\)/);
    const alone = (packageManager: string): ResolvedProject => ({
      ...resolved,
      options: resolved.options.map((o) => (o === pnpm ? { ...o, variant: { ...o.variant, packageManager } } : o)),
    });
    expect(() => packageManagerOf(alone('bun@1.0.0'))).toThrow(/unknown package manager "bun@1\.0\.0"/);
    expect(() => packageManagerOf(alone('npm@11.0.0'))).toThrow(/names npm, which needs no option/);
  });
});

describe('browsers (plan 7b)', () => {
  const config = (browsers: string[], choices: Record<string, string[]> = {}): FileTree =>
    generate(resolveTs(withChoices({ browsers, ...choices })), TEMPLATES, META);

  it('without a browser keeps the single chromium project of plan 7a', () => {
    expect(browsersOf(resolveTs(defaults))).toEqual({
      projects: [], install: 'chromium', download: 'chromium', edge: false, title: 'Chromium', downloadTitle: 'Chromium',
      titles: ['Chromium'], channelEnv: true,
    });
    const playwright = text(config([]), 'playwright.config.ts');
    expect(playwright).toContain("name: 'chromium',\n      // PW_CHANNEL");
    expect(playwright).not.toContain('no-browser');
  });

  it('runs the web tests once per chosen browser and the other tests once', () => {
    const tree = config(['chrome', 'edge', 'firefox', 'webkit'], { learning: ['tutorial-en'] });
    const playwright = text(tree, 'playwright.config.ts');
    const names = [...playwright.matchAll(/name: '([a-z-]+)'/g)].map((m) => m[1]);
    expect(names).toEqual(['no-browser', 'chromium', 'edge', 'firefox', 'webkit']);
    expect(playwright).toContain("{ name: 'no-browser', testIgnore: webTests }");
    expect(playwright).toContain("const webDir = join(import.meta.dirname, 'tests', 'web') + sep;");
    expect(playwright.match(/testDir: '\.\/tests\/web'/g)).toHaveLength(4);
    expect(playwright).not.toContain('**/web/**,');
    expect(playwright).toContain("use: { ...devices['Desktop Chrome'], channel: env.browserChannel },");
    expect(playwright).toContain("use: { ...devices['Desktop Edge'], channel: 'msedge' },");
    expect(playwright).toContain("use: { ...devices['Desktop Firefox'] },");
    expect(playwright).toContain("use: { ...devices['Desktop Safari'] },");
    // GitHub Actions (fix round 1, decision a): the hosted runner has Edge, so msedge is installed only where it is missing.
    expect(text(tree, '.github/workflows/tests.yml')).toContain(
      'run: |\n          npx playwright install --with-deps chromium firefox webkit\n' +
        '          command -v microsoft-edge-stable >/dev/null || npx playwright install --with-deps msedge\n',
    );
    const azure = text(config(['edge', 'firefox'], { ci: ['azure-pipelines'] }), 'azure-pipelines.yml');
    // Azure Pipelines (R-6): the hosted image has Edge, so msedge is installed only where it is missing.
    expect(azure).toContain('bash: npx playwright install --with-deps firefox\n');
    expect(azure).toContain('bash: command -v microsoft-edge-stable >/dev/null || npx playwright install --with-deps msedge\n');
    const readme = text(tree, 'README.md');
    expect(readme).toContain('Chromium, Microsoft Edge, Firefox and WebKit');
    expect(readme).toContain('npx playwright install chromium firefox webkit\n');
    expect(readme).toContain('`sudo npx playwright install msedge`');
    expect(readme).not.toContain('playwright install chromium   # or');
    expect(text(tree, 'TUTORIAL.md')).toContain('(`chromium`, `edge`, `firefox`, `webkit`)');
  });

  it('CIs without root download the browsers but leave Edge and the system libraries to the agent', () => {
    const jenkins = (browsers: string[]): string => text(config(browsers, { ci: ['jenkins'] }), 'Jenkinsfile');
    const firefoxEdge = jenkins(['firefox', 'edge']);
    expect(firefoxEdge).toContain("sh 'npx playwright install firefox'\n");
    expect(firefoxEdge).toContain('`sudo npx playwright install-deps firefox`');
    expect(firefoxEdge).toContain('`sudo npx playwright install msedge` once');
    const edge = jenkins(['edge']);
    expect(edge).not.toMatch(/sh 'npx playwright install/);
    expect(edge).not.toContain('install-deps');
    const teamcity = text(config(['edge'], { ci: ['teamcity'] }), '.teamcity/settings.kts');
    expect(teamcity).not.toMatch(/^\s+npx playwright install/m);
    expect(teamcity).toContain('`sudo npx playwright install msedge` once');
  });

  it('lists the browsers in Ukrainian prose in the Ukrainian tutorial', () => {
    const tutorial = text(config(['chrome', 'firefox', 'webkit'], { learning: ['tutorial-uk'] }), 'TUTORIAL.md');
    expect(tutorial).toContain('обраному для проєкту: Chromium, Firefox і WebKit.');
  });

  it('throws on a browser option it does not know', () => {
    const resolved = resolveTs(withChoices({ browsers: ['firefox'] }));
    const unknown: ResolvedProject = {
      ...resolved,
      options: resolved.options.map((o) => (o.option.step === 'browsers' ? { ...o, option: { ...o.option, id: 'opera' } } : o)),
    };
    expect(() => browsersOf(unknown)).toThrow(/browsers step has an option "opera"/);
  });
});

describe('Node.js installation (plan 7b)', () => {
  it.each(['22', '26'])('the README shows how to install Node.js %s, the major of the project', (major) => {
    const tree = generate(resolveTs(withChoices({ build: [`node-${major}`] })), TEMPLATES, META);
    const readme = text(tree, 'README.md');
    expect(text(tree, '.nvmrc')).toBe(`${major}\n`);
    expect(readme).toContain(`If \`node -v\` fails or prints a major below ${major}, install Node.js`);
    expect(readme).toContain('`fnm install` and `fnm use` in this folder');
    expect(readme).toContain(`\`nvm install ${major}\`, then\n    \`nvm use ${major}\``);
    expect(readme).toContain(`\`volta install node@${major}\``);
    expect(readme.indexOf('### Installing Node.js')).toBeLessThan(readme.indexOf('## Quick start'));
  });
});

it('README TypeScript: the HTTP stubs of the examples are described under Protocols, not under Databases', () => {
  const readme = text(generate(resolveTs(withChoices({ protocols: ['soap'], db: ['sqlite'] })), TEMPLATES, META), 'README.md');
  const at = ['### Protocols', '- The HTTP stubs of the examples', '### Databases'].map((part) => readme.indexOf(part));
  expect(at[0]).toBeGreaterThan(-1);
  expect(at[1]).toBeGreaterThan(at[0]!);
  expect(at[2]).toBeGreaterThan(at[1]!);
  expect(readme).not.toMatch(/\n\n\n/);
});
