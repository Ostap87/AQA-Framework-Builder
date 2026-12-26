import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { DENIED_NUGET_PACKAGES, defaultSelection, parseSelectionDocument, resolve, validateSelection } from '@fb/engine';
import type { Catalog, ResolvedProject, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { csBrowsersOf, generateCsharp } from '../src/csharp/generate-cs.ts';
import { ASPNETCORE_SHARED_PACKAGES } from '../src/csharp/csproj.ts';
import { CS_RESERVED_NAMES, csLayoutOf, csNameOf, csTestProjects } from '../src/csharp/layout.ts';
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
const COMBO_NAMES = readdirSync(COMBOS).filter((n) => n.startsWith('cs-') && n.endsWith('.json')).map((n) => n.replace(/\.json$/, '')).sort();

let catalog: Catalog;
const combos = new Map<string, Selection>();

beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'csharp'));
  for (const name of COMBO_NAMES) {
    const parsed = parseSelectionDocument(readFileSync(join(COMBOS, `${name}.json`), 'utf8'));
    if (!parsed.ok) throw new Error(`${name}: ${parsed.error.en}`);
    combos.set(name, parsed.selection);
  }
});

const combo = (name: string): Selection => {
  const selection = combos.get(name);
  if (selection === undefined) throw new Error(`no combo ${name}`);
  return selection;
};
/** One result per selection object: many tests walk over every combo, and no test changes a selection or a tree. */
const once = <T>(make: (selection: Selection) => T): ((selection: Selection) => T) => {
  const made = new WeakMap<Selection, { value: T }>();
  return (selection) => {
    const known = made.get(selection) ?? { value: make(selection) };
    made.set(selection, known);
    return known.value;
  };
};
const resolveCs = once((selection): ResolvedProject => resolve(catalog, selection));
const gen = once((selection): FileTree => generate(resolveCs(selection), TEMPLATES, META));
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
 * the root of a `using`, an `or` pattern, a `foreach` declaration and a cast (also inside an interpolated string).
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
  /\bor\s+([A-Z]\w*)/g,
  /\bforeach\s*\(\s*([A-Z]\w*)/g,
  /\bcatch\s*\(\s*([A-Z]\w*)\s*\)/g,
];

