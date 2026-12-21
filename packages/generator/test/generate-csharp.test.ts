import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { DENIED_NUGET_PACKAGES, parseSelectionDocument, resolve } from '@fb/engine';
import type { Catalog, ResolvedProject, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { csPatternApplies, generateCsharp } from '../src/csharp/generate-cs.ts';
import { csLayoutOf, csNameOf } from '../src/csharp/layout.ts';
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
    expect(runnerAttrsOf('nunit')).toEqual({ parallel: '[Parallelizable(ParallelScope.Self)]', retry: '', retries: 0 });
    expect(() => runnerAttrsOf('mstest')).toThrow(/No runner attributes/);
  });

  it('turns retries N into NUnit [Retry(N + 1)] with the flaky browser and network exceptions', () => {
    expect(NUNIT_RETRY_EXCEPTIONS).toEqual(['PlaywrightException', 'TimeoutException']);
    expect(nunitRetryAttribute(2)).toBe('[Retry(3, RetryExceptions = new[] { typeof(PlaywrightException), typeof(TimeoutException) })]');
    expect(() => nunitRetryAttribute(-1)).toThrow(/whole number/);
    expect(() => nunitRetryAttribute(1.5)).toThrow(/whole number/);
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
  it('applies each pattern only when its code is generated', () => {
    const all = { web: true, api: true, examples: true };
    expect(csPatternApplies('page-object', all)).toBe(true);
    expect(csPatternApplies('page-object', { ...all, examples: false })).toBe(false);
    expect(csPatternApplies('base-page', { ...all, examples: false })).toBe(true);
    expect(csPatternApplies('base-page', { ...all, web: false })).toBe(false);
    expect(csPatternApplies('service-object', { ...all, web: false })).toBe(true);
    expect(csPatternApplies('service-object', { ...all, api: false })).toBe(false);
    expect(csPatternApplies('builder', { web: false, api: false, examples: true })).toBe(true);
    expect(csPatternApplies('singleton-config', { web: false, api: false, examples: false })).toBe(true);
    expect(csPatternApplies('repository', all)).toBe(false);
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