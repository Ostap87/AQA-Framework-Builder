import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { DENIED_NUGET_PACKAGES, parseSelectionDocument, resolve } from '@fb/engine';
import type { Catalog, ResolvedProject, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { generateCsharp } from '../src/csharp/generate-cs.ts';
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

  it('refuses the multi structure, which comes in plan 10b', () => {
    expect(() => resolveCs({ ...combo('cs-defaults-single'), structure: 'multi' })).toThrow(/UNSUPPORTED_STRUCTURE/);
    const resolved = resolveCs(combo('cs-defaults-single'));
    expect(() => generateCsharp({ ...resolved, structure: 'multi' }, TEMPLATES, META)).toThrow(/single structure only/);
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
      const csproj = text(tree, layout.testsCsproj);
      expect(csproj, name).not.toMatch(/<PackageReference [^>]*Version=/);
      expect(packageReferences(csproj).map((id) => id.toLowerCase()).sort(), name).toEqual(ids);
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
      const csproj = text(tree, csLayoutOf(resolveCs(selection)).testsCsproj);
      for (const { id } of packageVersions(text(tree, 'Directory.Packages.props'))) {
        expect(shared.has(id.toLowerCase()), `${name}: ${id}`).toBe(false);
      }
      for (const id of packageReferences(csproj)) expect(shared.has(id.toLowerCase()), `${name}: ${id}`).toBe(false);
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
    expect(runnerAttrsOf('nunit', 0, true)).toEqual({ parallel: '[Parallelizable(ParallelScope.Self)]', retry: '', retries: 0 });
    expect(() => runnerAttrsOf('mstest', 0, true)).toThrow(/No runner attributes/);
  });

  it('turns retries N into NUnit [Retry(N + 1)] with the flaky browser and network exceptions, fully qualified', () => {
    expect(nunitRetryAttribute(2, true)).toBe(
      '[Retry(3, RetryExceptions = new[] { typeof(global::Microsoft.Playwright.PlaywrightException), typeof(global::System.TimeoutException) })]',
    );
    expect(nunitRetryAttribute(1, false)).toBe(
      '[Retry(2, RetryExceptions = new[] { typeof(global::System.TimeoutException), typeof(global::System.Net.Http.HttpRequestException) })]',
    );
    for (const types of Object.values(NUNIT_RETRY_EXCEPTIONS)) for (const t of types) expect(t).toMatch(/^global::/);
    expect(() => nunitRetryAttribute(-1, true)).toThrow(/whole number/);
    expect(() => nunitRetryAttribute(1.5, true)).toThrow(/whole number/);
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
        expect(shown, `${name}: ${item.id} (${files.join(', ')})`).toBe(present);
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
          const attributes = content.includes('[Explicit(') && content.includes('[Category("Docker")]');
          const fixtures = content.includes('PropertyNames.Category, "Docker"') && content.includes('.Explicit(');
          expect(attributes || fixtures, `${name} ${path}`).toBe(true);
        }
      }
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
    expect(mssql).toContain('(`postgres:17-alpine` and `mcr.microsoft.com/mssql/server:2022-latest`, started on first use');
    expect(mssql).toContain('pulls the images (SQL Server about 1-1.5 GB).');
    expect(mssql).not.toContain('Oracle');
    const both = readme(['dapper', 'mssql', 'oracle', 'redis', 'testcontainers']);
    expect(both).toContain('pulls the images (SQL Server and Oracle Database about 1-1.5 GB each).');
    expect(both).toContain('`gvenzl/oracle-free:23-slim-faststart` and `redis:7-alpine`, started');
    expect(readme(['dapper', 'postgresql', 'testcontainers'])).toContain('The first run pulls the images.');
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
    expect(mssql).toContain('pin a patch tag or a digest');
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

  it('writes .env.example with DotNetEnv only, listing the keys of the chosen options commented out and empty (10d expert round 3)', () => {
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
    const web = text(gen(combo('cs-defaults-single')), '.env.example');
    expect(keys(web)).toEqual(['ENV=', 'TEST_BASEURL=', 'TEST_LOCALE=', 'TEST_VIEWPORTWIDTH=', 'TEST_VIEWPORTHEIGHT=']);
    expect(web).not.toMatch(/TEST_DB|MONGO|REDIS/);
  });
});