/** A cast before a name or a bracket: `((IPEndPoint)endpoint).Port`; read before the strings are dropped. */
const CASTS = /\(\(([A-Z]\w*)\)(?=[A-Za-z(])/g;

describe('generateCsharp (plan 10a)', () => {
  it('reads every C# combo', () => {
    expect(COMBO_NAMES.length).toBeGreaterThanOrEqual(11);
    expect([...combos.keys()]).toEqual(COMBO_NAMES);
  });

  it.each(COMBO_NAMES)('writes every text file of %s as UTF-8 without a BOM and with LF line ends only', (name) => {
    for (const [path, content] of textFiles(gen(combo(name)))) {
      expect(content.startsWith('\uFEFF'), `${name}: ${path} starts with a BOM`).toBe(false);
      expect(content.includes('\r'), `${name}: ${path} has a CR`).toBe(false);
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
    expect(text(tree, 'README.md')).toContain('Visual Studio 2026 (18.0 or later');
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
    for (const id of ['task', 'serilog', 'logging', 'environment', 'path', 'file', 'console', 'uri', 'user', 'test-context', 'create-topics-exception', 'stopwatch']) {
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
      for (const m of source.matchAll(CASTS)) used.add(`${m[1]!} (${path})`);
      const code = source
        .replace(/\{\{[^}]*\}\}/g, ' ')
        // A raw string without holes is text, not code.
        .replace(/(?<![$"])"""(?!")[\s\S]*?"""/g, '""')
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

describe('Protocol Buffers items (plan 10c)', () => {
  it('compiles every .proto file with Grpc.Tools: messages only without a service, the server base classes only next to the stub (R-C41)', () => {
    const selection = combo('cs-grpc-protobuf-single');
    const path = csLayoutOf(resolveCs(selection)).testsCsproj;
    const csproj = (protocols: string[], includeExamples = true): string =>
      text(gen({ ...selection, project: { ...selection.project, includeExamples }, choices: { ...selection.choices, protocols } }), path);
    const both = csproj(['grpc', 'protobuf']);
    expect(both).toContain('<Protobuf Include="Protos/users.proto" GrpcServices="Both" />');
    expect(both).toContain('<Protobuf Include="Protos/order.proto" GrpcServices="None" />');
    expect(both).not.toMatch(/<None [^>]*\.proto"/);
    expect(both).toContain('<PackageReference Include="Grpc.Tools" PrivateAssets="all" />');
    expect(both).toContain('<PackageReference Include="Google.Protobuf" />');
    expect(both).toContain('<PackageReference Include="Grpc.AspNetCore.Server" />');
    const clientOnly = csproj(['grpc', 'protobuf'], false);
    expect(clientOnly).toContain('<Protobuf Include="Protos/users.proto" GrpcServices="Client" />');
    expect(clientOnly).not.toContain('Grpc.AspNetCore.Server');
    expect(clientOnly).not.toContain('Microsoft.AspNetCore.App');
    const messagesOnly = csproj(['protobuf']);
    expect(messagesOnly).toContain('<Protobuf Include="Protos/order.proto" GrpcServices="None" />');
    expect(messagesOnly).not.toContain('users.proto');
    expect(csproj(['websocket'])).not.toContain('<Protobuf ');
  });

  it('lists the gRPC server package only when a project hosts the example stub server (R-C41)', () => {
    const selection = combo('cs-api-protocols-no-examples-single');
    expect(selection.choices['protocols']).toContain('grpc');
    const tree = gen(selection);
    expect(text(tree, 'Directory.Packages.props')).not.toContain('Grpc.AspNetCore.Server');
    expect(text(tree, csLayoutOf(resolveCs(selection)).testsCsproj)).toContain('GrpcServices="Client"');
    const multi = gen(combo('cs-protocols-all-mstest-multi'));
    const owners = [...multi].filter(([p, f]) => p.endsWith('.csproj') && String(f.content).includes('Grpc.AspNetCore.Server')).map(([p]) => p);
    expect(owners).toEqual(['src/CsProtocolsAllMstestMulti.Framework/CsProtocolsAllMstestMulti.Framework.csproj']);
  });
});

describe('in-process servers (R-C37)', () => {
  it('gives the project that hosts Kestrel the ASP.NET Core framework and drops the packages it already contains', () => {
    const net10 = gen(combo('cs-defaults-single'));
    const [net10Csproj] = [...net10].filter(([p]) => p.endsWith('.csproj')).map(([, f]) => String(f.content));
    expect(net10Csproj).toContain('<FrameworkReference Include="Microsoft.AspNetCore.App" />');
    const net11 = combo('cs-dotnet11-nunit-multi');
    const tree = gen(net11);
    const framework = csLayoutOf(resolveCs(net11)).projects[0]!;
    const library = text(tree, framework.csproj);
    expect(library).toContain('<FrameworkReference Include="Microsoft.AspNetCore.App" />');
    const shared = new Set(ASPNETCORE_SHARED_PACKAGES.map((id) => id.toLowerCase()));
    expect(packageReferences(library).filter((id) => shared.has(id.toLowerCase()))).toEqual([]);
    expect(packageVersions(text(tree, 'Directory.Packages.props')).filter((p) => shared.has(p.id.toLowerCase()))).toEqual([]);
    // The test projects declare it too, or their restore resolves the floor of a transitive dependency of a dropped package.
    for (const project of csLayoutOf(resolveCs(net11)).projects.slice(1)) {
      expect(text(tree, project.csproj), project.csproj).toContain('<FrameworkReference Include="Microsoft.AspNetCore.App" />');
    }
    const noServer = gen(combo('cs-no-examples-single'));
    for (const [path, file] of noServer) if (path.endsWith('.csproj')) expect(String(file.content), path).not.toContain('FrameworkReference');
  });
});

describe('option texts (QA 10c M-2)', () => {
  it('names only C# files that a combo with the option and its examples generates', () => {
    const missing: string[] = [];
    const generated = new Map<Selection, string[]>();
    const pathsOf = (s: Selection): string[] => generated.get(s) ?? generated.set(s, [...gen(s).keys()]).get(s)!;
    for (const option of catalog.options) {
      const named = new Set([option.details.en, option.details.uk].flatMap((t) => [...t.matchAll(/[\w./]*\w\.cs\b/g)].map((m) => m[0])));
      if (named.size === 0) continue;
      const paths = [...combos.values()]
        .filter((s) => s.project.includeExamples !== false && resolveCs(s).options.some((o) => o.option.id === option.id))
        .flatMap(pathsOf);
      if (paths.length === 0) missing.push(`${option.id}: no combo with the examples`);
      for (const file of named) if (!paths.some((p) => p === file || p.endsWith(`/${file}`))) missing.push(`${option.id}: ${file}`);
    }
    expect(missing).toEqual([]);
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
      contextProperty: '',
      category: 'Category',
      docker: '[Category("Docker")]',
      cloud: '[Category("Cloud")]',
      property: 'Property',
      namedTest: 'TestCase(TestName = ',
      skip: 'Assert.Ignore',
      cancellationToken: 'TestContext.CurrentContext.CancellationToken',
    });
    expect(() => runnerAttrsOf('junit5', 0, 'playwright')).toThrow(/No runner attributes/);
  });

  it('counts the retries of every runner its own way: xRetry and NUnit attempts, MSTest repeats (plan 10b)', () => {
    expect(runnerAttrsOf('xunit-v3', 0, 'playwright')).toMatchObject({ testClass: '', test: '[Fact]', theory: '[Theory]', retry: '' });
    expect(runnerAttrsOf('xunit-v3', 2, 'playwright')).toMatchObject({ test: '[RetryFact(3)]', theory: '[RetryTheory(3)]', retry: '' });
    expect(runnerAttrsOf('xunit-v3', 0, 'other')).toMatchObject({ smoke: '[Trait("Category", "Smoke")]', smokeFilter: 'Category=Smoke' });
    expect(runnerAttrsOf('mstest', 0, 'other')).toMatchObject({ testClass: '[TestClass]', test: '[TestMethod]', retry: '' });
    expect(runnerAttrsOf('mstest', 2, 'selenium')).toMatchObject({ retry: '[Retry(2)]', smoke: '[TestCategory("Smoke")]', smokeFilter: 'TestCategory=Smoke' });
    expect(runnerAttrsOf('xunit-v3', 0, 'other')).toMatchObject({ category: 'Category', docker: '[Trait("Category", "Docker")]', skip: 'Assert.Skip' });
    expect(runnerAttrsOf('mstest', 0, 'other')).toMatchObject({ category: 'TestCategory', cloud: '[TestCategory("Cloud")]', skip: 'Assert.Inconclusive', cancellationToken: 'TestContext.CancellationToken' });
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

describe('AGENTS.md (R-C453)', () => {
  it('is a default of the patterns step, as in the other catalogs, and part of the default starter', () => {
    expect(defaultSelection(catalog, combo('cs-reportportal-single').project).choices['patterns']).toEqual(['adr', 'agents-md']);
    expect(catalog.starters?.find((s) => s.id === 'web-api')?.choices['patterns']).toEqual(['adr', 'agents-md']);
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

  it('keeps every container test out of the smoke and full runs by the Docker category (R-C274)', () => {
    const dbCombos = [...combos.keys()].filter((n) => n.startsWith('cs-db-'));
    expect(dbCombos.length).toBeGreaterThan(10);
    for (const name of dbCombos) {
      const docker = combo(name).choices['db']?.includes('testcontainers') === true;
      for (const [path, content] of textFiles(gen(combo(name)))) {
        if (!/\/Tests\/Db\/\w+Tests\.cs$/.test(path)) continue;
        if (!docker) expect(content, `${name} ${path}`).not.toContain('Docker');
        else if (content.includes('DbContainers.')) {
          // The category alone keeps them out, as with every other Docker test (R-C274): on the test method, the NUnit
          // fixture, or the xUnit and MSTest row.
          const attrs = runnerAttrsOf(combo(name).choices.runner![0]!, 0, 'other');
          const inCategory = content.includes(attrs.docker) || content.includes('PropertyNames.Category, "Docker"') ||
            content.includes('row.WithTrait("Category", "Docker")') || content.includes('TestCategories = ["Docker"]');
          expect(inCategory, `${name} ${path}`).toBe(true);
          // No second switch beside the category.
          expect(content, `${name} ${path}`).not.toMatch(/\bExplicit\b|DockerRun\b|RUN_DOCKER_TESTS/);
          // A machine without an engine skips them, a CI agent fails them (DockerRuntime).
          expect(content, `${name} ${path}`).toContain('DockerRuntime.StartAsync(');
          // The endpoint of the engine is null without one, so nothing may read it before the start that skips the test.
          const endpoint = content.indexOf('DockerEndpointAuthConfig');
          if (endpoint >= 0) expect(endpoint, `${name} ${path}`).toBeGreaterThan(content.indexOf('DockerRuntime.StartAsync('));
        }
      }
    }
  });

  it('keeps the test program of every combo within the Windows path limit on the CI runner (R-C286)', () => {
    // xUnit v3 starts <Name>.exe of the test project as a process of its own, which fails with Win32Exception (206) from
    // 260 characters on. The harness writes the projects under this folder on the windows-latest runner.
    const root = 'D:\\a\\AQA-Framework-Builder\\AQA-Framework-Builder\\harness\\.out\\';
    const tooLong: string[] = [];
    let programs = 0;
    for (const [name, selection] of combos) {
      const resolved = resolveCs(selection);
      for (const { dir, name: program } of csTestProjects(csLayoutOf(resolved))) {
        const path = `${root}${name}\\${dir.replaceAll('/', '\\')}\\bin\\Debug\\net${resolved.runtimeVersion}.0\\${program}.exe`;
        programs++;
        if (path.length > 255) tooLong.push(`${path.length} ${name}`);
      }
    }
    expect(programs).toBeGreaterThanOrEqual(combos.size);
    expect(tooLong).toEqual([]);
  });

  it('explains the Windows path limit in the README of xUnit v3 projects only (R-C286)', () => {
    for (const [name, documented] of [['cs-db-xunit-no-examples-tc-multi', true], ['cs-db-sqlite-ado-single', false], ['cs-db-mstest-no-examples-tc-single', false]] as const) {
      expect(text(gen(combo(name)), 'README.md').includes('`Win32Exception (206)`'), name).toBe(documented);
    }
  });

  it('puts the database code in the framework library and its tests in the API tests with multi (R-C251)', () => {
    const files = gen(combo('cs-db-mstest-three-dbs-dapper-dbup-tc-multi'));
    const paths = [...files.keys()];
    const framework = 'src/CsDbMstestThreeDbsDapperDbupTcMulti.Framework';
    const api = 'tests/CsDbMstestThreeDbsDapperDbupTcMulti.Api.Tests';
    expect(paths).toEqual(expect.arrayContaining([
      `${framework}/Db/SqlDatabase.cs`, `${framework}/Db/DbContainers.cs`, `${framework}/Db/Migrations/0001_create_users.sql`,
      `${api}/Tests/Db/UserRepositoryTests.cs`, `${framework}/Infra/DockerRuntime.cs`,
    ]));
    expect(paths.filter((p) => p.includes('/Db/') && !p.startsWith(`${framework}/Db/`) && !p.startsWith(`${api}/Tests/Db/`))).toEqual([]);
    const frameworkProject = text(files, `${framework}/CsDbMstestThreeDbsDapperDbupTcMulti.Framework.csproj`);
    expect(frameworkProject).toContain('Include="Testcontainers.Oracle"');
    expect(frameworkProject).toContain('Include="dbup-mysql"');
    expect(frameworkProject).not.toMatch(/Include="(MSTest|AwesomeAssertions|JunitXml)/);
    const apiProject = text(files, `${api}/CsDbMstestThreeDbsDapperDbupTcMulti.Api.Tests.csproj`);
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
      'cs-db-mstest-three-dbs-ef-fluentmigrator-tc-single': 'TestContext.CancellationToken',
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
    const tcMulti = combo('cs-db-mstest-three-dbs-dapper-dbup-tc-multi');
    const variants: Record<string, Selection> = {
      'cs-db-mstest-three-dbs-ef-fluentmigrator-tc-single': combo('cs-db-mstest-three-dbs-ef-fluentmigrator-tc-single'),
      'cs-db-mstest-three-dbs-dapper-dbup-tc-multi': tcMulti,
      // With web tests too: their project has run hooks of its own but starts no container.
      'cs-db-mstest-three-dbs-dapper-dbup-tc-multi + playwright': { ...tcMulti, choices: { ...tcMulti.choices, web: ['playwright'] } },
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

  it('documents the Docker run of each runner in the README (R-C274)', () => {
    const readme = (name: string): string => text(gen(combo(name)), 'README.md');
    for (const [name, category] of [
      ['cs-db-postgresql-dapper-dbup-tc-single', 'Category'],
      ['cs-db-xunit-sqlite-postgresql-all-access-dbup-tc-single', 'Category'],
      ['cs-db-mstest-three-dbs-ef-fluentmigrator-tc-single', 'TestCategory'],
    ] as const) {
      expect(readme(name), name).toContain(`\`dotnet test --filter ${category}=Docker\``);
      expect(readme(name), name).toContain('REQUIRE_DOCKER=1');
      expect(readme(name), name).not.toMatch(/xUnit\.Explicit|RUN_DOCKER_TESTS/);
    }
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
      expect(containers.match(/\.WithCreateParameterModifier\(DockerRuntime\.OnLoopback\)/g), name).toHaveLength(builders.length);
      const redis = builders.some((builder) => builder.startsWith('new RedisBuilder('));
      expect(containers.match(/\.WithPassword\(NewPassword\(\)\)/g) ?? [], name).toHaveLength(builders.length - (redis ? 1 : 0));
      // One definition of the bind address, shared with the infrastructure tests (R-C275).
      const [, runtime = ''] = files.find(([path]) => path.endsWith('/Infra/DockerRuntime.cs')) ?? [];
      expect(runtime, name).toContain('binding.HostIP = address.ToString();');
      expect(runtime, name).toContain('return IPAddress.Loopback;');
      expect(containers, name).not.toMatch(/HostIP|IPAddress/);
      // A container the tests cannot reach fails closed before it starts, and again with the host it got.
      expect(containers.match(/DockerRuntime\.EnsureReachable\(container\.Hostname\);/g), name).toHaveLength(2);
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
      'cs-db-mstest-three-dbs-ef-fluentmigrator-tc-single': 'set -- --filter TestCategory!=Docker;',
      'cs-db-postgresql-ado-configured-single': 'then set --; else',
    };
    // The suite descriptions name the filter of the full run (10d expert round 2, N-1).
    const described: Record<string, string> = {
      'cs-db-postgresql-dapper-dbup-tc-single': 'or full (dotnet test --filter Category!=Docker)',
      'cs-db-xunit-sqlite-postgresql-all-access-dbup-tc-single': 'or full (dotnet test --filter Category!=Docker)',
      'cs-db-mstest-three-dbs-ef-fluentmigrator-tc-single': 'or full (dotnet test --filter TestCategory!=Docker)',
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
    expect(text(gen(combo('cs-db-postgresql-dapper-dbup-tc-single')), 'README.md')).toContain(
      '| `dotnet test` | runs every test except the category `Docker`: run them with `dotnet test --filter Category=Docker` (see "Docker and cloud tests") |',
    );
  });

  it('takes the filter of the full CI run from the gate: none of its own when the cloud tests are gated too (R-C277)', () => {
    const tree = gen(combo('cs-db-infra-docker-cloud-xunit-single'));
    // An explicit --filter replaces the one of Directory.Build.props, so it would run the Cloud tests.
    expect(text(tree, 'Directory.Build.props')).toContain(
      '<VSTestTestCaseFilter>Category!=Docker&amp;Category!=Cloud</VSTestTestCaseFilter>',
    );
    const workflow = text(tree, '.github/workflows/tests.yml');
    expect(workflow).toContain('if [ "$SUITE" = full ]; then set --; else');
    expect(workflow).not.toContain('Category!=Docker');
    // The database containers and the infrastructure tests share one DockerRuntime, so one job runs both.
    const runtimes = [...tree.keys()].filter((path) => path.endsWith('/DockerRuntime.cs'));
    expect(runtimes).toEqual(['tests/CsDbInfraDockerCloudXunitSingle.Tests/Infra/DockerRuntime.cs']);
    expect(workflow).toContain('--filter Category=Docker');
  });

  it('keeps TESTCONTAINERS_BIND_ADDRESS and the shared start out of a project without database containers (R-C275)', () => {
    for (const [name, selection] of combos) {
      if (!name.startsWith('cs-') || selection.choices['db']?.includes('testcontainers')) continue;
      for (const [path, content] of textFiles(gen(selection))) {
        expect(content.includes('TESTCONTAINERS_BIND_ADDRESS'), `${name}: ${path}`).toBe(false);
      }
    }
  });

  it('marks the schema of a database ready only after its set-up succeeded, with a regression test (10d-int expert B-3)', () => {
    for (const name of ['cs-db-sqlite-ado-single', 'cs-db-xunit-sqlite-postgresql-all-access-dbup-tc-single', 'cs-db-mstest-three-dbs-ef-fluentmigrator-tc-single']) {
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
    // The option jwt pins the package without the SQL Server driver: the comment about the driver stays out.
    const jwt = text(gen(combo('cs-utilities-offline-single')), 'Directory.Packages.props');
    expect(jwt).toContain('Include="Microsoft.Bcl.Cryptography"');
    expect(jwt).not.toContain('Microsoft.Data.SqlClient');
    expect(props).not.toContain('The option jwt');
    const mssql = combo('cs-db-mariadb-mssql-dapper-dbup-tc-single');
    const both = text(gen({ ...mssql, choices: { ...mssql.choices, utilities: ['jwt'] } }), 'Directory.Packages.props');
    expect(both).toMatch(/option mssql[^]*The option jwt needs the pin too[^\n]*-->\n {4}<PackageVersion Include="Microsoft\.Bcl\.Cryptography"/);
  });

  it('promises the database tests of the container run only where the TEST_* variables configure them', () => {
    const base = combo('cs-db-infra-docker-cloud-xunit-single');
    const readme = (db: string[], infrastructure: string[], includeExamples = true): string =>
      text(gen({ ...base, project: { ...base.project, includeExamples }, choices: { ...base.choices, web: ['playwright'], db, infrastructure } }), 'README.md');
    const promise = 'The smoke run leaves out the tests that need a database server';
    expect(readme(['postgresql', 'dapper'], ['docker'])).toContain(promise);
    expect(readme(['mongodb'], ['docker'])).toContain(promise);
    // Testcontainers: the tests are of the category Docker and start their own server.
    expect(readme(['postgresql', 'dapper', 'testcontainers'], ['docker'])).not.toContain(promise);
    // Without the examples no test reads the variables.
    expect(readme(['postgresql', 'dapper'], ['docker'], false)).not.toContain(promise);
    // SQLite needs no server.
    expect(readme(['sqlite', 'dapper'], ['docker'])).not.toContain(promise);
  });

  it('passes the database settings through compose.yaml and pulls the images of DbContainers.cs in the docker job', () => {
    const base = combo('cs-db-infra-docker-cloud-xunit-single');
    const withDocker = (db: string[], structure: 'single' | 'multi' = 'single'): FileTree =>
      gen({ ...base, structure, choices: { ...base.choices, web: ['playwright'], db, infrastructure: ['docker'] } });
    const databaseKeys = (content: string): string[] =>
      [...content.matchAll(/^(?:# | +- )(TEST_(?:DB|MONGO|REDIS)[A-Z]+)=?$/gm)].map((m) => m[1]!);
    for (const db of [['ado-net', 'postgresql'], ['mongodb'], ['redis'], ['dapper', 'sqlite', 'mongodb', 'redis'], []]) {
      const tree = withDocker(db);
      const keys = databaseKeys(text(tree, 'compose.yaml'));
      expect(keys, db.join()).toEqual(databaseKeys(text(tree, '.env.example')));
      expect(keys.length > 0, db.join()).toBe(db.length > 0);
      expect(text(tree, '.github/workflows/tests.yml'), db.join()).not.toContain('Pull the database images');
    }
    for (const structure of ['single', 'multi'] as const) {
      const tree = withDocker(['ado-net', 'postgresql', 'testcontainers'], structure);
      const file = /\{64\}' (\S+) \| sort -u\)/.exec(text(tree, '.github/workflows/tests.yml'))?.[1];
      expect(file, structure).toMatch(/\/Db\/DbContainers\.cs$/);
      // Longer than the start limit of a container (10 minutes), so the TimeoutException comes first.
      expect(text(tree, '.github/workflows/tests.yml'), structure).toContain('--blame-hang-timeout 15m --blame-hang-dump-type none --filter Category=Docker');
      expect(text(tree, file!).match(/[^"]+@sha256:[0-9a-f]{64}/g), structure).toHaveLength(1);
    }
  });

  it('does not repeat a name of CS_RESERVED_NAMES among the database names', () => {
    expect([...CS_DB_RESERVED_NAMES].filter((name) => CS_RESERVED_NAMES.has(name))).toEqual([]);
  });

  it('reserves the database names for the root namespace only with a db option (QA 10d L-6)', () => {
    const base = combo('cs-db-sqlite-ado-single');
    const named = (artifactId: string, db: string[]): string =>
      csLayoutOf(resolveCs({ ...base, project: { ...base.project, artifactId }, choices: { ...base.choices, db } })).name;
    for (const id of ['database', 'migration', 'create']) {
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

  it('writes .env.example with DotNetEnv, listing the keys of the chosen options commented out and empty (10d expert round 3, R-C276)', () => {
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
      'ENV=', 'TEST_BASEURL=', 'TEST_DBPROVIDER=', 'TEST_DBCONNECTIONSTRING=', 'TEST_MONGOCONNECTIONSTRING=', 'TEST_REDISCONNECTIONSTRING=',
    ]);
    expect(db).toContain('# The database under test: postgresql, sqlite (default postgresql)');
    expect(db).toContain('#   postgresql: Host=localhost;Port=5432;Database=tests;Username=tests;Password=<password>\n#   sqlite: Data Source=tests.db\n');
    expect(db).not.toMatch(/mssql|oracle|mysql|TESTCONTAINERS|REQUIRE_DOCKER/);
    const redisOnly = example(['redis'], ['dotnetenv']);
    expect(keys(redisOnly)).toEqual(['ENV=', 'TEST_BASEURL=', 'TEST_REDISCONNECTIONSTRING=']);
    // With containers also the variables of the Docker tests.
    const containers = example(['ado-net', 'postgresql', 'testcontainers'], ['dotnetenv']);
    for (const key of ['TESTCONTAINERS_BIND_ADDRESS', 'TESTCONTAINERS_START_TIMEOUT_MINUTES', 'REQUIRE_DOCKER']) {
      expect(containers).toMatch(new RegExp(`^# ${key}=$`, 'm'));
    }
    // Without DotNetEnv there is no .env.example.
    expect(gen({ ...combo('cs-defaults-single'), choices: { ...combo('cs-defaults-single').choices, config: ['ms-configuration'] } }).has('.env.example')).toBe(false);
    const web = gen({ ...combo('cs-defaults-single'), choices: { ...combo('cs-defaults-single').choices, db: ['ado-net', 'postgresql'], config: ['dotnetenv'] } });
    expect(keys(text(web, '.env.example'))).toEqual([
      'ENV=', 'TEST_BASEURL=', 'TEST_LOCALE=', 'TEST_VIEWPORTWIDTH=', 'TEST_DBPROVIDER=', 'TEST_DBCONNECTIONSTRING=',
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
    // Azure Pipelines (R-6): the hosted image has Edge, so msedge is installed only where it is missing.
    const azure = text(config(['edge', 'firefox'], ['azure-pipelines']), 'azure-pipelines.yml');
    expect(azure).toMatch(/bash: pwsh \S+\/playwright\.ps1 install --with-deps firefox\n/);
    expect(azure).toMatch(/bash: command -v microsoft-edge-stable >\/dev\/null \|\| pwsh \S+\/playwright\.ps1 install --with-deps msedge\n/);
    const azureEdge = text(config(['edge'], ['azure-pipelines']), 'azure-pipelines.yml');
    expect(azureEdge).not.toMatch(/install --with-deps (?!msedge)/);
    expect(azureEdge).toContain('displayName: Install Microsoft Edge\n');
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

describe('Atata, Reqnroll and Appium (plan 10g)', () => {
  const codes = (selection: Selection): string[] => validateSelection(catalog, selection).map((issue) => issue.code);

  it('turns the scenarios into tests of each runner through its Reqnroll package, in one test project with multi', () => {
    const expected: [string, string, string][] = [
      ['cs-reqnroll-nunit-playwright-single', 'tests/CsReqnrollNunitPlaywrightSingle.Tests/CsReqnrollNunitPlaywrightSingle.Tests.csproj', 'Reqnroll.NUnit'],
      ['cs-reqnroll-xunit-selenium-multi', 'tests/CsReqnrollXunitSeleniumMulti.Tests/CsReqnrollXunitSeleniumMulti.Tests.csproj', 'Reqnroll.xunit.v3'],
      ['cs-reqnroll-di-mstest-atata-single', 'tests/CsReqnrollDiMstestAtataSingle.Tests/CsReqnrollDiMstestAtataSingle.Tests.csproj', 'Reqnroll.MSTest'],
    ];
    for (const [name, csproj, adapter] of expected) {
      const tree = gen(combo(name));
      expect(packageReferences(text(tree, csproj)), name).toContain(adapter);
      const dir = csproj.slice(0, csproj.lastIndexOf('/'));
      for (const file of ['reqnroll.json', 'Features/Login.feature', 'StepDefinitions/LoginStepDefinitions.cs', 'Hooks/BrowserHooks.cs']) {
        expect(tree.has(`${dir}/${file}`), `${name}: ${file}`).toBe(true);
      }
      expect(text(tree, `${dir}/Features/Login.feature`)).toMatch(/^@Web\nFeature: Login\n[\s\S]*@Smoke\n {2}Scenario:/);
    }
    const multi = csLayoutOf(resolveCs(combo('cs-reqnroll-xunit-selenium-multi')));
    expect(multi.projects.map((p) => `${p.role} ${p.dir}`)).toEqual([
      'framework src/CsReqnrollXunitSeleniumMulti.Framework',
      'tests tests/CsReqnrollXunitSeleniumMulti.Tests',
    ]);
  });

  it('keeps the test classes that need no scenario next to the features, and none that derives from a base test (R-C209)', () => {
    const reqnroll = [...combos.entries()].filter(([, selection]) => selection.choices['approach']?.includes('reqnroll'));
    expect(reqnroll.length).toBeGreaterThanOrEqual(7);
    for (const [name, selection] of reqnroll) {
      const tree = gen(selection);
      for (const [path, content] of textFiles(tree).filter(([p]) => p.endsWith('.cs'))) {
        expect(content, `${name}: ${path}`).not.toMatch(/\b(Api)?BaseTest\b/);
      }
      expect([...tree.keys()].filter((p) => /\/Tests\/(Web|E2e|Mobile)\/|\/Tests\/ConfigTests\.cs$|\/Api\/(Playwright)?UsersApiTests\.cs$/.test(p)), name).toEqual([]);
      expect([...tree.keys()].some((p) => p.endsWith('/Tests/DataTests.cs')), name).toBe(true);
    }
    const remote = [...gen(combo('cs-reqnroll-remote-nunit-single')).keys()];
    for (const file of ['Db/SqlDatabaseTests', 'Db/DbTestRun', 'Infra/PlaywrightServerTests', 'Infra/CloudBrowserTests', 'Protocols/WebSocketTests', 'Utilities/JwtTokensTests']) {
      expect(remote, file).toContain(`tests/CsReqnrollRemoteNunitSingle.Tests/Tests/${file}.cs`);
    }
  });

  it('opens the browser of the scenarios in the cloud or on the Playwright server when the project has one (R-C209)', () => {
    const base = combo('cs-reqnroll-remote-nunit-single');
    const host = (infrastructure: string[]): string =>
      text(gen({ ...base, choices: { ...base.choices, infrastructure } }), 'tests/CsReqnrollRemoteNunitSingle.Tests/Hooks/PlaywrightHost.cs');
    const cloud = 'if (await CloudBrowser.ConnectOptionsAsync(type.Name) is { } cloud)';
    const server = 'if (PlaywrightServer.FromEnvironment() is { } server)';
    const both = host(['playwright-server', 'browserstack-web']);
    expect(both).toContain(cloud);
    expect(both).toContain('return await CloudBrowser.ConnectAsync(type, cloud.Endpoint, cloud.Options);');
    expect(both).toContain('return await type.ConnectAsync(server.Endpoint, server.Options);');
    // The cloud first, then the server, then this machine: the order of BaseTest in the classic projects.
    expect(both.indexOf(cloud)).toBeLessThan(both.indexOf(server));
    expect(both.indexOf(server)).toBeLessThan(both.indexOf('type.LaunchAsync('));
    expect(host(['browserstack-web'])).not.toContain('PlaywrightServer');
    expect(host(['playwright-server'])).not.toContain('CloudBrowser');
    expect(host([])).not.toMatch(/CloudBrowser|PlaywrightServer|Infra/);
    // The Selenium scenarios start their browser with DriverFactory, which knows the cloud and the Grid.
    const selenium = combo('cs-reqnroll-xunit-selenium-multi');
    const tree = gen({ ...selenium, choices: { ...selenium.choices, infrastructure: ['selenium-grid', 'sauce-labs-web'] } });
    expect(text(tree, 'tests/CsReqnrollXunitSeleniumMulti.Tests/Hooks/BrowserSession.cs')).toContain('driver = DriverFactory.Create();');
    const factory = text(tree, 'src/CsReqnrollXunitSeleniumMulti.Framework/Support/DriverFactory.cs');
    expect(factory).toContain('CloudBrowser.Create(options)');
    expect(factory).toContain('SeleniumGrid.FromEnvironment()');
  });

  it('leaves the one [AssemblyCleanup] of MSTest to Reqnroll and removes the database containers in a hook (R-C209)', () => {
    const mstest = combo('cs-reqnroll-db-mstest-multi');
    const withoutRun = { ...mstest, choices: { ...mstest.choices, web: [], api: [], reports: [], config: [] } };
    for (const [selection, removal] of [
      [mstest, /\[AfterTestRun\]\n {4}public static async Task StopAsync\(\)[\s\S]*TestRun\.Stop\(\);[\s\S]*finally[\s\S]*await global::CsReqnrollDbMstestMulti\.Db\.DbContainers\.DisposeAllAsync\(\);/],
      [withoutRun, /\[AfterTestRun\]\n {4}public static Task RemoveContainersAsync\(\) => global::CsReqnrollDbMstestMulti\.Db\.DbContainers\.DisposeAllAsync\(\);/],
    ] as [Selection, RegExp][]) {
      const tree = gen(selection);
      expect(textFiles(tree).filter(([p, content]) => p.endsWith('.cs') && /^\s*\[Assembly(Cleanup|Initialize)\]/m.test(content)).map(([p]) => p)).toEqual([]);
      const hooks = text(tree, 'tests/CsReqnrollDbMstestMulti.Tests/Hooks/TestRunHooks.cs');
      expect(hooks).toMatch(removal);
      expect(hooks.match(/\[AfterTestRun\]/g)).toHaveLength(1);
    }
  });

  it('attaches files through ResultFiles where the ReportPortal logger of MSTest needs it (R-C310)', () => {
    const files = textFiles(gen(combo('cs-reqnroll-db-mstest-multi')));
    const of = (suffix: string): string => files.find(([p]) => p.endsWith(suffix))?.[1] ?? '';
    expect(of('/Hooks/BrowserHooks.cs')).toContain('ResultFiles.Add(output, file);');
    expect(of('/Support/ResultFiles.cs')).toContain('Add(IReqnrollOutputHelper output, string file)');
    const atata = combo('cs-atata-chrome-mstest-single');
    const base = text(gen({ ...atata, choices: { ...atata.choices, reports: ['reportportal'] } }), 'tests/CsAtataChromeMstestSingle.Tests/Support/BaseTest.cs');
    expect(base).toContain('ResultFiles.Add(TestContext, file);');
    expect(base).not.toContain('TestContext.AddResultFile(file)');
  });

  it('has the users scenarios only with a client their steps call, and no Playwright WebSocket example', () => {
    const base = combo('cs-reqnroll-nunit-playwright-single');
    const paths = (api: string[]): string[] =>
      [...gen({ ...base, choices: { ...base.choices, api } }).keys()].filter((p) => /Users(StepDefinitions|\.feature)|UsersApiTests/.test(p)).map((p) => p.slice(p.lastIndexOf('/') + 1));
    expect(paths(['restsharp'])).toEqual(['Users.feature', 'UsersStepDefinitions.cs']);
    expect(paths(['playwright-api'])).toEqual(['Users.feature', 'UsersStepDefinitions.cs']);
    expect(paths(['httpclient', 'refit']).sort()).toEqual(['HttpClientUsersApiTests.cs', 'RefitUsersApiTests.cs']);
    expect(codes({ ...base, choices: { ...base.choices, protocols: ['playwright-websocket'] } })).toEqual(['SELECTED_DISABLED']);
  });

  it('writes no two blank lines in a row and no blank line before a closing brace into the 10g C# files (StyleCop SA1507, SA1508)', () => {
    const base = combo('cs-appium-android-nunit-single');
    const mobiles = [['appium-android'], ['appium-ios'], ['appium-android', 'browserstack'], ['appium-ios', 'sauce-labs'], ['appium-android', 'appium-ios', 'browserstack']];
    const selections: [string, Selection][] = mobiles.flatMap((mobile) =>
      ['nunit', 'xunit-v3', 'mstest'].map((runner): [string, Selection] => [`${runner} ${mobile.join('+')}`, { ...base, choices: { ...base.choices, runner: [runner], mobile } }]),
    );
    const plan10g = [...combos.entries()].filter(([name]) => /^cs-(atata|reqnroll|appium)-/.test(name));
    expect(plan10g.length).toBeGreaterThanOrEqual(13);
    for (const [name, selection] of [...selections, ...plan10g]) {
      for (const [path, content] of textFiles(gen(selection)).filter(([p]) => p.endsWith('.cs'))) {
        expect(/\n[ \t]*\n[ \t]*\n|\n\n[ \t]*\}/.test(content), `${name}: ${path}`).toBe(false);
      }
    }
  });

  it('names the Assertions of Playwright in full in the remote browser tests: Tests.Assertions is a namespace with snapshots', () => {
    const base = combo('cs-reqnroll-remote-nunit-single');
    const tree = gen({ ...base, choices: { ...base.choices, assertions: ['snapshot'] } });
    expect([...tree.keys()].some((p) => p.includes('/Tests/Assertions/'))).toBe(true);
    for (const file of ['CloudBrowserTests', 'PlaywrightServerTests']) {
      const content = text(tree, `tests/CsReqnrollRemoteNunitSingle.Tests/Tests/Infra/${file}.cs`);
      expect(content, file).toContain('await Microsoft.Playwright.Assertions.Expect(');
      expect(content, file).not.toMatch(/(?<!Playwright\.)\bAssertions\.Expect\(/);
    }
  });

  it('passes the cancellation token of xUnit v3 to the users client in the end-to-end test of Atata', () => {
    const flow = (name: string): string => textFiles(gen(combo(name))).find(([p]) => p.endsWith('/Tests/E2e/NewUserTests.cs'))![1];
    expect(flow('cs-atata-xunit-multi')).toContain('CreateUserAsync(user, cancellationToken: TestContext.Current.CancellationToken)');
    expect(flow('cs-atata-nunit-single')).not.toContain('CreateUserAsync(user)');
  });

  it('starts the browser the container image installs, whatever the first browser of the scenarios is', () => {
    const base = combo('cs-reqnroll-remote-nunit-single');
    const files = (browsers: string[], infrastructure: string[]): [string, string] => {
      const tree = gen({ ...base, choices: { ...base.choices, browsers, infrastructure } });
      return [text(tree, 'Dockerfile'), text(tree, 'compose.yaml')];
    };
    const [image, compose] = files(['edge'], ['docker', 'playwright-server']);
    expect(image).toContain('\nENV BROWSER=chromium\n');
    expect(image).toMatch(/playwright\.ps1 install --with-deps chromium/);
    expect(compose).toContain('- BROWSER=${BROWSER:-chromium}\n');
    expect(files(['firefox'], ['docker'])[0]).toContain('\nENV BROWSER=firefox\n');
    expect(files(['edge'], ['docker'])[1]).not.toContain('- BROWSER=');
    const classic = combo('cs-defaults-single');
    expect(text(gen({ ...classic, choices: { ...classic.choices, infrastructure: ['docker'] } }), 'Dockerfile')).not.toContain('ENV BROWSER');
  });

  it('describes mobile tests, cloud checks and hooks only where the project has them', () => {
    const mobile = combo('cs-appium-android-nunit-single');
    const readme = (selection: Selection): string => text(gen(selection), 'README.md');
    expect(readme(mobile)).toContain('RUN_MOBILE=1');
    const empty = { ...mobile, project: { ...mobile.project, includeExamples: false } };
    for (const [path, content] of textFiles(gen(empty)).filter(([p]) => !p.endsWith('.cs'))) expect(content, path).not.toMatch(/\| `RUN_MOBILE` \||setup tests \(category|Category=Mobile/);
    const remote = combo('cs-reqnroll-remote-nunit-single');
    expect(readme(remote)).toContain('Category=Cloud` opens a page');
    expect(readme({ ...remote, project: { ...remote.project, includeExamples: false } })).not.toMatch(/=Cloud` opens a page in|opens the demo app in it/);
    expect(readme(remote)).toContain('TestRunHooks (start and end of the run)');
    expect(readme({ ...mobile, choices: { ...mobile.choices, approach: ['reqnroll'] } })).not.toContain('TestRunHooks');
  });

  it('keeps the dependency injection package in the framework library that uses it', () => {
    const tree = gen(combo('cs-reqnroll-db-mstest-multi'));
    const library = packageReferences(text(tree, 'src/CsReqnrollDbMstestMulti.Framework/CsReqnrollDbMstestMulti.Framework.csproj'));
    expect(library).toContain('Microsoft.Extensions.DependencyInjection');
    expect(library.filter((id) => id.startsWith('Reqnroll'))).toEqual([]);
    expect(packageReferences(text(tree, 'tests/CsReqnrollDbMstestMulti.Tests/CsReqnrollDbMstestMulti.Tests.csproj'))).toContain('Reqnroll.Microsoft.Extensions.DependencyInjection');
  });

  it('lists the account of a cloud once for its browsers and its devices, and reads .env for the devices too (R-C209)', () => {
    const base = combo('cs-reqnroll-remote-nunit-single');
    const count = (content: string, variable: string): number => content.split('\n').filter((line) => /^(# |\s+- )/.test(line) && line.replace(/^(# |\s+- )/, '').replace(/=$/, '') === variable).length;
    const mobiles: Record<string, string[]> = { both: ['appium-android', 'browserstack'], web: [] };
    for (const [kind, mobile] of Object.entries(mobiles)) {
      const tree = gen({ ...base, choices: { ...base.choices, mobile } });
      for (const file of ['.env.example', 'compose.yaml']) {
        for (const variable of ['BROWSERSTACK_USERNAME', 'BROWSERSTACK_ACCESS_KEY']) expect(count(text(tree, file), variable), `${kind} ${file} ${variable}`).toBe(1);
        expect(count(text(tree, file), 'APPIUM_URL'), `${kind} ${file}`).toBe(kind === 'web' ? 0 : 1);
      }
    }
    const devices = gen({ ...base, choices: { ...base.choices, infrastructure: ['docker'] } });
    for (const file of ['.env.example', 'compose.yaml']) expect(count(text(devices, file), 'BROWSERSTACK_ACCESS_KEY'), file).toBe(1);
    expect(text(devices, 'tests/CsReqnrollRemoteNunitSingle.Tests/Mobile/MobileConfig.cs')).toContain('_ = TestSettings.Current;');
    expect(text(gen(combo('cs-appium-android-nunit-single')), 'tests/CsAppiumAndroidNunitSingle.Tests/Mobile/MobileConfig.cs')).not.toContain('TestSettings');
  });

  it('fills the scenario scope of Microsoft.Extensions.DependencyInjection with reqnroll-di, and requires Reqnroll for it', () => {
    const tree = gen(combo('cs-reqnroll-di-mstest-atata-single'));
    const dir = 'tests/CsReqnrollDiMstestAtataSingle.Tests';
    expect(packageReferences(text(tree, `${dir}/CsReqnrollDiMstestAtataSingle.Tests.csproj`))).toEqual(
      expect.arrayContaining(['Reqnroll.Microsoft.Extensions.DependencyInjection', 'Microsoft.Extensions.DependencyInjection']),
    );
    expect(text(tree, `${dir}/Hooks/Dependencies.cs`)).toContain('[ScenarioDependencies]');
    for (const [path, content] of textFiles(tree).filter(([p]) => p.includes('/StepDefinitions/'))) {
      expect(content, path).toMatch(/\[Binding\]\npublic sealed class/);
    }
    const classic = combo('cs-reqnroll-nunit-playwright-single');
    expect(codes({ ...classic, choices: { ...classic.choices, approach: ['classic'], config: ['reqnroll-di'] } })).not.toEqual([]);
  });

  it('rejects retries and Allure with Reqnroll, Atata next to another web engine and two device clouds', () => {
    const reqnroll = combo('cs-reqnroll-nunit-playwright-single');
    expect(codes(reqnroll)).toEqual([]);
    expect(codes({ ...reqnroll, choices: { ...reqnroll.choices, quality: ['retries'] } })).not.toEqual([]);
    expect(codes({ ...reqnroll, choices: { ...reqnroll.choices, reports: ['allure'] } })).not.toEqual([]);
    const atata = combo('cs-atata-nunit-single');
    expect(codes(atata)).toEqual([]);
    expect(codes({ ...atata, choices: { ...atata.choices, web: ['atata', 'playwright'] } })).not.toEqual([]);
    const mobile = combo('cs-appium-ios-sauce-single');
    expect(codes(mobile)).toEqual([]);
    expect(codes({ ...mobile, choices: { ...mobile.choices, mobile: ['appium-ios', 'sauce-labs', 'browserstack'] } })).not.toEqual([]);
    expect(codes({ ...mobile, choices: { ...mobile.choices, mobile: ['sauce-labs'] } })).not.toEqual([]);
  });

  const ci = '.github/workflows/tests.yml';
  const allureBdd = ['cs-bdd-allure-nunit-single', 'cs-bdd-allure-xunit-multi', 'cs-bdd-allure-mstest-single', 'cs-bdd-allure-selenium-single'];

  it('reports the Reqnroll scenarios of every runner to Allure and publishes only masked results (R-C370, R-C373)', () => {
    for (const name of allureBdd) {
      const layout = csLayoutOf(resolveCs(combo(name)));
      const tree = gen(combo(name));
      expect(packageReferences(text(tree, layout.testsCsproj)), name).toContain('Allure.Reqnroll');
      expect(textFiles(tree).some(([, content]) => content.includes('AllureNUnit')), name).toBe(false);
      expect(JSON.parse(text(tree, `${layout.testsDir}/allureConfig.json`)), name).toEqual({ allure: { directory: 'allure-raw' } });
      const hook = text(tree, `${layout.testsDir}/Hooks/AllureResults.cs`);
      expect(hook, name).toMatch(/\[AfterTestRun\(Order = int\.MinValue\)\]\n    public static void PublishResults\(\)/);
      expect(hook, name).toContain('PublishedFolder = "allure-results"');
      expect(tree.has(`${layout.testsDir}/Tests/AllureResultsTests.cs`), name).toBe(true);
      // The raw folder is in no CI file: neither the artifacts nor allurectl may read it.
      for (const [path, content] of textFiles(tree).filter(([p]) => /^(\.github|\.teamcity|\.gitlab-ci|azure-|Jenkinsfile)/.test(p))) {
        expect(content, `${name}: ${path}`).not.toContain('allure-raw');
      }
      const ciFile = name.includes('xunit') ? '.teamcity/settings.kts' : ci;
      expect(text(tree, ciFile), name).toContain('allure-results');
    }
    const workflow = text(gen(combo('cs-bdd-allure-nunit-single')), ci);
    expect(workflow).toContain('allurectl watch --results tests/CsBddAllureNunitSingle.Tests/bin/Debug/net10.0/allure-results -- "$@"');
  });

  it('keeps the masking hook, not its test, without the examples', () => {
    const base = combo('cs-bdd-allure-nunit-single');
    const tree = gen({ ...base, project: { ...base.project, includeExamples: false } });
    const { testsDir } = csLayoutOf(resolveCs(base));
    expect(tree.has(`${testsDir}/Hooks/AllureResults.cs`)).toBe(true);
    expect(tree.has(`${testsDir}/Tests/AllureResultsTests.cs`)).toBe(false);
  });

  it('keeps a Playwright trace out of Allure TestOps unless SEND_PLAYWRIGHT_TRACES allows it (R-C376)', () => {
    const base = combo('cs-bdd-allure-nunit-single');
    const { testsDir } = csLayoutOf(resolveCs(base));
    for (const web of ['playwright', 'selenium']) {
      const tree = gen({ ...base, choices: { ...base.choices, web: [web] } });
      expect(text(tree, `${testsDir}/Hooks/BrowserHooks.cs`), web).toContain('AllureResults.Attach(file);');
      const playwright = web === 'playwright';
      expect(text(tree, `${testsDir}/Hooks/AllureResults.cs`).includes('SEND_PLAYWRIGHT_TRACES'), web).toBe(playwright);
      expect(text(tree, 'README.md').includes('SEND_PLAYWRIGHT_TRACES=true'), web).toBe(playwright);
    }
    const noWeb = gen({ ...base, choices: { ...base.choices, web: [] } });
    expect(text(noWeb, `${testsDir}/Hooks/AllureResults.cs`)).not.toContain('Attach');
    expect(textFiles(gen(combo('cs-reqnroll-nunit-playwright-single'))).some(([, content]) => content.includes('AllureResults'))).toBe(false);
  });

  it('keeps a Playwright trace away from ReportPortal, Qase and Allure TestOps unless SEND_PLAYWRIGHT_TRACES allows it (R-C450)', () => {
    const base = combo('cs-reportportal-single');
    const { testsDir } = csLayoutOf(resolveCs(base));
    const files = (choices: Record<string, string[]>) => {
      const tree = gen({ ...base, choices: { ...base.choices, reports: [], tms: [], ...choices } });
      const at = (path: string): string => (tree.has(`${testsDir}/${path}`) ? text(tree, `${testsDir}/${path}`) : '');
      return { rule: at('Support/PlaywrightTraces.cs'), base: at('Support/BaseTest.cs'), hooks: at('Hooks/BrowserHooks.cs'), readme: text(tree, 'README.md') };
    };
    for (const runner of ['nunit', 'mstest', 'xunit-v3']) {
      const rp = files({ runner: [runner], reports: ['reportportal'] });
      expect(rp.rule, runner).toContain('SEND_PLAYWRIGHT_TRACES');
      expect(rp.rule, runner).toContain('ReportPortalSends');
      expect(rp.base, runner).toContain(runner === 'nunit' ? 'if (PlaywrightTraces.InTestResult)' : 'if (File.Exists(trace) && PlaywrightTraces.InTestResult)');
      expect(rp.readme, runner).toContain('SEND_PLAYWRIGHT_TRACES=true');
    }
    const qase = files({ runner: ['nunit'], tms: ['qase'] });
    expect(qase.rule).toContain('InTestResult => SendingAllowed;');
    expect(qase.base).toContain('if (PlaywrightTraces.InTestResult)');
    expect(qase.readme).toContain('SEND_PLAYWRIGHT_TRACES=true');

    const testops = files({ runner: ['nunit'], reports: ['allure'], tms: ['allure-testops'] });
    expect(testops.rule).toContain('ALLURE_TOKEN');
    expect(testops.base).toMatch(/if \(PlaywrightTraces\.InAllureResults\)\n\s+\{\n\s+AllureApi\.AddAttachment\("Playwright trace"/);
    expect(testops.readme).toContain('SEND_PLAYWRIGHT_TRACES=true');

    const bdd = files({ runner: ['nunit'], approach: ['reqnroll'], reports: ['reportportal'] });
    expect(bdd.hooks).toContain('if (Path.GetExtension(file) == ".zip" && !PlaywrightTraces.InTestResult)');

    // No service receives the results: the rule is not generated and the trace is attached as before.
    const local = files({ runner: ['nunit'], reports: ['allure'] });
    expect(local.rule).toBe('');
    expect(local.base).not.toContain('PlaywrightTraces');
    expect(files({ runner: ['nunit'], web: ['selenium'], reports: ['reportportal'] }).rule).toBe('');
  });

  it('puts the trace rule next to its users in multi, where the ReportPortal package is (R-C450)', () => {
    for (const name of ['cs-reportportal-xunit-multi', 'cs-reqnroll-db-mstest-multi']) {
      const base = combo(name);
      const layout = csLayoutOf(resolveCs(base));
      const tree = gen(base);
      const users = ['Support/BaseTest.cs', 'Hooks/BrowserHooks.cs'];
      const path = [...tree.keys()].filter((p) => p.endsWith('/Support/PlaywrightTraces.cs'));
      expect(path, name).toHaveLength(1);
      const dir = path[0]!.replace('/Support/PlaywrightTraces.cs', '');
      expect(dir, name).not.toBe(layout.frameworkDir);
      expect(users.some((u) => tree.has(`${dir}/${u}`)), name).toBe(true);
      const csproj = [...tree.keys()].find((p) => p.startsWith(`${dir}/`) && p.endsWith('.csproj'))!;
      expect(packageReferences(text(tree, csproj)).some((p) => p.startsWith('ReportPortal.')), name).toBe(true);
    }
  });

  it('does not promise the trace to the test result when a service may get it (R-C450)', () => {
    const sent = text(gen(combo('cs-reportportal-single')), 'README.md').replace(/\s+/g, ' ');
    expect(sent).toContain('The screenshot is attached to its result');
    expect(sent).not.toContain('attaches them to its result');
    const base = combo('cs-reportportal-single');
    const local = text(gen({ ...base, choices: { ...base.choices, reports: [] } }), 'README.md').replace(/\s+/g, ' ');
    expect(local).toContain('attaches them to its result');
  });

  it('keeps the trace when the screenshot of a hanging page times out (R-C451)', () => {
    const base = combo('cs-reportportal-single');
    const { testsDir } = csLayoutOf(resolveCs(base));
    for (const runner of ['nunit', 'mstest', 'xunit-v3']) {
      const tree = gen({ ...base, choices: { ...base.choices, runner: [runner], reports: [] } });
      expect(text(tree, `${testsDir}/Support/BaseTest.cs`), runner).toContain('catch (Exception e) when (e is PlaywrightException or TimeoutException)');
    }
  });

  it('offers Allure.Reqnroll with Reqnroll only and never next to Allure.NUnit (R-C371)', () => {
    const base = combo('cs-bdd-allure-nunit-single');
    expect(codes(base)).toEqual([]);
    expect(codes({ ...base, choices: { ...base.choices, approach: ['classic'], config: ['ms-configuration'] } })).not.toEqual([]);
    expect(codes({ ...base, choices: { ...base.choices, reports: ['allure', 'allure-reqnroll'] } })).not.toEqual([]);
  });

  it('builds Atata page objects on the WebDriver of the shared DriverFactory, without a Playwright package', () => {
    const tree = gen(combo('cs-atata-xunit-multi'));
    const framework = 'src/CsAtataXunitMulti.Framework';
    expect(packageReferences(text(tree, `${framework}/CsAtataXunitMulti.Framework.csproj`))).toEqual(
      expect.arrayContaining(['Atata', 'Selenium.WebDriver']),
    );
    expect(text(tree, 'Directory.Packages.props')).not.toContain('Microsoft.Playwright');
    expect(text(tree, `${framework}/Pages/LoginPage.cs`)).toMatch(/: Page<_>/);
    expect(tree.has(`${framework}/Pages/BasePage.cs`)).toBe(false);
    expect(text(tree, 'tests/CsAtataXunitMulti.Web.Tests/Support/BaseTest.cs')).toContain('DriverFactory');
  });

  it('reads the mobile session from environment variables only and puts the device tests in their own project with multi', () => {
    const tree = gen(combo('cs-appium-android-browserstack-multi'));
    const framework = 'src/CsAppiumAndroidBrowserstackMulti.Framework';
    expect(packageReferences(text(tree, `${framework}/CsAppiumAndroidBrowserstackMulti.Framework.csproj`))).toContain('Appium.WebDriver');
    for (const file of ['Mobile/MobileConfig.cs', 'Mobile/MobileCapabilities.cs', 'Mobile/MobileDriverFactory.cs', 'Mobile/Screens/LoginScreen.cs']) {
      expect(tree.has(`${framework}/${file}`), file).toBe(true);
    }
    expect(tree.has('tests/CsAppiumAndroidBrowserstackMulti.Mobile.Tests/Tests/Mobile/MobileSetupSmokeTests.cs')).toBe(true);
    const config = text(tree, `${framework}/Mobile/MobileConfig.cs`);
    for (const variable of ['APPIUM_URL', 'MOBILE_PLATFORM', 'MOBILE_APP', 'BROWSERSTACK_USERNAME', 'BROWSERSTACK_ACCESS_KEY']) {
      expect(config, variable).toContain(`"${variable}"`);
    }
    expect(text(tree, 'README.md')).toContain('## Mobile tests');
    const sauce = gen(combo('cs-appium-ios-sauce-single'));
    expect(text(sauce, 'tests/CsAppiumIosSauceSingle.Tests/Mobile/MobileConfig.cs')).toContain('"SAUCE_ACCESS_KEY"');
    expect(textFiles(sauce).some(([, content]) => content.includes('BROWSERSTACK'))).toBe(false);
  });
});

describe('API clients and protocols with every runner and multi (plan 10c after 10b)', () => {
  const NUNIT_API = /\[(Test|TestFixture|SetUp|TearDown|OneTimeSetUp|OneTimeTearDown|Category|AllureNUnit)\b|Assert\.(That|Ignore|Catch)\b|Is\.EqualTo|TestContext\.CurrentContext/;
  const examples = (tree: FileTree): [string, string][] =>
    textFiles(tree).filter(([path]) => /\/Tests\/(Api|Protocols)\/\w+Tests\.cs$|\/ResilienceTests\.cs$/.test(path));

  it('keeps the protocol code, schemas and .proto files in the framework library and the protocol tests in Api.Tests', () => {
    const selection = combo('cs-protocols-all-mstest-multi');
    expect(selection.choices['api']).toEqual([]);
    const layout = csLayoutOf(resolveCs(selection));
    expect(layout.projects.map((p) => p.role)).toEqual(['framework', 'web', 'api']);
    const tree = gen(selection);
    const framework = 'src/CsProtocolsAllMstestMulti.Framework';
    const api = 'tests/CsProtocolsAllMstestMulti.Api.Tests';
    const library = text(tree, `${framework}/CsProtocolsAllMstestMulti.Framework.csproj`);
    expect(library).toContain('<Protobuf Include="Protos/users.proto" GrpcServices="Both" />');
    expect(library).toContain('<PackageReference Include="Grpc.Tools" PrivateAssets="all" />');
    const apiProject = text(tree, `${api}/CsProtocolsAllMstestMulti.Api.Tests.csproj`);
    expect(apiProject).not.toMatch(/<Protobuf |Grpc\.Tools/);
    expect(tree.has(`${framework}/Protocols/GrpcStubServer.cs`)).toBe(true);
    expect(tree.has(`${framework}/Schemas/user-created.avsc`)).toBe(true);
    expect(tree.has(`${api}/Tests/Protocols/GrpcUsersTests.cs`)).toBe(true);
    expect(tree.has('tests/CsProtocolsAllMstestMulti.Web.Tests/Tests/Web/WebSocketPageTests.cs')).toBe(true);
    expect([...tree.keys()].filter((p) => p.includes('/Tests/Protocols/') && !p.startsWith(api))).toEqual([]);

    const pageOnly = { ...selection, choices: { ...selection.choices, protocols: ['playwright-websocket'] } };
    expect(csLayoutOf(resolveCs(pageOnly)).projects.map((p) => p.role)).toEqual(['framework', 'web']);
  });

  it('writes the API and protocol examples of xUnit v3 and MSTest without NUnit, and gives every call the test token (R-C40)', () => {
    for (const name of ['cs-api-all-xunit-multi', 'cs-protocols-all-xunit-single', 'cs-api-all-mstest-single', 'cs-protocols-all-mstest-multi']) {
      const files = examples(gen(combo(name)));
      expect(files.length, name).toBeGreaterThan(5);
      for (const [path, code] of files) {
        expect(code, path).not.toMatch(NUNIT_API);
        expect(code, path).toMatch(name.includes('xunit') ? /\[(Fact|RetryFact\(\d+\))\]/ : /\[TestMethod\]/);
      }
    }
    const tokens: [string, string, string][] = [
      ['cs-protocols-all-xunit-single', 'tests/CsProtocolsAllXunitSingle.Tests', 'TestContext.Current.CancellationToken'],
      ['cs-protocols-all-single', 'tests/CsProtocolsAllSingle.Tests', 'TestContext.CurrentContext.CancellationToken'],
      ['cs-protocols-all-mstest-multi', 'tests/CsProtocolsAllMstestMulti.Api.Tests', 'TestContext.CancellationToken'],
    ];
    for (const [name, dir, token] of tokens) {
      const tree = gen(combo(name));
      for (const file of ['GraphQlTests', 'WebSocketTests', 'KafkaMessageTests', 'StubHttpServerTests']) {
        const code = text(tree, `${dir}/Tests/Protocols/${file}.cs`);
        expect(code, `${name}: ${file}`).toContain(token);
        expect(code, `${name}: ${file}`).not.toContain('CancellationToken.None');
      }
      const mstest = name.includes('mstest');
      expect(text(tree, `${dir}/Tests/Protocols/GraphQlTests.cs`).includes('public TestContext TestContext { get; set; }'), name).toBe(mstest);
    }
  });

  it('adds the Playwright package of the chosen runner for the page WebSocket tests', () => {
    const base = combo('cs-playwright-websocket-single');
    const adapters = (runner: string): string[] =>
      packageVersions(text(gen({ ...base, choices: { ...base.choices, runner: [runner] } }), 'Directory.Packages.props'))
        .map((p) => p.id)
        .filter((id) => id.startsWith('Microsoft.Playwright.'));
    expect(adapters('nunit')).toEqual(['Microsoft.Playwright.NUnit']);
    expect(adapters('xunit-v3')).toEqual(['Microsoft.Playwright.Xunit.v3']);
    expect(adapters('mstest')).toEqual(['Microsoft.Playwright.MSTest.v4']);
  });

  it('reports the errors of the cancellation callbacks on a pool thread, never before Kestrel was told to stop (R-C57, R-C58)', () => {
    const server = text(gen(combo('cs-protocols-all-single')), 'tests/CsProtocolsAllSingle.Tests/Protocols/StubHttpServer.cs');
    const teardown = server.slice(server.indexOf('private async Task TearDownAsync('), server.indexOf('private void ReportCallbackErrors('));
    const report = /_ = cancelling\.ContinueWith\(\s*task => ReportCallbackErrors\(task\.Exception!\),\s*CancellationToken\.None,\s*TaskContinuationOptions\.OnlyOnFaulted,\s*TaskScheduler\.Default\);/;
    expect(teardown).toMatch(report);
    expect(server).not.toContain('TaskContinuationOptions.ExecuteSynchronously');
    expect(teardown.split('ReportCallbackErrors(').length - 1).toBe(1);
    expect(teardown).not.toContain('onCancellationCallbackError(');
    const order = ['shutdown.CancelAsync()', 'cancelling.ContinueWith(', 'app.StopAsync(', 'cancelling.WaitAsync('].map((step) => teardown.indexOf(step));
    expect(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1]!)), String(order)).toBe(true);
  });
});
describe('review of the 10c and 10h integration (R-C59..R-C61)', () => {
  const byPath = (tree: FileTree, end: string): string => {
    const hits = textFiles(tree).filter(([path]) => path.endsWith(end));
    if (hits.length !== 1) throw new Error(`${hits.length} files end with ${end}`);
    return hits[0]![1];
  };

  it('pact: .runsettings turns the usage statistics of Pact off for the test process (R-C59)', () => {
    const variable = /<RunConfiguration>\s*(?:<!--[^>]*-->\s*)?<EnvironmentVariables>\s*<PACT_DO_NOT_TRACK>true<\/PACT_DO_NOT_TRACK>/;
    for (const [name, selection] of combos) {
      const tree = gen(selection);
      const settings = textFiles(tree).filter(([path]) => path.endsWith('.runsettings'));
      expect(settings.length, name).toBeGreaterThan(0);
      const pact = (selection.choices['api'] ?? []).includes('pact');
      for (const [path, content] of settings) expect(variable.test(content), `${name}: ${path}`).toBe(pact);
      expect(text(tree, 'README.md').includes('PACT_DO_NOT_TRACK'), name).toBe(pact);
    }
  });

  it('brokers: .env.example lists the variables, and .env is loaded before they are read (R-C60)', () => {
    const base = combo('cs-protocols-all-single');
    const withEnv = gen({ ...base, choices: { ...base.choices, config: ['dotnetenv'] } });
    const example = text(withEnv, '.env.example');
    for (const name of ['KAFKA_BOOTSTRAP_SERVERS', 'RABBITMQ_URI', 'RABBITMQ_ALLOW_PLAINTEXT']) expect(example).toContain(`\n# ${name}=\n`);
    const without = gen({ ...base, choices: { ...base.choices, config: ['ms-configuration'] } });
    for (const file of ['/KafkaSettings.cs', '/RabbitMqSettings.cs']) {
      const source = byPath(withEnv, file);
      const load = source.indexOf('_ = TestSettings.Current;');
      expect(load, file).toBeGreaterThan(0);
      expect(source.indexOf('Environment.GetEnvironmentVariable('), file).toBeGreaterThan(load);
      expect(byPath(without, file), file).not.toContain('TestSettings');
    }
  });

  it('rabbitmq: an unencrypted address of another host needs RABBITMQ_ALLOW_PLAINTEXT=1, and no error shows the address (R-C61)', () => {
    const source = byPath(gen(combo('cs-rabbitmq-websocket-single')), '/RabbitMqSettings.cs');
    expect(source).toContain('uri.Scheme == "amqp" && !uri.IsLoopback && !allowPlaintext');
    const errors = [...source.matchAll(/new ArgumentException\(([\s\S]*?)\);/g)].map((m) => m[1]!);
    expect(errors).toHaveLength(2);
    for (const error of errors) expect(error).not.toMatch(/\{(?:value|uri)\b/);
  });
});

describe('end-to-end example (R-C62)', () => {
  it('is generated only with a client it can call, for every API option next to every browser library', () => {
    const base = combo('cs-httpclient-polly-single');
    const apis = catalog.options.filter((o) => o.step === 'api').map((o) => o.id);
    expect(apis).toContain('httpclient');
    const withTest: string[] = [];
    for (const web of ['playwright', 'selenium']) {
      for (const api of apis) {
        if (web === 'selenium' && api === 'playwright-api') continue;
        const files = textFiles(gen({ ...base, choices: { ...base.choices, web: [web], api: [api] } }));
        const test = files.find(([path]) => path.endsWith('/NewUserTests.cs'));
        if (test === undefined) continue;
        withTest.push(`${web}+${api}`);
        const clients = [...test[1].matchAll(/\b\w*UsersClient\b/g)].map((m) => m[0]);
        expect(clients.length, `${web}+${api}`).toBeGreaterThan(0);
        for (const client of clients) expect(files.some(([path]) => path.endsWith(`/${client}.cs`)), `${web}+${api}: ${client}`).toBe(true);
      }
    }
    expect(withTest.sort()).toEqual(['playwright+playwright-api', 'playwright+restsharp', 'selenium+restsharp']);
  });
});

describe('README and AGENTS.md name only what is generated (review N-6, N-7)', () => {
  it('names Api/ and Support/LogMessages.cs exactly when the project has them', () => {
    const base = combo('cs-httpclient-polly-single');
    const apis = [[], ...catalog.options.filter((o) => o.step === 'api' && o.id !== 'playwright-api').map((o) => [o.id]), ['playwright-api']];
    for (const api of apis) {
      for (const includeExamples of [true, false]) {
        const choices = { ...base.choices, web: api[0] === 'playwright-api' ? ['playwright'] : [], api, patterns: ['adr', 'agents-md'] };
        const tree = gen({ ...base, project: { ...base.project, includeExamples }, choices });
        const name = `${api.join()}, examples ${includeExamples}`;
        const paths = [...tree.keys()];
        const hasApi = paths.some((path) => /\/Api\/[^/]+\.cs$/.test(path) && !path.includes('/Tests/'));
        expect(/^ +Api\/ /m.test(text(tree, 'README.md')), `README: ${name}`).toBe(hasApi);
        expect(text(tree, 'AGENTS.md').includes('/Api/`: API clients'), `AGENTS.md: ${name}`).toBe(hasApi);
        expect(text(tree, 'README.md').includes('Support/LogMessages.cs'), `LogMessages: ${name}`).toBe(paths.some((path) => path.endsWith('/LogMessages.cs')));
      }
    }
  });
});

describe('infrastructure (plan 10h)', () => {
  const infraCombos = (): [string, Selection][] => [...combos].filter(([name]) => name.startsWith('cs-infra-'));

  it('leaves exactly the Docker and Cloud categories the tests carry out of a run without filter (R-C100)', () => {
    expect(infraCombos().length).toBeGreaterThanOrEqual(8);
    for (const [name, selection] of combos) {
      const tree = gen(selection);
      const attrs = runnerAttrsOf(selection.choices.runner![0]!, 0, 'other');
      const code = textFiles(tree).filter(([path]) => path.endsWith('.cs')).map(([, content]) => content).join('\n');
      // With Testcontainers the category is out of the run also without the examples: the user's own tests carry it.
      const containers = selection.choices['db']?.includes('testcontainers') === true;
      const gated = [containers || code.includes(attrs.docker) ? 'Docker' : '', code.includes(attrs.cloud) ? 'Cloud' : ''].filter((c) => c !== '');
      const props = text(tree, 'Directory.Build.props');
      if (gated.length === 0) expect(props, name).not.toContain('VSTestTestCaseFilter');
      else expect(props, name).toContain(`<VSTestTestCaseFilter>${gated.map((c) => `${attrs.category}!=${c}`).join('&amp;')}</VSTestTestCaseFilter>`);
    }
  });

  it('publishes every container port of the Docker tests on 127.0.0.1 only', () => {
    for (const [name, selection] of infraCombos()) {
      for (const [path, content] of textFiles(gen(selection))) {
        if (!path.endsWith('.cs') || !content.includes('.WithPortBinding(')) continue;
        expect(content, `${name}: ${path}`).toMatch(/DockerRuntime\.OnLoopback/);
      }
    }
  });

  it('lists the chosen cloud browser farms as the values of CLOUD_BROWSER, and puts the library code into the framework project', () => {
    const cloudBrowser = (name: string): string => {
      const [, content] = textFiles(gen(combo(name))).find(([path]) => path.endsWith('/Infra/Browsers/CloudBrowser.cs')) ?? [];
      if (content === undefined) throw new Error(`${name}: no CloudBrowser.cs`);
      return content;
    };
    expect(cloudBrowser('cs-infra-playwright-nunit-single')).toContain('Clouds = ["browserstack", "sauce-labs", "testmu-ai"];');
    expect(cloudBrowser('cs-infra-cloud-xunit-multi')).toContain('Clouds = ["sauce-labs"];');
    const paths = [...gen(combo('cs-infra-cloud-xunit-multi')).keys()];
    expect(paths).toContain('src/CsInfraCloudXunitMulti.Framework/Infra/Auth/OidcTokenClient.cs');
    expect(paths).toContain('tests/CsInfraCloudXunitMulti.Web.Tests/Tests/Infra/AuthTests.cs');
    expect(paths.some((path) => path.startsWith('tests/') && path.includes('/Infra/') && !path.includes('/Tests/Infra/'))).toBe(false);
  });

  it('refuses Podman together with Docker', () => {
    const base = combo('cs-infra-playwright-nunit-single');
    const codes = (infrastructure: string[]): string[] =>
      validateSelection(catalog, { ...base, choices: { ...base.choices, infrastructure } }).map((issue) => issue.code);
    expect(codes(['podman'])).toEqual([]);
    expect(codes(['docker'])).toEqual([]);
    expect(codes(['podman', 'docker']).length).toBeGreaterThan(0);
  });

  it('runs the Docker tests in the docker job of GitHub Actions only with RUN_DOCKER_TESTS, and lists their variables in .env.example (expert 10h F3, F10)', () => {
    const tree = gen(combo('cs-infra-api-mstest-single'));
    const workflow = text(tree, '.github/workflows/tests.yml');
    const job = workflow.slice(workflow.indexOf('\n  docker:\n'));
    expect(job).toMatch(/^\n {2}docker:\n {4}if: github\.event_name != 'pull_request'\n/);
    expect(job).toContain('RUN_DOCKER_TESTS: ${{ vars.RUN_DOCKER_TESTS }}');
    expect(job).toContain("REQUIRE_DOCKER: '1'");
    expect(job).toContain('run: dotnet test --no-build --blame-hang-timeout 10m --blame-hang-dump-type none --filter TestCategory=Docker');
    expect(job).not.toContain('docker compose config');
    expect(job).not.toMatch(/\n\n\n/);
    const env = text(tree, '.env.example');
    for (const variable of ['VAULT_TOKEN', 'VAULT_TEST_SERVER', 'AWS_SECRET_ID', 'AUTH_CLIENT_SECRET', 'REQUIRE_DOCKER']) {
      expect(env).toMatch(new RegExp(`^# ${variable}=$`, 'm'));
    }
    expect(env).not.toMatch(/^[A-Z_]+=/m);
    expect(text(gen(combo('cs-infra-playwright-nunit-single')), '.env.example')).toMatch(/^# BROWSERSTACK_ACCESS_KEY=$/m);
  });

  it('documents the excluded categories, the Chromium browser of the cloud and the engine in the README (QA 10h F1, F2, F5)', () => {
    const playwright = gen(combo('cs-infra-playwright-nunit-single'));
    const readme = text(playwright, 'README.md');
    expect(readme).toContain(
      '| `dotnet test` | runs every test except the categories `Docker` and `Cloud`: run them with `dotnet test --filter Category=Docker` or `--filter Category=Cloud` (see "Docker and cloud tests") |',
    );
    for (const variable of ['BROWSERSTACK_BROWSER', 'TESTMU_BROWSER']) {
      expect(readme).toContain(`\`${variable}\``);
      expect(text(playwright, '.env.example')).toMatch(new RegExp(`^# ${variable}=$`, 'm'));
    }
    expect(readme).toContain('- **Engine**: Testcontainers takes the engine of `DOCKER_HOST`');
    const selenium = gen(combo('cs-infra-selenium-xunit-single'));
    expect(text(selenium, 'README.md')).not.toContain('BROWSERSTACK_BROWSER');
    expect(text(selenium, '.env.example')).not.toContain('TESTMU_BROWSER');
  });
});

describe('reports, test management and snapshots (plan 10e)', () => {
  const ci = '.github/workflows/tests.yml';

  it('copies the ReportPortal NUnit extension where NUnit Engine finds it (#100) and keeps ReportPortal off by default', () => {
    const tree = gen(combo('cs-reportportal-single'));
    const { testsDir } = csLayoutOf(resolveCs(combo('cs-reportportal-single')));
    expect(text(tree, 'Directory.Build.targets')).toContain('DestinationFolder="$(TargetDir)NUnit.Extension.ReportPortal/tools/$(TargetFramework)/"');
    expect(JSON.parse(text(tree, `${testsDir}/ReportPortal.json`))).toMatchObject({ enabled: false });
    expect(text(tree, ci)).toMatch(/RP_ENABLED: .*secrets\.RP_API_KEY != '' && 'true' \|\| 'false'/);
    const defaults = gen(combo('cs-defaults-single'));
    expect(defaults.has('Directory.Build.targets')).toBe(false);
    expect([...defaults.keys()].some((p) => p.endsWith('/ReportPortal.json'))).toBe(false);
    expect(text(defaults, ci)).not.toContain('RP_');
  });

  it('links an example test to its case and uploads the JUnit report only for Xray, Zephyr Scale and TestRail', () => {
    const cases = [
      ['cs-tms-xray-single', 'XrayLinkTests', 'Import the results into Xray'],
      ['cs-tms-zephyr-scale-single', 'ZephyrScaleLinkTests', 'Send the results to Zephyr Scale'],
      ['cs-tms-testrail-single', 'TestRailLinkTests', 'Send the results to TestRail'],
      ['cs-tms-qase-single', 'QaseLinkTests', undefined],
      ['cs-tms-allure-testops-single', undefined, undefined],
      ['cs-tms-azure-test-plans-single', undefined, undefined],
    ] as const;
    for (const [name, testClass, step] of cases) {
      const tree = gen(combo(name));
      const tmsTests = [...tree.keys()].filter((p) => p.includes('/Tests/Tms/')).map((p) => p.replace(/^.*\/(\w+)\.cs$/, '$1'));
      expect(tmsTests, name).toEqual(testClass === undefined ? [] : [testClass]);
      const workflow = tree.has(ci) ? text(tree, ci) : '';
      expect(workflow.includes('  tms-upload:'), name).toBe(step !== undefined);
      if (step !== undefined) expect(workflow, name).toContain(`- name: ${step}`);
    }
    expect(text(gen(combo('cs-tms-allure-testops-single')), ci)).toContain('allurectl watch --results tests/CsTmsAllureTestopsSingle.Tests/bin/Debug/net10.0/allure-results -- "$@"');
    expect(text(gen(combo('cs-tms-qase-single')), ci)).toMatch(/QASE_MODE: .*'testops' \|\| 'off'/);
    expect(text(gen(combo('cs-tms-azure-test-plans-single')), 'README.md')).toContain('PublishTestResults@2');
  });

  it('names the property and the display name of a test the way each runner does (R-C302)', () => {
    expect(runnerAttrsOf('xunit-v3', 0, 'other')).toMatchObject({ property: 'Trait', namedTest: '' });
    expect(runnerAttrsOf('mstest', 2, 'other')).toMatchObject({ property: 'TestProperty', namedTest: 'TestMethod(DisplayName = ' });
    // The JUnit logger writes the method name of an xUnit test, so the Zephyr Scale case key is there, not in DisplayName.
    const xunit = combo('cs-tms-zephyr-scale-xunit-single');
    const link = text(gen(xunit), `${csLayoutOf(resolveCs(xunit)).testsDir}/Tests/Tms/ZephyrScaleLinkTests.cs`);
    expect(link).toContain('public void PROJ_T1_IsLinkedToItsZephyrScaleCase()');
    expect(link).not.toContain('DisplayName =');
  });

  it('sends results to ReportPortal with the logger of .runsettings in every xUnit v3 and MSTest project (R-C301)', () => {
    for (const name of ['cs-reportportal-xunit-multi', 'cs-reportportal-mstest-single']) {
      const tree = gen(combo(name));
      const ids = packageVersions(text(tree, 'Directory.Packages.props')).map((p) => p.id);
      expect(ids, name).toContain('ReportPortal.VSTest.TestLogger');
      expect(ids, name).not.toContain('ReportPortal.NUnit');
      expect(tree.has('Directory.Build.targets'), name).toBe(false);
      const projects = csTestProjects(csLayoutOf(resolveCs(combo(name))));
      expect(projects.length, name).toBe(name.endsWith('-multi') ? 2 : 1);
      for (const { dir } of projects) {
        expect(text(tree, `${dir}/.runsettings`), dir).toContain('<Logger friendlyName="ReportPortal" />');
        expect(JSON.parse(text(tree, `${dir}/ReportPortal.json`)), dir).toMatchObject({ enabled: false, analytics: { enabled: false } });
      }
      expect([...tree.keys()].filter((p) => p.endsWith('/ReportPortal.json')).length, name).toBe(projects.length);
    }
    expect(text(gen(combo('cs-reportportal-single')), 'tests/CsReportportalSingle.Tests/.runsettings')).not.toContain('friendlyName="ReportPortal"');
  });

  it('never gives the ReportPortal logger a file of an MSTest result on Linux (R-C310)', () => {
    const base = combo('cs-reportportal-mstest-single');
    for (const web of ['playwright', 'selenium']) {
      const tree = gen({ ...base, choices: { ...base.choices, web: [web] } });
      const dir = 'tests/CsReportportalMstestSingle.Tests';
      expect(text(tree, `${dir}/Support/ResultFiles.cs`), web).toContain('!OperatingSystem.IsWindows()');
      const baseTest = text(tree, `${dir}/Support/BaseTest.cs`);
      expect(baseTest, web).toContain('ResultFiles.Add(TestContext, ');
      expect(baseTest, web).not.toContain('TestContext.AddResultFile(');
      expect(text(tree, 'README.md'), web).toContain(web === 'selenium' ? 'screenshot and page source of a failed test' : 'screenshot of a failed test');
    }
    const multi = gen({ ...base, structure: 'multi' });
    expect([...multi.keys()].filter((p) => p.endsWith('/ResultFiles.cs'))).toEqual(['tests/CsReportportalMstestSingle.Web.Tests/Support/ResultFiles.cs']);
    const off = gen({ ...base, choices: { ...base.choices, reports: [] } });
    expect([...off.keys()].some((p) => p.endsWith('/ResultFiles.cs'))).toBe(false);
  });

  it('names the files a failed web test really sends to Qase and Allure TestOps', () => {
    for (const name of ['cs-tms-qase-single', 'cs-tms-allure-testops-single']) {
      const base = combo(name);
      for (const web of ['playwright', 'selenium']) {
        const readme = text(gen({ ...base, choices: { ...base.choices, web: [web] } }), 'README.md').replace(/\s+/g, ' ');
        expect(readme, `${name} ${web}`).toContain(web === 'selenium' ? 'screenshot and page source of a failed test' : 'screenshot of a failed test');
      }
    }
  });

  it('copies the whole TestData folder for the file helpers, also without the examples (R-C311)', () => {
    for (const name of ['cs-data-files-single', 'cs-data-files-xunit-single', 'cs-data-files-mstest-multi']) {
      for (const includeExamples of [true, false]) {
        const selection = combo(name);
        const chosen = { ...selection, project: { ...selection.project, includeExamples } };
        const layout = csLayoutOf(resolveCs(chosen));
        const csproj = layout.projects.find((p) => p.dir === layout.frameworkDir)!.csproj;
        const rules = text(gen(chosen), csproj).split('\n').filter((line) => line.includes('TestData/'));
        expect(rules, `${name} ${includeExamples}`).toEqual(['    <None Update="TestData/**" CopyToOutputDirectory="PreserveNewest" />']);
      }
    }
  });

  it('reads the reports of every test project (R-C303)', () => {
    const xray = text(gen(combo('cs-tms-xray-xunit-multi')), ci);
    expect(xray).toContain('path: tests/*/TestResults/*.junit.xml');
    expect(xray).toContain('for report in test-results/**/*.junit.xml; do');
    const allure = gen(combo('cs-reportportal-nunit-multi'));
    for (const area of ['Api', 'Web']) {
      const dir = `tests/CsReportportalNunitMulti.${area}.Tests/bin/Debug/net10.0/allure-results`;
      const exists = [...allure.keys()].some((p) => p.startsWith(`tests/CsReportportalNunitMulti.${area}.Tests/`));
      expect(text(allure, ci).includes(`--results ${dir}`), area).toBe(exists);
      expect(text(allure, 'README.md').includes(dir), area).toBe(exists);
    }
  });

  it('refuses the reporters that do not work on VSTest or have no stable package for a runner (R-C300)', () => {
    const conflictsOf = (id: string) =>
      (catalog.options.find((o) => o.id === id)?.constraints ?? []).flatMap((c) => (c.type === 'conflictsWith' ? c.options : []));
    // Allure Report 3 and Allure TestOps need an adapter: Allure.NUnit names the runner, Allure.Reqnroll needs Reqnroll (R-C372).
    const nunitOnly = [['reports', 'allure3', 'allure'], ['tms', 'allure-testops', 'allure'], ['tms', 'qase', 'qase']] as const;
    for (const runner of ['xunit-v3', 'mstest']) {
      for (const [step, id, names] of nunitOnly) {
        const base = combo('cs-tms-xray-mstest-single');
        const selection = { ...base, choices: { ...base.choices, runner: [runner], [step]: [id] } };
        expect(() => resolveCs(selection), `${runner} ${id}`).toThrow(new RegExp(`SELECTED_DISABLED\\([^)]*${id}`));
        expect(conflictsOf(names), `${runner} ${id}`).toContain(runner);
        for (const adapter of ['allure', 'allure-reqnroll']) {
          const reports = id === 'allure3' ? [adapter, id] : [adapter];
          const withAdapter = { ...selection, choices: { ...selection.choices, reports } };
          expect(() => resolveCs(withAdapter), `${runner} ${id} ${adapter}`).toThrow(new RegExp(`SELECTED_DISABLED\\([^)]*${adapter}\\)`));
        }
      }
    }
    const mstest = combo('cs-data-files-mstest-multi');
    expect(() => resolveCs({ ...mstest, choices: { ...mstest.choices, assertions: ['snapshot'] } })).toThrow(/SELECTED_DISABLED\(snapshot\)/);
    expect(conflictsOf('snapshot')).toEqual(['mstest']);
    const ids = packageVersions(text(gen(combo('cs-data-files-xunit-single')), 'Directory.Packages.props')).map((p) => p.id);
    expect(ids).toContain('Snapshooter.Xunit3');
    expect(ids).not.toContain('Snapshooter.NUnit');
  });

  it('writes no memory dump of a hung test in any CI: it would put the tokens of the run into the artifacts (R-C308)', () => {
    let runs = 0;
    for (const [name, selection] of combos) {
      for (const [path, content] of textFiles(gen(selection))) {
        for (const line of content.split('\n').filter((l) => l.includes('--blame-hang-timeout'))) {
          runs++;
          expect(line, `${name}: ${path}`).toMatch(/--blame-hang-timeout \d+m --blame-hang-dump-type none/);
        }
      }
    }
    expect(runs).toBeGreaterThan(0);
  });

  it('takes snapshots with Snapshooter, never with Verify (OSMF EULA, D-22)', () => {
    const ids = packageVersions(text(gen(combo('cs-shouldly-snapshot-single')), 'Directory.Packages.props')).map((p) => p.id);
    expect(ids).toContain('Snapshooter.NUnit');
    expect(ids.some((id) => /^Verify(\.|$)/.test(id))).toBe(false);
  });
});

describe('utilities, devices, non-functional checks and analyzers (plan 10f)', () => {
  it('leaves the Docker category out of dotnet test and runs it in the docker job of the CI exactly with a container option', () => {
    const docker = gen(combo('cs-utilities-docker-single'));
    expect(text(docker, 'Directory.Build.props')).toContain('<VSTestTestCaseFilter>Category!=Docker</VSTestTestCaseFilter>');
    expect(text(docker, '.github/workflows/tests.yml')).toContain('--filter Category=Docker');
    const offline = gen(combo('cs-utilities-offline-single'));
    expect(text(offline, 'Directory.Build.props')).not.toContain('VSTestTestCaseFilter');
    expect(text(offline, '.github/workflows/tests.yml')).not.toContain('Category=Docker');
  });

  it('uploads the non-functional reports only with an option that writes them', () => {
    expect(text(gen(combo('cs-a11y-visual-playwright-single')), '.github/workflows/tests.yml')).toContain('**/nonfunctional-reports/');
    expect(text(gen(combo('cs-hardware-simulators-single')), '.github/workflows/tests.yml')).not.toContain('nonfunctional-reports');
  });

  it('writes the StyleCop section of .editorconfig and the sonar job only for their options', () => {
    const analyzers = gen(combo('cs-quality-analyzers-single'));
    expect(text(analyzers, '.editorconfig')).toContain('dotnet_diagnostic.SA1101.severity = none');
    expect(text(analyzers, '.github/workflows/tests.yml')).toContain('dotnet sonarscanner begin');
    const defaults = gen(combo('cs-defaults-single'));
    expect(text(defaults, '.editorconfig')).not.toContain('StyleCop');
    expect(text(defaults, '.github/workflows/tests.yml')).not.toContain('sonar');
  });

  it('writes the examples of every option with the attributes and assertions of the chosen runner (R-C331)', () => {
    const forbidden: Record<string, RegExp> = {
      'cs-10f-all-xunit-multi': /\[Test\]|\[TestMethod\]|Assert\.That\(|Assert\.IsTrue\(|NUnit\./,
      'cs-10f-all-mstest-multi': /\[Test\]|\[Fact\]|Assert\.That\(|Assert\.Equal\(|NUnit\.|Xunit/,
    };
    for (const [name, foreign] of Object.entries(forbidden)) {
      const sources = textFiles(gen(combo(name))).filter(([path]) => path.endsWith('.cs'));
      expect(sources.filter(([, content]) => foreign.test(content)).map(([path]) => path), name).toEqual([]);
      for (const file of ['LoadTests.cs', 'SecurityScanTests.cs', 'OpcUaDeviceDockerTests.cs', 'SshCommandsTests.cs', 'AccessibilityTests.cs']) {
        expect(sources.some(([path]) => path.endsWith(`/${file}`)), `${name}: ${file}`).toBe(true);
      }
    }
  });

  it('gives the analyzers to every project of a multi solution and the test doubles only to the test projects (R-C337)', () => {
    for (const name of ['cs-10f-all-xunit-multi', 'cs-10f-all-mstest-multi']) {
      const projects = textFiles(gen(combo(name))).filter(([path]) => path.endsWith('.csproj'));
      expect(projects.length).toBeGreaterThanOrEqual(3);
      for (const [path, content] of projects) {
        const references = packageReferences(content);
        for (const analyzer of ['StyleCop.Analyzers', 'Roslynator.Analyzers', 'Microsoft.CodeAnalysis.NetAnalyzers']) expect(references, path).toContain(analyzer);
        if (path.startsWith('src/')) expect(references, path).not.toContain('NSubstitute');
      }
    }
  });

  it('publishes the container ports on 127.0.0.1 and gates every Docker test on the engine (R-C330, R-C333)', () => {
    for (const name of ['cs-10f-all-xunit-multi', 'cs-10f-all-mstest-multi', 'cs-utilities-docker-single', 'cs-nonfunctional-docker-single', 'cs-hardware-opcua-docker-single']) {
      const selection = combo(name);
      const attrs = runnerAttrsOf(selection.choices.runner![0]!, 0, 'other');
      for (const [path, content] of textFiles(gen(selection)).filter(([file]) => file.endsWith('.cs'))) {
        if (content.includes('.WithPortBinding(')) expect(content, `${name}: ${path}`).toContain('DockerRuntime.OnLoopback');
        if (path.includes('/Tests/') && content.includes(attrs.docker)) expect(content, `${name}: ${path}`).toContain('DockerRuntime.');
      }
    }
  });

  it('writes the utilities section and folder into the README only when the project has them (review 10f M2, M3)', () => {
    const polly = text(gen(combo('cs-api-all-single')), 'README.md');
    expect(polly).not.toContain('## Utilities, devices and non-functional checks');
    expect(polly).not.toContain('  Utilities/ ');
    for (const name of ['cs-utilities-offline-single', 'cs-utilities-docker-single', 'cs-10f-no-examples-single', 'cs-10f-all-xunit-multi']) {
      const tree = gen(combo(name));
      const readme = text(tree, 'README.md');
      expect(readme, name).toContain('## Utilities, devices and non-functional checks');
      expect(readme.includes('  Utilities/ '), name).toBe([...tree.keys()].some((path) => path.includes('/Utilities/') && !path.includes('/Tests/')));
      expect(readme, name).not.toContain('docker.junit.xml');
    }
  });

  it('adds the Loadable Component and axe for Selenium only with Selenium (R-C338, R-C339)', () => {
    const tree = gen(combo('cs-patterns-selenium-single'));
    const file = (end: string): string => textFiles(tree).find(([path]) => path.endsWith(end))?.[1] ?? '';
    expect(file('/Pages/LoginPageLoadable.cs')).toContain(': LoadableComponent<LoginPageLoadable>');
    expect(file('/Nonfunctional/AccessibilityChecker.cs')).toContain('new AxeBuilder(driver)');
    expect(file('/Nonfunctional/AccessibilityChecker.cs')).not.toContain('Playwright');
    const playwright = combo('cs-a11y-visual-playwright-single');
    const choices = { ...playwright.choices, patterns: ['loadable-component'], nonfunctional: ['axe-selenium'] };
    expect(validateSelection(catalog, { ...playwright, choices }).map((issue) => `${issue.code} ${issue.optionId}`)).toEqual(
      expect.arrayContaining(['SELECTED_DISABLED loadable-component', 'SELECTED_DISABLED axe-selenium']),
    );
  });
});
