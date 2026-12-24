import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { DENIED_NUGET_PACKAGES, parseSelectionDocument, resolve, validateSelection } from '@fb/engine';
import type { Catalog, ResolvedProject, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { csBrowsersOf, generateCsharp } from '../src/csharp/generate-cs.ts';
import { CS_RESERVED_NAMES, csLayoutOf, csNameOf } from '../src/csharp/layout.ts';
import { CS_DB_RESERVED_NAMES } from '../src/csharp/db-names.ts';
import { SHARED_FRAMEWORK_PACKAGES, csPackagesOf } from '../src/csharp/packages-props.ts';
import { NUNIT_RETRY_EXCEPTIONS, nunitRetryAttribute, runnerAttrsOf } from '../src/csharp/runner-attrs.ts';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';

// Plan 10a: the C# generator (single structure), Central Package Management and the rules R-C25, R-C29 and R-C30.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'csharp'));
const META = { generatorVersion: '0.1.0' };
const COMBOS = join(ROOT, 'harness', 'combos');

let catalog: Catalog;
const combos = new Map<string, Selection>();

beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'csharp'));
  for (const name of readdirSync(COMBOS).filter((n) => n.startsWith('cs-') && n.endsWith('.json')).sort()) {
    const parsed = parseSelectionDocument(readFileSync(join(COMBOS, name), 'utf8'));
    if (!parsed.ok) throw new Error(`${name}: ${parsed.error.en}`);
    combos.set(name.replace(/\.json$/, ''), parsed.selection);
  }
});

const combo = (name: string): Selection => {
  const selection = combos.get(name);
  if (selection === undefined) throw new Error(`no combo ${name}`);
  return selection;
};
const resolveCs = (selection: Selection): ResolvedProject => resolve(catalog, selection);
const gen = (selection: Selection): FileTree => generate(resolveCs(selection), TEMPLATES, META);
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
const textFiles = (tree: FileTree): [string, string][] =>
  [...tree.entries()].flatMap(([path, file]) => (typeof file.content === 'string' ? [[path, file.content] as [string, string]] : []));
const packageVersions = (props: string): { id: string; version: string }[] =>
  [...props.matchAll(/<PackageVersion Include="([^"]+)" Version="([^"]+)" \/>/g)].map((m) => ({ id: m[1]!, version: m[2]! }));
const packageReferences = (csproj: string): string[] => [...csproj.matchAll(/<PackageReference Include="([^"]+)"([^>]*)\/>/g)].map((m) => m[1]!);

/** The C# templates (`*.cs.hbs`) by their path under `templates/csharp`. */
function csTemplateSources(dir: string, prefix = ''): [string, string][] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry): [string, string][] => {
    const path = `${prefix}${entry.name}`;
    if (entry.isDirectory()) return csTemplateSources(join(dir, entry.name), `${path}/`);
    return entry.name.endsWith('.cs.hbs') ? [[path, readFileSync(join(dir, entry.name), 'utf8')]] : [];
  });
}

/**
 * Where C# code names a type or a namespace by its simple name: a qualifier (`Path.Combine`), `new`, an attribute, a
 * declaration (`Task RunAsync(`, `ILocator root;`), a base type, a type argument, `typeof`/`nameof`/`is`/`as`/`cref`
 * and the root of a `using`.
 */
