import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { DENIED_NUGET_PACKAGES, parseSelectionDocument, resolve, validateSelection } from '@fb/engine';
import type { Catalog, ResolvedProject, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { csBrowsersOf, generateCsharp } from '../src/csharp/generate-cs.ts';
import { CS_RESERVED_NAMES, csLayoutOf, csNameOf } from '../src/csharp/layout.ts';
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
];

/** A cast before a name or a bracket: `((IPEndPoint)endpoint).Port`; read before the strings are dropped. */
const CASTS = /\(\(([A-Z]\w*)\)(?=[A-Za-z(])/g;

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
      for (const m of source.matchAll(CASTS)) used.add(`${m[1]!} (${path})`);
      const code = source
        .replace(/\{\{[^}]*\}\}/g, ' ')
        .replace(/@?\$?"(?:[^"\\]|\\.)*"/g, '""')
        .replace(/\/\/(?!\/)[^\n]*/g, '');
      for (const re of SIMPLE_NAME_USES) for (const m of code.matchAll(re)) used.add(`${m[1]!} (${path})`);
    }
    expect(used.size).toBeGreaterThan(50);
    const missing = [...used].filter((use) => !CS_RESERVED_NAMES.has(use.split(' ')[0]!));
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
      expect([...tree.keys()].some((path) => /\/Tests\/.*\.cs$|\/Support\/BaseTest\.cs$/.test(path)), name).toBe(false);
      expect(text(tree, `${dir}/Features/Login.feature`)).toMatch(/^@Web\nFeature: Login\n[\s\S]*@Smoke\n {2}Scenario:/);
    }
    const multi = csLayoutOf(resolveCs(combo('cs-reqnroll-xunit-selenium-multi')));
    expect(multi.projects.map((p) => `${p.role} ${p.dir}`)).toEqual([
      'framework src/CsReqnrollXunitSeleniumMulti.Framework',
      'tests tests/CsReqnrollXunitSeleniumMulti.Tests',
    ]);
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