const SIMPLE_NAME_USES: RegExp[] = [
  /(?<![.\w])([A-Z]\w*)\.(?=[A-Za-z])/g,
  /\bnew\s+([A-Z]\w*)/g,
  /\[([A-Z]\w*)/g,
  /(?<![.\w])([A-Z]\w*)(?:<[^<>;]*(?:<[^<>;]*>)?[^<>;]*>)?\??\[?\]?\s+[A-Za-z_]\w*\s*(?=[=;,)({])/g,
  /:\s*([A-Z]\w*)/g,
  /[<,]\s*([A-Z]\w*)/g,
  /\b(?:typeof|nameof|is|as|cref=")\s*\(?([A-Z]\w*)/g,
  /\busing\s+(?:static\s+)?([A-Z]\w*)/g,
  /\b([A-Z]\w*)\s*\?\s+[A-Za-z_]/g,
];

describe('generateCsharp (plan 10a)', () => {
  it('writes every text file of every C# combo as UTF-8 without a BOM and with LF line ends only', () => {
    expect(combos.size).toBeGreaterThanOrEqual(11);
    for (const [name, selection] of combos) {
      for (const [path, content] of textFiles(gen(selection))) {
        expect(content.startsWith('\uFEFF'), `${name}: ${path} starts with a BOM`).toBe(false);
        expect(content.includes('\r'), `${name}: ${path} has a CR`).toBe(false);
      }
    }
  });

  it('puts the solution, the test project and the shared files where the layout says', () => {
    const tree = gen(combo('cs-defaults-single'));
    const layout = { solution: 'CsDefaultsSingle.slnx', csproj: 'tests/CsDefaultsSingle.Tests/CsDefaultsSingle.Tests.csproj' };
    for (const path of [layout.solution, layout.csproj, 'Directory.Build.props', 'Directory.Packages.props', 'global.json', '.editorconfig']) {
      expect(tree.has(path), path).toBe(true);
    }
    expect(text(tree, layout.solution)).toContain('<Project Path="tests/CsDefaultsSingle.Tests/CsDefaultsSingle.Tests.csproj" />');
    const globalJson = JSON.parse(text(tree, 'global.json')) as { sdk: { version: string }; test: { runner: string } };
    expect(globalJson.sdk.version).toBe('10.0.100');
    expect(globalJson.test.runner).toBe('VSTest');
    expect(text(tree, 'Directory.Build.props')).toContain('<TargetFramework>net10.0</TargetFramework>');
    expect(text(tree, 'README.md')).toMatch(/Visual Studio 2022 17\.13\+/);
  });

  it('derives the C# name from the artifact id', () => {
    expect(csNameOf('cs-defaults-single')).toBe('CsDefaultsSingle');
    expect(csNameOf('web-2-api')).toBe('Web2Api');
    expect(csNameOf('2fa')).toBe('Project2fa');
    expect(csLayoutOf(resolveCs(combo('cs-defaults-single')))).toEqual({
      name: 'CsDefaultsSingle',
      solution: 'CsDefaultsSingle.slnx',
      testsProject: 'CsDefaultsSingle.Tests',
      testsDir: 'tests/CsDefaultsSingle.Tests',
      testsCsproj: 'tests/CsDefaultsSingle.Tests/CsDefaultsSingle.Tests.csproj',
      multi: false,
      frameworkDir: 'tests/CsDefaultsSingle.Tests',
      projects: [
        {
          role: 'tests',
          name: 'CsDefaultsSingle.Tests',
          dir: 'tests/CsDefaultsSingle.Tests',
          csproj: 'tests/CsDefaultsSingle.Tests/CsDefaultsSingle.Tests.csproj',
        },
      ],
    });
  });

  it('never names the root namespace after a type or namespace the code uses by its simple name (QA 10a M-1/M-2)', () => {
    for (const id of ['task', 'serilog', 'logging', 'environment', 'path', 'file', 'console', 'uri', 'user', 'test-context']) {
      const name = csNameOf(id);
      expect(CS_RESERVED_NAMES.has(name), id).toBe(false);
      expect(name, id).toMatch(/Framework$/);
    }
    expect(csNameOf('task')).toBe('TaskFramework');
    expect(csNameOf('nunit')).toBe('Nunit');
    expect(csNameOf('my-tasks')).toBe('MyTasks');
  });

  it('reserves every simple name the C# templates use as a type, a qualifier or a namespace root', () => {
    const used = new Set<string>();
    for (const [path, source] of csTemplateSources(join(ROOT, 'templates', 'csharp'))) {
      const code = source
        .replace(/\{\{[^}]*\}\}/g, ' ')
        .replace(/@?\$?"(?:[^"\\]|\\.)*"/g, '""')
        .replace(/\/\/(?!\/)[^\n]*/g, '');
      for (const re of SIMPLE_NAME_USES) for (const m of code.matchAll(re)) used.add(`${m[1]!} (${path})`);
    }
    expect(used.size).toBeGreaterThan(50);
    // The database code (plan 10d) may use the names reserved only with a db option; the rest only CS_RESERVED_NAMES.
    const missing = [...used].filter((use) => {
      const simple = use.split(' ')[0]!;
      return !CS_RESERVED_NAMES.has(simple) && !(/[/\\]Db[/\\]/.test(use) && CS_DB_RESERVED_NAMES.has(simple));
    });
    expect(missing).toEqual([]);
  });

  it('splits a multi project into the framework library and a web and an API test project that reference it (plan 10b)', () => {
    const selection: Selection = { ...combo('cs-defaults-single'), structure: 'multi' };
    const resolved = resolveCs(selection);
    const layout = csLayoutOf(resolved);
    expect(layout.projects.map((p) => `${p.role} ${p.dir}`)).toEqual([
      'framework src/CsDefaultsSingle.Framework',
      'web tests/CsDefaultsSingle.Web.Tests',
      'api tests/CsDefaultsSingle.Api.Tests',
    ]);
    const tree = gen(selection);
    expect(text(tree, layout.solution)).toContain('<Folder Name="/src/">');
    const framework = text(tree, 'src/CsDefaultsSingle.Framework/CsDefaultsSingle.Framework.csproj');
    expect(framework).not.toMatch(/NUnit|Microsoft\.NET\.Test\.Sdk|RunSettingsFilePath/);
    expect(framework).toContain('<PackageReference Include="Microsoft.Playwright" />');
    for (const tests of ['Web', 'Api']) {
      const csproj = text(tree, `tests/CsDefaultsSingle.${tests}.Tests/CsDefaultsSingle.${tests}.Tests.csproj`);
      expect(csproj).toContain('<ProjectReference Include="../../src/CsDefaultsSingle.Framework/CsDefaultsSingle.Framework.csproj" />');
      expect(tree.has(`tests/CsDefaultsSingle.${tests}.Tests/.runsettings`), tests).toBe(true);
      expect(tree.has(`tests/CsDefaultsSingle.${tests}.Tests/Support/TestRunHooks.cs`), tests).toBe(true);
    }
    expect(tree.has('src/CsDefaultsSingle.Framework/Pages/LoginPage.cs')).toBe(true);
    expect(tree.has('tests/CsDefaultsSingle.Web.Tests/Tests/Web/LoginTests.cs')).toBe(true);
    expect(tree.has('tests/CsDefaultsSingle.Api.Tests/Tests/Api/UsersApiTests.cs')).toBe(true);
    expect([...tree.keys()].filter((p) => p.endsWith('.cs') && !/^(src|tests)\//.test(p))).toEqual([]);
    expect(() => generateCsharp({ ...resolved, structure: 'modular' as 'multi' }, TEMPLATES, META)).toThrow(/single and multi/);
  });
});

describe('Central Package Management (plan 10a)', () => {
  it('lists every package once, sorted by id, and the project references exactly those ids without versions', () => {
    for (const [name, selection] of combos) {
      const tree = gen(selection);
      const versions = packageVersions(text(tree, 'Directory.Packages.props'));
      const ids = versions.map((p) => p.id.toLowerCase());
      expect(ids, name).toEqual([...new Set(ids)].sort());
      const layout = csLayoutOf(resolveCs(selection));
      const referenced = new Set<string>();
      for (const { csproj: path } of layout.projects) {
        const csproj = text(tree, path);
        expect(csproj, name).not.toMatch(/<PackageReference [^>]*Version=/);
        for (const id of packageReferences(csproj)) referenced.add(id.toLowerCase());
      }
      expect([...referenced].sort(), name).toEqual(ids);
    }
  });

  it('never references a denied package, the MSTest metapackage or MSTest.Sdk (R-C25)', () => {
    const denied = new Set(Object.keys(DENIED_NUGET_PACKAGES).map((id) => id.toLowerCase()));
    expect(denied.has('mstest') && denied.has('mstest.sdk')).toBe(true);
    for (const [name, selection] of combos) {
      const props = text(gen(selection), 'Directory.Packages.props');
      for (const { id } of packageVersions(props)) expect(denied.has(id.toLowerCase()), `${name}: ${id}`).toBe(false);
      expect(props, name).not.toMatch(/Include="(MSTest|MSTest\.Sdk|xunit\.v3)"/i);
    }
  });

  it('stays on VSTest: no Microsoft.Testing.Platform package or runner switch in any project file (R-C25)', () => {
    const mtp = /Microsoft\.Testing\.Platform|EnableNUnitRunner|EnableMSTestRunner|UseMicrosoftTestingPlatformRunner|TestingPlatformDotnetTestSupport/i;
    for (const [name, selection] of combos) {
      const tree = gen(selection);
      const projectFiles = textFiles(tree).filter(([path]) => /(^|\/)(Directory\.(Packages|Build)\.props|global\.json)$|\.csproj$/.test(path));
      expect(projectFiles.length, name).toBeGreaterThanOrEqual(3);
      for (const [path, content] of projectFiles) expect(content, `${name}: ${path}`).not.toMatch(mtp);
    }
  });

  it('never references a package of the shared framework (R-C29), and fails an option that adds one', () => {
    const shared = new Set(SHARED_FRAMEWORK_PACKAGES.map((id) => id.toLowerCase()));
    expect(shared.has('microsoft.extensions.options')).toBe(true);
    for (const [name, selection] of combos) {
      const tree = gen(selection);
      for (const { id } of packageVersions(text(tree, 'Directory.Packages.props'))) {
        expect(shared.has(id.toLowerCase()), `${name}: ${id}`).toBe(false);
      }
      for (const { csproj } of csLayoutOf(resolveCs(selection)).projects) {
        for (const id of packageReferences(text(tree, csproj))) expect(shared.has(id.toLowerCase()), `${name}: ${id}`).toBe(false);
      }
    }
    const resolved = resolveCs(combo('cs-defaults-single'));
    const withPackage = (id: string, version: string): ResolvedProject => ({
      ...resolved,
      options: resolved.options.map((o, i) => (i === 0 ? { ...o, variant: { ...o.variant, nuget: [{ id, version }] } } : o)),
    });
    expect(() => csPackagesOf(withPackage('microsoft.extensions.options', '10.0.0'))).toThrow(/shared framework already contains \(R-C29\)/);
    const bogus = csPackagesOf(resolved).find((p) => p.id === 'Bogus')!;
    expect(() => csPackagesOf(withPackage('bogus', `${bogus.version}.1`))).toThrow(/Two versions of the NuGet package/);
  });
});

describe('runner attributes (R-C30)', () => {
  it('runs NUnit test classes in parallel with ParallelScope.Self and writes no retry with retries 0', () => {
    expect(runnerAttrsOf('nunit', 0, 'playwright')).toEqual({
      parallel: '[Parallelizable(ParallelScope.Self)]',
      testClass: '[Parallelizable(ParallelScope.Self)]',
      test: '[Test]',
      theory: '',
      retry: '',
      smoke: '[Category("Smoke")]',
      smokeFilter: 'Category=Smoke',
      retries: 0,
      token: 'TestContext.CurrentContext.CancellationToken',
      contextProperty: '',
    });
    expect(() => runnerAttrsOf('junit5', 0, 'playwright')).toThrow(/No runner attributes/);
  });

  it('counts the retries of every runner its own way: xRetry and NUnit attempts, MSTest repeats (plan 10b)', () => {
    expect(runnerAttrsOf('xunit-v3', 0, 'playwright')).toMatchObject({ testClass: '', test: '[Fact]', theory: '[Theory]', retry: '' });
    expect(runnerAttrsOf('xunit-v3', 2, 'playwright')).toMatchObject({ test: '[RetryFact(3)]', theory: '[RetryTheory(3)]', retry: '' });
    expect(runnerAttrsOf('xunit-v3', 0, 'other')).toMatchObject({ smoke: '[Trait("Category", "Smoke")]', smokeFilter: 'Category=Smoke' });
    expect(runnerAttrsOf('mstest', 0, 'other')).toMatchObject({ testClass: '[TestClass]', test: '[TestMethod]', retry: '' });
    expect(runnerAttrsOf('mstest', 2, 'selenium')).toMatchObject({ retry: '[Retry(2)]', smoke: '[TestCategory("Smoke")]', smokeFilter: 'TestCategory=Smoke' });
    expect(nunitRetryAttribute(2, 'selenium')).toBe(
      '[Retry(3, RetryExceptions = new[] { typeof(global::OpenQA.Selenium.WebDriverException), typeof(global::System.TimeoutException) })]',
    );
  });

  it('turns retries N into NUnit [Retry(N + 1)] with the flaky browser and network exceptions, fully qualified', () => {
    expect(nunitRetryAttribute(2, 'playwright')).toBe(
      '[Retry(3, RetryExceptions = new[] { typeof(global::Microsoft.Playwright.PlaywrightException), typeof(global::System.TimeoutException) })]',
    );
    expect(nunitRetryAttribute(1, 'other')).toBe(
      '[Retry(2, RetryExceptions = new[] { typeof(global::System.TimeoutException), typeof(global::System.Net.Http.HttpRequestException) })]',
    );
    for (const types of Object.values(NUNIT_RETRY_EXCEPTIONS)) for (const t of types) expect(t).toMatch(/^global::/);
    expect(() => nunitRetryAttribute(-1, 'playwright')).toThrow(/whole number/);
    expect(() => nunitRetryAttribute(1.5, 'playwright')).toThrow(/whole number/);
  });

  it('puts the retry attribute on every test method with retries > 0, and no Playwright type without Playwright', () => {
    const restOnly: Selection = {
      ...combo('cs-defaults-single'),
      choices: { ...combo('cs-defaults-single').choices, web: [], reports: [] },
    };
    for (const [selection, playwright] of [
      [combo('cs-defaults-single'), true],
      [combo('cs-playwright-api-single'), true],
      [combo('cs-tutorial-uk-data-json-single'), false],
      [restOnly, false],
    ] as const) {
      const tree = generateCsharp(resolveCs(selection), TEMPLATES, META, { retries: 2 });
      const tests = textFiles(tree).filter(([path, content]) => path.endsWith('.cs') && /\[(Test|TestCaseSource\(.*\))\]/.test(content));
      expect(tests.length).toBeGreaterThan(0);
      for (const [path, content] of tests) {
        const methods = content.match(/^ {4}\[(Test|TestCaseSource\(.*\))\]$/gm) ?? [];
        const retries = content.match(/^ {4}\[Retry\(3, RetryExceptions = new\[\] \{ typeof\(global::/gm) ?? [];
        expect(retries.length, path).toBe(methods.length);
        expect(content.includes('Microsoft.Playwright.PlaywrightException'), path).toBe(playwright);
      }
    }
  });

  it('puts the parallel attribute on every generated test class', () => {
    const tree = gen(combo('cs-defaults-single'));
    const testClasses = textFiles(tree).filter(([path, content]) => path.endsWith('.cs') && /\[Test\]/.test(content));
    expect(testClasses.length).toBeGreaterThan(0);
    for (const [path, content] of testClasses) expect(content, path).toContain('[Parallelizable(ParallelScope.Self)]');
    expect(textFiles(tree).some(([, content]) => /\[Retry\(/.test(content))).toBe(false);
  });
});

describe('built-in patterns (plan 10a, 3.18)', () => {
  it('lists a built-in pattern exactly when the project has a file its summary names (appliesWhen)', () => {
    const defaults = catalog.steps.find((s) => s.id === 'patterns')?.defaults ?? [];
    for (const [name, selection] of combos) {
      const tree = gen(selection);
      const paths = [...tree.keys()];
      const readme = text(tree, 'README.md');
      const listed = readme.slice(readme.indexOf('### Built-in patterns'), readme.indexOf('## ', readme.indexOf('### Built-in patterns') + 4));
      for (const item of defaults) {
        const shown = listed.includes(`- **${item.title.en}**:`);
        if (item.appliesWhen === undefined) {
          expect(shown, `${name}: ${item.id}`).toBe(true);
          continue;
        }
        const files = [...item.summary.en.matchAll(/\b([A-Z]\w*\/(?:[A-Z]\w*\/)?[A-Z]\w*\.cs)\b/g)].map((m) => m[1]!);
        if (files.length === 0) continue;
        const present = files.some((f) => paths.some((p) => p.endsWith(`/${f}`)));
        // Support/BaseTest.cs exists with Playwright and with Selenium (plan 10b): the web engine decides which item applies.
        const chosen = Object.values(selection.choices).flat();
        const applies = item.appliesWhen.anyOf.filter((id) => chosen.includes(id)).length >= (item.appliesWhen.min ?? 1);
        if (shown) expect(present, `${name}: ${item.id} lists missing ${files.join(', ')}`).toBe(true);
        else expect(present && applies, `${name}: ${item.id} (${files.join(', ')})`).toBe(false);
      }
    }
  });

  it('names the built-in patterns that apply in the decision record of the patterns step', () => {
    const tree = gen(combo('cs-no-examples-single'));
    const [, record] = [...tree.entries()].find(([path]) => /^docs\/adr\/\d{4}-patterns\.md$/.test(path))!;
    const content = typeof record.content === 'string' ? record.content : '';
    expect(content).toContain('The project uses these patterns anyway (built in, not options)');
    expect(content).toContain('* Base Page: ');
    expect(content).not.toContain('* Page Object: ');
    expect(content).not.toContain('* Test data Builder: ');
  });

  it('keeps the base classes but leaves the example pages and tests out without examples', () => {
    const paths = [...gen(combo('cs-no-examples-single')).keys()];
    expect(paths.filter((p) => /\/Pages\/.+\.cs$/.test(p))).toEqual(['tests/CsNoExamplesSingle.Tests/Pages/BasePage.cs']);
    expect(paths).toContain('tests/CsNoExamplesSingle.Tests/Support/BaseTest.cs');
    expect(paths.some((p) => /\/Tests\/.+Tests\.cs$/.test(p))).toBe(false);
    const withExamples = [...gen(combo('cs-defaults-single')).keys()];
    expect(withExamples.filter((p) => /\/Pages\/.+\.cs$/.test(p)).length).toBeGreaterThan(1);
  });
});

describe('databases (plan 10d)', () => {
  const ids = (name: string): string[] => packageVersions(text(gen(combo(name)), 'Directory.Packages.props')).map((p) => p.id);

  it('adds the EF Core provider and the migration dialect of each chosen database, and none of the others', () => {
    const efFm = ids('cs-db-mssql-oracle-ef-fluentmigrator-tc-single');
    expect(efFm).toEqual(expect.arrayContaining([
      'Microsoft.EntityFrameworkCore.SqlServer', 'Oracle.EntityFrameworkCore',
      'FluentMigrator.Runner.SqlServer', 'FluentMigrator.Runner.Oracle', 'Testcontainers.MsSql', 'Testcontainers.Oracle',
    ]));
    expect(efFm.filter((id) => /^(dbup-|Npgsql|Microsoft\.Data\.Sqlite|Testcontainers\.PostgreSql)/.test(id))).toEqual([]);
    const dbup = ids('cs-db-no-examples-single');
    expect(dbup).toEqual(expect.arrayContaining([
      'dbup-postgresql', 'dbup-sqlite', 'Microsoft.EntityFrameworkCore.Sqlite', 'Npgsql.EntityFrameworkCore.PostgreSQL', 'Testcontainers.PostgreSql',
    ]));
    expect(dbup.filter((id) => /^(FluentMigrator|Oracle\.|Microsoft\.Data\.SqlClient)/.test(id))).toEqual([]);
  });

  it('adds SQLite to a data access library only when no database server is chosen', () => {
    const base = combo('cs-db-sqlite-ado-single');
    const chosen = (db: string[]): string[] =>
      resolveCs({ ...base, choices: { ...base.choices, db } }).options.map((o) => o.option.id).filter((id) => /^(sqlite|postgresql)$/.test(id));
    expect(chosen(['ado-net'])).toEqual(['sqlite']);
    expect(chosen(['dapper', 'postgresql'])).toEqual(['postgresql']);
  });

  it('keeps every container test out of the smoke and full runs: explicit and in the Docker category', () => {
    const dbCombos = [...combos.keys()].filter((n) => n.startsWith('cs-db-'));
    expect(dbCombos.length).toBeGreaterThan(10);
    for (const name of dbCombos) {
      const docker = combo(name).choices['db']?.includes('testcontainers') === true;
      for (const [path, content] of textFiles(gen(combo(name)))) {
        if (!/\/Tests\/Db\/\w+Tests\.cs$/.test(path)) continue;
        if (!docker) expect(content, `${name} ${path}`).not.toContain('Docker');
        else if (content.includes('DbContainers.')) {
          // Per runner (R-C252): NUnit [Explicit] tests and fixtures, xUnit v3 explicit tests and rows, MSTest [DockerRun]
          // tests and rows ignored unless RUN_DOCKER_TESTS is 1.
          const attributes = content.includes('[Explicit(') && content.includes('[Category("Docker")]');
          const fixtures = content.includes('PropertyNames.Category, "Docker"') && content.includes('.Explicit(');
          const xunit = content.includes('Explicit = true') && content.includes('"Category", "Docker"');
          const mstest = (content.includes('[DockerRun]') && content.includes('[TestCategory("Docker")]')) ||
            (content.includes('TestCategories = ["Docker"]') && content.includes('DockerRunAttribute.Enabled ? null'));
          expect(attributes || fixtures || xunit || mstest, `${name} ${path}`).toBe(true);
        }
      }
    }
  });

  it('puts the database code in the framework library and its tests in the API tests with multi (R-C251)', () => {
    const files = gen(combo('cs-db-mstest-mysql-mariadb-oracle-dapper-dbup-tc-multi'));
    const paths = [...files.keys()];
    const framework = 'src/CsDbMstestMysqlMariadbOracleDapperDbupTcMulti.Framework';
    const api = 'tests/CsDbMstestMysqlMariadbOracleDapperDbupTcMulti.Api.Tests';
    expect(paths).toEqual(expect.arrayContaining([
      `${framework}/Db/SqlDatabase.cs`, `${framework}/Db/DbContainers.cs`, `${framework}/Db/Migrations/0001_create_users.sql`,
      `${api}/Tests/Db/UserRepositoryTests.cs`, `${api}/Tests/Db/DockerRunAttribute.cs`,
    ]));
    expect(paths.filter((p) => p.includes('/Db/') && !p.startsWith(`${framework}/Db/`) && !p.startsWith(`${api}/Tests/Db/`))).toEqual([]);
    const frameworkProject = text(files, `${framework}/CsDbMstestMysqlMariadbOracleDapperDbupTcMulti.Framework.csproj`);
    expect(frameworkProject).toContain('Include="Testcontainers.Oracle"');
    expect(frameworkProject).toContain('Include="dbup-mysql"');
    expect(frameworkProject).not.toMatch(/Include="(MSTest|AwesomeAssertions|JunitXml)/);
    const apiProject = text(files, `${api}/CsDbMstestMysqlMariadbOracleDapperDbupTcMulti.Api.Tests.csproj`);
    expect(apiProject).not.toMatch(/Include="(Testcontainers|dbup|Dapper|MySqlConnector)/);
    // A db step alone still gets the API test project, for its database tests.
    const dbOnly = gen(combo('cs-db-xunit-no-examples-tc-multi'));
    expect([...dbOnly.keys()].filter((p) => p.endsWith('.csproj'))).toEqual([
      'src/CsDbXunitNoExamplesTcMulti.Framework/CsDbXunitNoExamplesTcMulti.Framework.csproj',
      'tests/CsDbXunitNoExamplesTcMulti.Api.Tests/CsDbXunitNoExamplesTcMulti.Api.Tests.csproj',
    ]);
  });

  it('passes the cancellation token of the running test to every database call of a test (R-C250)', () => {
    const tokens: Record<string, string> = {
      'cs-db-all-access-mongodb-redis-single': 'TestContext.CurrentContext.CancellationToken',
      'cs-db-xunit-sqlite-postgresql-all-access-dbup-tc-single': 'TestContext.Current.CancellationToken',
      'cs-db-mstest-sqlite-postgresql-mssql-ef-fluentmigrator-tc-single': 'TestContext.CancellationToken',
    };
    for (const [name, token] of Object.entries(tokens)) {
      for (const [path, content] of textFiles(gen(combo(name)))) {
        // StackExchange.Redis takes no cancellation token.
        if (!/\/Tests\/Db\/\w+Tests\.cs$/.test(path) || path.endsWith('/RedisTests.cs')) continue;
        expect(content, `${name} ${path}`).toContain(`cancellationToken: ${token}`);
        // Every call of a repository, store or database with an argument list takes it, but the cleanup's: that has a
        // short timeout of its own (10d-int expert N-7).
        const calls = content.match(/\b(?:users|repository|store|values|database|connection|command)\.\w+Async\([^;]*;/g) ?? [];
        for (const call of calls) expect(call.includes(token) || /cleanup\.Token|DisposeAsync\(\)/.test(call), `${name} ${call}`).toBe(true);
        expect(content, `${name} ${path}`).not.toContain('CancellationToken.None');
        if (/\.DeleteAsync\(/.test(content)) {
          expect(content, `${name} ${path}`).toContain('using var cleanup = new CancellationTokenSource(TimeSpan.FromSeconds(30));');
        }
      }
    }
  });

  it('removes the containers after the run with the fixture of each runner, one MSTest [AssemblyCleanup] per project', () => {
    const nunit = text(gen(combo('cs-db-postgresql-dapper-dbup-tc-single')), 'tests/CsDbPostgresqlDapperDbupTcSingle.Tests/Tests/Db/DbTestRun.cs');
    expect(nunit).toContain('[SetUpFixture]');
    expect(nunit).toContain('[OneTimeTearDown]');
    const xunit = text(gen(combo('cs-db-xunit-sqlite-postgresql-all-access-dbup-tc-single')),
      'tests/CsDbXunitSqlitePostgresqlAllAccessDbupTcSingle.Tests/Tests/Db/DbTestRun.cs');
    expect(xunit).toContain('[assembly: AssemblyFixture(typeof(CsDbXunitSqlitePostgresqlAllAccessDbupTcSingle.Tests.Db.DbTestRun))]');
    expect(xunit).toContain('public ValueTask DisposeAsync() => new(DbContainers.DisposeAllAsync());');
    const tcMulti = combo('cs-db-mstest-mysql-mariadb-oracle-dapper-dbup-tc-multi');
    const variants: Record<string, Selection> = {
      'cs-db-mstest-sqlite-postgresql-mssql-ef-fluentmigrator-tc-single': combo('cs-db-mstest-sqlite-postgresql-mssql-ef-fluentmigrator-tc-single'),
      'cs-db-mstest-mysql-mariadb-oracle-dapper-dbup-tc-multi': tcMulti,
      // With web tests too: their project has run hooks of its own but starts no container.
      'cs-db-mstest-mysql-mariadb-oracle-dapper-dbup-tc-multi + playwright': { ...tcMulti, choices: { ...tcMulti.choices, web: ['playwright'] } },
    };
    for (const [name, variant] of Object.entries(variants)) {
      const files = textFiles(gen(variant));
      const byProject = new Map<string, string[]>();
      for (const [path, content] of files) {
        if (!path.endsWith('.cs') || !content.includes('[AssemblyCleanup]')) continue;
        const project = path.split('/').slice(0, 2).join('/');
        byProject.set(project, [...(byProject.get(project) ?? []), path]);
      }
      expect([...byProject.values()].every((paths) => paths.length === 1), `${name} ${JSON.stringify([...byProject])}`).toBe(true);
      // Only the project with the database tests removes containers; the web tests of multi start none (10d-int expert N-6).
      const cleanups = [...files].filter(([path, content]) => path.endsWith('.cs') && content.includes('[AssemblyCleanup]'));
      for (const [path, content] of cleanups) {
        const owner = !path.includes('.Web.Tests/');
        expect(content.includes('DbContainers.DisposeAllAsync()'), `${name} ${path}`).toBe(owner);
      }
      expect(cleanups.filter(([path]) => !path.includes('.Web.Tests/')), name).toHaveLength(1);
      expect(cleanups.filter(([path]) => path.includes('.Web.Tests/')), name).toHaveLength(name.endsWith('playwright') ? 1 : 0);
    }
  });

  it('documents the Docker run of each runner in the README (R-C252)', () => {
    const readme = (name: string): string => text(gen(combo(name)), 'README.md');
    expect(readme('cs-db-postgresql-dapper-dbup-tc-single')).toContain('`dotnet test --filter Category=Docker`');
    expect(readme('cs-db-xunit-sqlite-postgresql-all-access-dbup-tc-single')).toContain('`dotnet test --filter Category=Docker -- xUnit.Explicit=on`');
    const mstest = readme('cs-db-mstest-sqlite-postgresql-mssql-ef-fluentmigrator-tc-single');
    expect(mstest).toContain('`RUN_DOCKER_TESTS=1 dotnet test --filter TestCategory=Docker`');
    // PowerShell: the opt-in holds for that one run only (10d-int expert).
    expect(mstest).toContain(
      "`$env:RUN_DOCKER_TESTS = '1'; try { dotnet test --filter TestCategory=Docker } finally { Remove-Item Env:RUN_DOCKER_TESTS }`",
    );
    expect(readme('cs-db-nunit-postgresql-all-access-dbup-tc-multi')).toContain(
      'The database code is in the framework library (`src/CsDbNunitPostgresqlAllAccessDbupTcMulti.Framework/Db/`), the database tests in ' +
        '`tests/CsDbNunitPostgresqlAllAccessDbupTcMulti.Api.Tests/Tests/Db/`.',
    );
  });

  it('publishes the container ports on the bind address, with a random password and an image pinned by digest (10d-int expert B-1)', () => {
    const dbCombos = [...combos.keys()].filter((n) => n.startsWith('cs-db-') && combo(n).choices['db']?.includes('testcontainers'));
    expect(dbCombos.length).toBeGreaterThan(8);
    for (const name of dbCombos) {
      const files = [...textFiles(gen(combo(name)))];
      const [, containers = ''] = files.find(([path]) => path.endsWith('/Db/DbContainers.cs')) ?? [];
      const builders = containers.match(/new \w+Builder\("[^"]+"\)/g) ?? [];
      expect(builders.length, name).toBeGreaterThan(0);
      for (const builder of builders) expect(builder, name).toMatch(/:[\w.-]+@sha256:[0-9a-f]{64}"\)$/);
      expect(containers.match(/\.WithCreateParameterModifier\(Publish\)/g), name).toHaveLength(builders.length);
      const redis = builders.some((builder) => builder.startsWith('new RedisBuilder('));
      expect(containers.match(/\.WithPassword\(NewPassword\(\)\)/g) ?? [], name).toHaveLength(builders.length - (redis ? 1 : 0));
      expect(containers, name).toContain('binding.HostIP = address;');
      expect(containers, name).toContain('return IPAddress.Loopback;');
      // Ryuk is not on loopback: the remarks and the README say so (10d expert round 2, S-1).
      const ryuk = 'listens on every interface of the Docker host without authentication and can remove Docker resources';
      expect(containers.replace(/\s*\/\/\/\s*/g, ' '), name).toContain(ryuk);
      const [, readme = ''] = files.find(([path]) => path === 'README.md') ?? [];
      expect(readme.replace(/\s+/g, ' '), name).toContain(`Ryuk (the Testcontainers resource reaper) ${ryuk}`);
      // The start has its own deadline, the removal a short timeout of its own (10d-int expert N-1).
      expect(containers, name).toContain('using var deadline = new CancellationTokenSource(timeout);');
      expect(containers, name).toContain('await container.DisposeAsync().AsTask().WaitAsync(StopTimeout);');
      const examples = combo(name).project.includeExamples;
      const [, test] = files.find(([path]) => path.endsWith('/Tests/Db/DbContainersTests.cs')) ?? [];
      if (!examples) expect(test, name).toBeUndefined();
      else expect(test, name).toContain('public async Task PublishesThePortsOnTheBindAddressOnly()');
    }
    const mongoRedis = text(gen(combo('cs-db-mongodb-redis-tc-single')), 'tests/CsDbMongodbRedisTcSingle.Tests/Tests/Db/DbContainersTests.cs');
    expect(mongoRedis).toContain('private static readonly string[] Providers = ["mongodb", "redis"];');
    expect(text(gen(combo('cs-db-mongodb-redis-tc-single')), 'tests/CsDbMongodbRedisTcSingle.Tests/Db/DbContainers.cs')).toContain(
      'new RedisBuilder("valkey/valkey:8-alpine@sha256:',
    );
    const configured = [...gen(combo('cs-db-postgresql-ado-configured-single')).keys()];
    expect(configured.filter((path) => /DbContainers/.test(path))).toEqual([]);
  });

  it('leaves the Docker tests out of the full run of the generated CI by their category (10d-int expert N-2)', () => {
    const files: Record<string, string> = {
      'github-actions': '.github/workflows/tests.yml',
      'gitlab-ci': '.gitlab-ci.yml',
      jenkins: 'Jenkinsfile',
    };
    const full: Record<string, string> = {
      'cs-db-postgresql-dapper-dbup-tc-single': 'set -- --filter Category!=Docker;',
      'cs-db-xunit-sqlite-postgresql-all-access-dbup-tc-single': 'set -- --filter Category!=Docker;',
      'cs-db-mstest-sqlite-postgresql-mssql-ef-fluentmigrator-tc-single': 'set -- --filter TestCategory!=Docker;',
      'cs-db-postgresql-ado-configured-single': 'then set --; else',
    };
    // The suite descriptions name the filter of the full run (10d expert round 2, N-1).
    const described: Record<string, string> = {
      'cs-db-postgresql-dapper-dbup-tc-single': 'or full (dotnet test --filter Category!=Docker)',
      'cs-db-xunit-sqlite-postgresql-all-access-dbup-tc-single': 'or full (dotnet test --filter Category!=Docker)',
      'cs-db-mstest-sqlite-postgresql-mssql-ef-fluentmigrator-tc-single': 'or full (dotnet test --filter TestCategory!=Docker)',
      'cs-db-postgresql-ado-configured-single': 'or full (dotnet test)',
    };
    for (const [name, run] of Object.entries(full)) {
      const base = combo(name);
      for (const [ci, path] of Object.entries(files)) {
        const vcs = ci === 'github-actions' ? ['github'] : ci === 'gitlab-ci' ? ['gitlab'] : base.choices.vcs!;
        const generated = text(gen({ ...base, choices: { ...base.choices, ci: [ci], vcs } }), path);
        expect(generated, `${name} ${ci}`).toContain(run);
        expect(generated, `${name} ${ci}`).toContain(described[name]);
      }
    }
    const xunit = text(gen(combo('cs-db-xunit-sqlite-postgresql-all-access-dbup-tc-single')), 'README.md').replace(/\s+/g, ' ');
    expect(xunit).toContain('The JUnit XML report (JunitXml.TestLogger) lists an explicit xUnit test that did not run');
    expect(text(gen(combo('cs-db-postgresql-dapper-dbup-tc-single')), 'README.md')).not.toContain('JunitXml.TestLogger) lists');
    expect(text(gen(combo('cs-db-postgresql-dapper-dbup-tc-single')), 'README.md')).toContain(
      '| `dotnet test` | runs every test but the Docker tests (below) |',
    );
  });

  it('marks the schema of a database ready only after its set-up succeeded, with a regression test (10d-int expert B-3)', () => {
    for (const name of ['cs-db-sqlite-ado-single', 'cs-db-xunit-sqlite-postgresql-all-access-dbup-tc-single', 'cs-db-mstest-sqlite-postgresql-mssql-ef-fluentmigrator-tc-single']) {
      const files = [...textFiles(gen(combo(name)))];
      const source = (file: string): string => files.find(([path]) => path.endsWith(`/Tests/Db/${file}`))?.[1] ?? '';
      expect(source('UserRepositoryTests.cs'), name).toContain('await SchemaGate.RunOnceAsync(provider + "|" + connectionString, () =>');
      expect(source('UserRepositoryTests.cs'), name).not.toContain('SchemaReady');
      expect(source('OnceGate.cs'), name).toMatch(/await setUp\(\);\n\s+done\.Add\(key\);/);
      expect(source('OnceGateTests.cs'), name).toContain('public async Task RunsTheSetUpAgainAfterItFailed()');
      expect(source('OnceGateTests.cs'), name).toContain('public async Task RunsTheSetUpAgainAfterItWasCancelled()');
    }
    expect([...gen(combo('cs-db-no-examples-single')).keys()].filter((path) => path.includes('OnceGate'))).toEqual([]);
  });

  it('keeps the connection strings out of the messages and logs of the database code (10d-int expert N-8)', () => {
    for (const name of [...combos.keys()].filter((n) => n.startsWith('cs-db-'))) {
      for (const [path, content] of textFiles(gen(combo(name)))) {
        if (!path.endsWith('.cs')) continue;
        // No interpolated connection string, and no DbUp EnsureDatabase (it logs the master connection string).
        expect(content, `${name} ${path}`).not.toMatch(/\$"[^"\n]*\{[^{}"]*[Cc]onnectionString[^{}"]*\}|EnsureDatabase/);
        expect(content, `${name} ${path}`).not.toMatch(/Console\.Write|LogInformation\([^)]*[Cc]onnection/);
      }
    }
  });

  it('starts no prose line of the README with a stray space (10d-int QA L2)', () => {
    for (const name of [...combos.keys()].filter((n) => n.startsWith('cs-'))) {
      const strays = text(gen(combo(name)), 'README.md')
        .split('\n')
        .filter((line) => /^ \S/.test(line));
      expect(strays, name).toEqual([]);
    }
  });

  it('keeps the Db helpers but generates no database test without examples', () => {
    const paths = [...gen(combo('cs-db-no-examples-single')).keys()];
    expect(paths).toContain('tests/CsDbNoExamplesSingle.Tests/Db/SqlDatabase.cs');
    expect(paths.filter((p) => /\/Tests\/Db\/\w+Tests\.cs$/.test(p))).toEqual([]);
    expect(paths.filter((p) => p.endsWith('.sql'))).toEqual([]);
  });

  it('documents the databases in the README only when the db step has a choice', () => {
    expect(text(gen(combo('cs-db-postgresql-dapper-dbup-tc-single')), 'README.md')).toContain('## Databases');
    expect(text(gen(combo('cs-defaults-single')), 'README.md')).not.toContain('## Databases');
  });

  it('joins the README lists with "and" and names only the big images of the chosen servers (QA 10d L-4)', () => {
    const base = combo('cs-db-sqlite-ado-single');
    const readme = (db: string[]): string =>
      text(gen({ ...base, choices: { ...base.choices, db } }), 'README.md').replace(/\s+/g, ' ');
    const mssql = readme(['ado-net', 'dapper', 'mssql', 'postgresql', 'testcontainers']);
    expect(mssql).toContain('by provider name (`postgresql` and `mssql`)');
    expect(mssql).toContain('every data access library (ADO.NET and Dapper)');
    expect(mssql).toContain('on PostgreSQL and SQL Server in Docker containers');
    expect(mssql).toContain('| PostgreSQL | `postgres:17-alpine` | PostgreSQL License |');
    expect(mssql).toContain('| SQL Server | `mcr.microsoft.com/mssql/server:2022-latest` | ⚠ SQL Server Developer Edition');
    expect(mssql).toContain('pulls the images (SQL Server about 1-1.5 GB):');
    expect(mssql).not.toContain('Oracle');
    const both = readme(['dapper', 'mssql', 'oracle', 'redis', 'testcontainers']);
    expect(both).toContain('pulls the images (SQL Server and Oracle Database about 1-1.5 GB each):');
    expect(both).toContain('| Oracle Database Free | `gvenzl/oracle-free:23-slim-faststart` | ⚠ Oracle Free Use Terms and Conditions');
    expect(both).toContain('| Valkey (Redis-compatible) | `valkey/valkey:8-alpine` | BSD-3-Clause |');
    expect(readme(['dapper', 'postgresql', 'testcontainers'])).toContain('The first run pulls the images:');
  });

  it('marks MongoDB restrictive for its SSPL server, and names the server licenses of MongoDB and Redis (10d-int expert B-2)', () => {
    const mongodb = catalog.options.find((o) => o.id === 'mongodb')!;
    expect(mongodb.license).toMatchObject({ spdx: 'Apache-2.0', restrictive: true });
    expect(mongodb.license.note?.en).toContain('Server Side Public License v1 (SSPL-1.0)');
    expect(catalog.options.find((o) => o.id === 'redis')!.license.restrictive).toBeUndefined();
    const base = combo('cs-db-sqlite-ado-single');
    const readme = (db: string[]): string =>
      text(gen({ ...base, choices: { ...base.choices, db } }), 'README.md').replace(/\s+/g, ' ');
    const plain = readme(['mongodb', 'redis']);
    expect(plain).toContain('⚠ The driver is Apache-2.0, but the MongoDB server is under the Server Side Public License v1 (SSPL-1.0)');
    expect(plain).toContain('Valkey, its BSD-3-Clause fork, speaks the same protocol.');
    const containers = readme(['mongodb', 'redis', 'testcontainers']);
    expect(containers).toContain('| MongoDB | `mongo:8.0` | ⚠ Server Side Public License v1 (SSPL-1.0), not OSI-approved |');
    expect(containers).toContain('speaks the same protocol and is the server of the Docker tests.');
    expect(containers).toContain('every server but Valkey gets a new random password');
  });

  it('explains the Microsoft.Bcl.Cryptography pin next to its version (QA 10d L-7)', () => {
    const props = text(gen(combo('cs-db-mariadb-mssql-dapper-dbup-tc-single')), 'Directory.Packages.props');
    expect(props).toMatch(/GHSA-jhxf-6qff-p2jg[^]*-->\n {4}<PackageVersion Include="Microsoft\.Bcl\.Cryptography"/);
    expect(text(gen(combo('cs-db-postgresql-ado-configured-single')), 'Directory.Packages.props')).not.toContain('<!-- A transitive pin');
  });

  it('reserves the database names for the root namespace only with a db option (QA 10d L-6)', () => {
    const base = combo('cs-db-sqlite-ado-single');
    const named = (artifactId: string, db: string[]): string =>
      csLayoutOf(resolveCs({ ...base, project: { ...base.project, artifactId }, choices: { ...base.choices, db } })).name;
    for (const id of ['database', 'session', 'create']) {
      const plain = csNameOf(id);
      expect(CS_DB_RESERVED_NAMES.has(plain), id).toBe(true);
      expect(named(id, []), id).toBe(plain);
      expect(named(id, ['ado-net']), id).toBe(`${plain}Framework`);
    }
    expect(named('task', [])).toBe('TaskFramework');
  });

  it('names the secret stores of the chosen config options and the image terms of the chosen servers (10d expert S-1, S-4)', () => {
    const base = combo('cs-db-sqlite-ado-single');
    const readme = (db: string[], config: string[]): string =>
      text(gen({ ...base, choices: { ...base.choices, db, config } }), 'README.md').replace(/\s+/g, ' ');
    const secrets = (config: string[]): string | undefined =>
      /with its password, in (.*?), never in/.exec(readme(['ado-net', 'sqlite'], config))?.[1];
    expect(secrets([])).toBe('an environment variable');
    expect(secrets(['ms-configuration'])).toBe('an environment variable or the user secrets');
    expect(secrets(['dotnetenv'])).toBe('an environment variable or the git-ignored `.env`');
    expect(secrets(['ms-configuration', 'dotnetenv'])).toBe('an environment variable, the user secrets or the git-ignored `.env`');
    const mssql = readme(['dapper', 'mssql', 'testcontainers'], []);
    expect(mssql).toContain('pinned by the digest of its tag');
    expect(mssql).toContain('`ACCEPT_EULA=Y`');
    expect(mssql).not.toContain('Oracle Free Use');
    const oracle = readme(['dapper', 'oracle', 'testcontainers'], []);
    expect(oracle).toContain('Oracle Free Use Terms and Conditions');
    expect(oracle).not.toContain('ACCEPT_EULA');
  });

  it('masks the password of a MongoDB and a Redis connection string and checks it in a smoke test (10d expert C-4)', () => {
    const files = gen(combo('cs-db-mongodb-redis-tc-single'));
    for (const helper of ['DocumentDatabase', 'KeyValueStore']) {
      const [, content] = [...textFiles(files)].find(([path]) => path.endsWith(`/Db/${helper}.cs`)) ?? [];
      expect(content, helper).toContain('public static string Mask(string connectionString)');
    }
    for (const tests of ['MongoTests', 'RedisTests']) {
      const [, content] = [...textFiles(files)].find(([path]) => path.endsWith(`/Tests/Db/${tests}.cs`)) ?? [];
      expect(content, tests).toMatch(/\[Category\("Smoke"\)\]\n {4}public void MasksThePassword\(\)/);
    }
  });

  it('writes .env.example with DotNetEnv and a database only, listing the keys of the chosen options commented out and empty (10d expert round 3, R-C271)', () => {
    const base = combo('cs-db-sqlite-ado-single');
    const example = (db: string[], config: string[]): string | undefined => {
      const files = gen({ ...base, choices: { ...base.choices, db, config } });
      return files.has('.env.example') ? text(files, '.env.example') : undefined;
    };
    expect(example(['ado-net', 'postgresql', 'mongodb'], ['ms-configuration'])).toBeUndefined();
    const keys = (env: string | undefined): string[] => {
      const lines = (env ?? '').split('\n').filter((line) => line !== '');
      expect(lines.filter((line) => !line.startsWith('#'))).toEqual([]);
      return lines.filter((line) => /^# (ENV|TEST_[A-Z]+)=/.test(line)).map((line) => line.slice(2));
    };
    const db = example(['ado-net', 'postgresql', 'sqlite', 'mongodb', 'redis'], ['dotnetenv']);
    expect(keys(db)).toEqual([
      'ENV=', 'TEST_DBPROVIDER=', 'TEST_DBCONNECTIONSTRING=', 'TEST_MONGOCONNECTIONSTRING=', 'TEST_REDISCONNECTIONSTRING=',
    ]);
    expect(db).toContain('# The database under test: postgresql, sqlite (default postgresql)');
    expect(db).toContain('#   postgresql: Host=localhost;Port=5432;Database=tests;Username=tests;Password=<password>\n#   sqlite: Data Source=tests.db\n');
    expect(db).not.toMatch(/mssql|oracle|mysql|BASEURL/);
    const redisOnly = example(['redis'], ['dotnetenv']);
    expect(keys(redisOnly)).toEqual(['ENV=', 'TEST_REDISCONNECTIONSTRING=']);
    // Without a database the C# output stays as on main (R-C271): no .env.example, also with DotNetEnv.
    expect(gen(combo('cs-defaults-single')).has('.env.example')).toBe(false);
    const web = gen({ ...combo('cs-defaults-single'), choices: { ...combo('cs-defaults-single').choices, db: ['ado-net', 'postgresql'], config: ['dotnetenv'] } });
    expect(keys(text(web, '.env.example'))).toEqual([
      'ENV=', 'TEST_BASEURL=', 'TEST_LOCALE=', 'TEST_VIEWPORTWIDTH=', 'TEST_VIEWPORTHEIGHT=', 'TEST_DBPROVIDER=', 'TEST_DBCONNECTIONSTRING=',
    ]);
  });
});

describe('runners, Selenium, multi and CI (plan 10b)', () => {
  it('runs xUnit v3 on VSTest with xRetry and MaxParallelThreads, and MSTest from its own packages with class-level parallelism', () => {
    const xunit = gen(combo('cs-xunit-playwright-single'));
    const xunitProject = text(xunit, 'tests/CsXunitPlaywrightSingle.Tests/CsXunitPlaywrightSingle.Tests.csproj');
    expect(packageReferences(xunitProject)).toEqual(expect.arrayContaining(['xunit.v3.mtp-off', 'xRetry.v3', 'Microsoft.Playwright.Xunit.v3']));
    expect(xunitProject).toContain('<Using Include="xRetry.v3" />');
    expect(text(xunit, 'tests/CsXunitPlaywrightSingle.Tests/.runsettings')).toContain('<MaxParallelThreads>4</MaxParallelThreads>');
    expect(text(xunit, 'tests/CsXunitPlaywrightSingle.Tests/Tests/Web/LoginTests.cs')).toContain('[RetryFact(3)]');

    const mstest = gen(combo('cs-mstest-playwright-multi'));
    const web = 'tests/CsMstestPlaywrightMulti.Web.Tests';
    expect(packageReferences(text(mstest, `${web}/CsMstestPlaywrightMulti.Web.Tests.csproj`))).toEqual(
      expect.arrayContaining(['MSTest.TestFramework', 'MSTest.TestAdapter', 'MSTest.Analyzers', 'Microsoft.Playwright.MSTest.v4']),
    );
    for (const dir of [web, 'tests/CsMstestPlaywrightMulti.Api.Tests']) {
      expect(text(mstest, `${dir}/MSTestSettings.cs`)).toContain('[assembly: Parallelize(Workers = 4, Scope = ExecutionScope.ClassLevel)]');
    }
  });

  it('drives Selenium through the DriverFactory of the framework library, without a Playwright package', () => {
    const tree = gen(combo('cs-selenium-xunit-multi'));
    const framework = 'src/CsSeleniumXunitMulti.Framework';
    expect(tree.has(`${framework}/Support/DriverFactory.cs`)).toBe(true);
    expect(packageReferences(text(tree, `${framework}/CsSeleniumXunitMulti.Framework.csproj`))).toEqual(
      expect.arrayContaining(['Selenium.WebDriver', 'Selenium.Support']),
    );
    expect(text(tree, 'Directory.Packages.props')).not.toContain('Microsoft.Playwright');
    const baseTest = text(tree, 'tests/CsSeleniumXunitMulti.Web.Tests/Support/BaseTest.cs');
    expect(baseTest).toContain('DriverFactory');
    expect(baseTest).toContain('ITakesScreenshot');
    expect(text(tree, 'README.md')).toContain('Selenium');
  });

  it('rejects WebKit with Selenium and Allure with xUnit v3 or MSTest (G-8), and no C# module name clashes with the artifact id', () => {
    const base = combo('cs-selenium-nunit-single');
    const codes = (selection: Selection): string[] => validateSelection(catalog, selection).map((issue) => issue.code);
    expect(codes(base)).toEqual([]);
    expect(codes({ ...base, choices: { ...base.choices, browsers: ['webkit'] } })).toHaveLength(1);
    for (const runner of ['xunit-v3', 'mstest']) {
      expect(codes({ ...base, choices: { ...base.choices, runner: [runner] } }), runner).not.toEqual([]);
    }
    const multi = combo('cs-starter-web-api-multi');
    for (const artifactId of ['framework', 'tests', 'ui-tests', 'api-tests']) {
      expect(codes({ ...multi, project: { ...multi.project, artifactId } }), artifactId).toEqual([]);
    }
  });

  it('targets .NET 11 with dotnet-11 and copies every project file into the Docker image before the restore', () => {
    const tree = gen(combo('cs-dotnet11-nunit-multi'));
    expect((JSON.parse(text(tree, 'global.json')) as { sdk: { version: string } }).sdk.version).toBe('11.0.100');
    expect(text(tree, 'Directory.Build.props')).toContain('<TargetFramework>net11.0</TargetFramework>');
    const dockerfile = text(tree, 'Dockerfile');
    // S-6: the SDK image names its Ubuntu release (MCR has no 11.0-noble; Playwright knows Ubuntu 26.04).
    expect(dockerfile).toContain('FROM mcr.microsoft.com/dotnet/sdk:11.0-resolute\n');
    expect(text(gen(combo('cs-docker-single')), 'Dockerfile')).toContain('FROM mcr.microsoft.com/dotnet/sdk:10.0-noble\n');
    const restore = dockerfile.indexOf('dotnet restore');
    expect(restore).toBeGreaterThan(0);
    for (const project of csLayoutOf(resolveCs(combo('cs-dotnet11-nunit-multi'))).projects) {
      const copy = dockerfile.indexOf(`COPY ${project.csproj} ${project.dir}/`);
      expect(copy, project.csproj).toBeGreaterThan(0);
      expect(copy, project.csproj).toBeLessThan(restore);
    }
  });

  it('writes the file of every CI with the smoke filter of the runner, and Google Chrome for Selenium in a container', () => {
    const files: Record<string, string> = {
      'github-actions': '.github/workflows/tests.yml',
      'gitlab-ci': '.gitlab-ci.yml',
      'azure-pipelines': 'azure-pipelines.yml',
      'bitbucket-pipelines': 'bitbucket-pipelines.yml',
      circleci: '.circleci/config.yml',
      jenkins: 'Jenkinsfile',
      teamcity: '.teamcity/settings.kts',
    };
    const base = combo('cs-selenium-mstest-single');
    for (const [ci, path] of Object.entries(files)) {
      const vcs = ci === 'github-actions' ? ['github'] : ci === 'gitlab-ci' ? ['gitlab'] : base.choices.vcs!;
      const tree = gen({ ...base, choices: { ...base.choices, ci: [ci], vcs } });
      const content = text(tree, path);
      expect(content, ci).toContain('TestCategory=Smoke');
      // The evidence of the failed web tests (S-3): the Selenium screenshots are kept with the reports.
      expect(content, ci).toMatch(/\*\*\/screenshots\/|-name screenshots/);
      // Jenkins and TeamCity do not set CI, which turns off the Chrome sandbox under root in DriverFactory (S-4).
      if (ci === 'jenkins') expect(content).toContain("CI = 'true'");
      if (ci === 'teamcity') expect(content.match(/param\("env\.CI", "true"\)/g)).toHaveLength(2);
      if (['gitlab-ci', 'bitbucket-pipelines', 'circleci'].includes(ci)) expect(content, ci).toContain('google-chrome-stable');
      // C-1: the nightly run of Bitbucket skips the format check, as the other CIs do.
      if (ci === 'bitbucket-pipelines') expect(content.slice(content.indexOf('nightly-full:'))).not.toContain('dotnet format');
      // R-2: the scheduled run sets the full suite in its script, not through a variable default.
      if (ci === 'bitbucket-pipelines') expect(content.slice(content.indexOf('nightly-full:'))).toContain('- export SUITE=full ENV=');
      // R-3: the nightly workflow of CircleCI turns the format check off.
      if (ci === 'circleci') {
        expect(content).toContain('condition: << parameters.format >>');
        expect(content.slice(content.indexOf('  nightly-full:'))).toContain('format: false');
      }
      // C-2: a new NuGet cache with new package versions.
      if (ci === 'bitbucket-pipelines') expect(content).toMatch(/nuget:\n\s+key:\n\s+files:\n\s+- Directory\.Packages\.props\n/);
      // C-3: a new push to the merge request cancels the running jobs.
      if (ci === 'gitlab-ci') expect(content).toContain('  interruptible: true\n');
      for (const other of Object.values(files)) if (other !== path) expect(tree.has(other), `${ci}: ${other}`).toBe(false);
    }
  });

  it('keys the browser cache of GitHub Actions by Directory.Packages.props and saves no cache from a pull request (S-1, S-2)', () => {
    const workflow = text(gen(combo('cs-defaults-single')), '.github/workflows/tests.yml');
    expect(workflow).toContain("key: playwright-${{ runner.os }}-${{ hashFiles('Directory.Packages.props') }}-");
    const saves = workflow.match(/- name: Save the \w+ cache\n\s+if: .+/g) ?? [];
    expect(saves).toHaveLength(2);
    for (const save of saves) expect(save).toContain("github.event_name != 'pull_request'");
  });

  it('Dependabot updates the NuGet packages and the SDK of global.json, without a new major .NET (S-5)', () => {
    const dependabot = text(gen(combo('cs-defaults-single')), '.github/dependabot.yml');
    expect(dependabot.match(/package-ecosystem: \S+/g)).toEqual([
      'package-ecosystem: nuget',
      'package-ecosystem: dotnet-sdk',
      'package-ecosystem: github-actions',
    ]);
    const sdk = dependabot.indexOf('package-ecosystem: dotnet-sdk');
    const major = dependabot.indexOf('- version-update:semver-major', sdk);
    expect(major).toBeGreaterThan(sdk);
    expect(major).toBeLessThan(dependabot.indexOf('package-ecosystem: github-actions'));
    // R-5: the agents of Jenkins and TeamCity need the SDK of such a pull request first.
    const base = combo('cs-defaults-single');
    for (const [ci, path] of [['jenkins', 'Jenkinsfile'], ['teamcity', '.teamcity/settings.kts']] as const) {
      const pipeline = text(gen({ ...base, choices: { ...base.choices, ci: [ci] } }), path);
      expect(pipeline, ci).toContain('to a new feature band (for example 10.0.100 to 10.0.200)');
    }
  });

  it('checks compose.yaml and builds the image under a lowercase tag in the nightly docker job of GitHub Actions (S-7)', () => {
    const tree = gen(combo('cs-docker-single'));
    const workflow = text(tree, '.github/workflows/tests.yml');
    expect(workflow).toMatch(/\n {2}docker:\n {4}if: github\.event_name != 'pull_request'\n/);
    expect(workflow).toContain('run: docker compose config -q');
    expect(workflow).toContain('run: docker build -t cs-docker-single-tests:ci .');
    expect(text(tree, 'Dockerfile')).toContain('docker build -t cs-docker-single-tests . &&');
    expect(text(gen(combo('cs-defaults-single')), '.github/workflows/tests.yml')).not.toMatch(/\n {2}docker:/);
  });

  it('installs Microsoft Edge last, and leaves it and the system libraries to the admin of an agent without root (M-1)', () => {
    const base = combo('cs-defaults-single');
    const config = (browsers: string[], ci: string[]): FileTree => gen({ ...base, choices: { ...base.choices, browsers, ci } });
    // msedge last: an installed Edge without CI set ends `playwright install` before the browsers after it.
    expect(csBrowsersOf(resolveCs({ ...base, choices: { ...base.choices, browsers: ['edge', 'firefox', 'webkit'] } }))).toMatchObject({
      install: 'firefox webkit msedge',
      download: 'firefox webkit',
      edge: true,
    });
    expect(text(config(['edge', 'firefox'], ['azure-pipelines']), 'azure-pipelines.yml')).toMatch(/playwright\.ps1 install --with-deps firefox msedge\n/);
    const firefoxEdge = text(config(['edge', 'firefox'], ['jenkins']), 'Jenkinsfile');
    expect(firefoxEdge).toMatch(/sh 'pwsh \S+\/playwright\.ps1 install firefox'\n/);
    expect(firefoxEdge).toMatch(/`pwsh \S+\/playwright\.ps1 install-deps firefox`/);
    expect(firefoxEdge).toMatch(/`sudo pwsh \S+\/playwright\.ps1 install msedge` once/);
    const edge = text(config(['edge'], ['jenkins']), 'Jenkinsfile');
    expect(edge).not.toMatch(/sh 'pwsh \S+ install/);
    expect(edge).not.toContain('install-deps');
    const teamcity = text(config(['edge'], ['teamcity']), '.teamcity/settings.kts');
    expect(teamcity).not.toMatch(/^\s+pwsh \S+ install/m);
    expect(teamcity).not.toContain('install-deps');
    expect(teamcity).toMatch(/`sudo pwsh \S+\/playwright\.ps1 install msedge` once/);
  });
});