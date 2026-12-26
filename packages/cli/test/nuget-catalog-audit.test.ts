import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Option } from '@fb/engine';
import { auditProject, companions, newPackages, packageProblems } from '../../../harness/nuget-catalog-audit.mjs';

const file = (id: string, ...packages: [string, string][]) => ({ option: { id, versions: [{ nuget: packages.map(([name, version]) => ({ id: name, version })) }] } as unknown as Option });

describe('the licence audit of the C# packages of a pull request (plan 10i, R-C23)', () => {
  it('takes the added and re-versioned packages only, whatever the case of the id', () => {
    const base = [file('a', ['Lib', '1.0.0']), file('c', ['Same', '2.0.0'])];
    const head = [file('a', ['Lib', '1.1.0']), file('c', ['same', '2.0.0']), file('b', ['Added', '3.0.0'], ['lib', '1.1.0'])];
    expect(newPackages(head, base)).toEqual([
      { id: 'Added', version: '3.0.0', optionIds: ['b'] },
      { id: 'Lib', version: '1.1.0', optionIds: ['a', 'b'] },
    ]);
    expect(newPackages(base, [])).toHaveLength(2);
    expect(newPackages(base, base)).toEqual([]);
  });

  it('audits an unchanged package again when another option brings it or the catalog gets a .NET version', () => {
    const base = [file('a', ['Lib', '1.0.0'])];
    expect(newPackages([...base, file('b', ['Lib', '1.0.0'])], base)).toEqual([{ id: 'Lib', version: '1.0.0', optionIds: ['a', 'b'] }]);
    const dotnet = (...versions: string[]) => ({ option: { id: 'dotnet', step: 'build', versions: versions.map((version) => ({ version })) } as unknown as Option });
    expect(newPackages([...base, dotnet('10', '11')], [...base, dotnet('10', '11')])).toEqual([]);
    expect(newPackages([...base, dotnet('10', '11')], [...base, dotnet('10')])).toHaveLength(1);
  });

  it('audits an unchanged package again when a package that comes with it changes', () => {
    const runner = (version: string) => ({ option: { id: 'nunit', step: 'runner', versions: [{ nuget: [{ id: 'NUnit', version }] }] } as unknown as Option });
    const base = [runner('4.6.1'), file('data', ['Lib', '1.0.0'], ['Pin', '2.0.0'])];
    expect(newPackages(base, base)).toEqual([]);
    expect(newPackages([runner('4.6.1'), file('data', ['Lib', '1.0.0'])], base).map((p) => p.id)).toEqual(['Lib']);
    expect(newPackages([runner('4.7.0'), file('data', ['Lib', '1.0.0'], ['Pin', '2.0.0'])], base).map((p) => p.id)).toEqual(['Lib', 'NUnit', 'Pin']);
  });

  it('writes no value of the pull request into a project before checking it', () => {
    expect(auditProject({ id: 'Lib.Core', version: '1.0.0-rc.1' }, 'net10.0')).toContain('<PackageReference Include="Lib.Core" Version="[1.0.0-rc.1]" />');
    for (const id of ['a"/><Import Project="x', '$(PATH)', '../x', '']) expect(() => auditProject({ id, version: '1.0.0' }, 'net10.0'), id).toThrow('is not a NuGet package id');
    for (const version of ['1.*', '[1.0,2.0]', '1.0.0"/>', '$(V)', '1']) expect(() => auditProject({ id: 'Lib', version }, 'net10.0'), version).toThrow('is not an exact NuGet version');
  });

  it('adds what every project with the package has, once per runner it can be chosen with, and no choice of the user', () => {
    const option = (id: string, step: string, versions: unknown[], more = {}) => ({ option: { id, step, versions, ...more } as unknown as Option });
    const one = (id: string, requiresAnyOf?: string[]) => ({ nuget: [{ id, version: '1.0.0' }], ...(requiresAnyOf ? { requiresAnyOf } : {}) });
    const files = [
      option('nunit', 'runner', [one('NUnit')]),
      option('mstest', 'runner', [one('MSTest.TestFramework')]),
      option('bdd', 'approach', [one('Reqnroll.NUnit', ['nunit']), one('Reqnroll.MSTest', ['mstest'])]),
      option('report', 'reports', [one('Report')], { constraints: [{ type: 'requiresAnyOf', options: ['nunit'] }] }),
      option('orm', 'db', [one('Orm')], { constraints: [{ type: 'conflictsWith', options: ['mstest'] }] }),
      option('mongo', 'db', [one('Mongo')]),
      option('extra', 'db', [one('Extra')], { constraints: [{ type: 'requiresAnyOf', options: ['mongo'] }, { type: 'requiresAnyOf', options: ['orm', 'bdd'] }] }),
      option('broken', 'db', [one('Broken', ['mstest'])], { constraints: [{ type: 'requiresAnyOf', options: ['nunit'] }] }),
    ];
    const of = (id: string, ...optionIds: string[]) => companions(files, { id, version: '1.0.0', optionIds }).map((c) => [c.runner, c.packages.map((p) => p.id), [...c.chosen].sort()]);
    expect(of('NUnit', 'nunit')).toEqual([['nunit', [], ['nunit']]]);
    expect(of('Reqnroll.MSTest', 'bdd')).toEqual([['mstest', ['MSTest.TestFramework'], ['bdd', 'mstest']]]);
    // The framework library of the multi layout has no test packages.
    expect(of('Report', 'report')).toEqual([['nunit', ['NUnit'], ['nunit', 'report']], ['library', [], ['nunit', 'report']]]);
    expect(of('Orm', 'orm')).toEqual([['nunit', ['NUnit'], ['nunit', 'orm']], ['library', [], ['orm']]]);
    expect(of('Mongo', 'mongo')).toEqual([['nunit', ['NUnit'], ['mongo', 'nunit']], ['mstest', ['MSTest.TestFramework'], ['mongo', 'mstest']], ['library', [], ['mongo']]]);
    // Mongo is certain, one of Orm and Bdd is a choice.
    expect(of('Extra', 'extra')).toEqual([['nunit', ['Mongo', 'NUnit'], ['extra', 'mongo', 'nunit']], ['mstest', ['Mongo', 'MSTest.TestFramework'], ['extra', 'mongo', 'mstest']], ['library', ['Mongo'], ['extra', 'mongo']]]);
    // A hidden option comes with the options that add it, and with nothing of a version entry that depends on another choice.
    const hidden = [
      option('nunit', 'runner', [one('NUnit')]),
      option('orm', 'db', [{ nuget: [{ id: 'Orm', version: '1.0.0' }, { id: 'Pin', version: '2.0.0' }], requiresAnyOf: ['fast'] }, one('Orm')], { autoInclude: ['driver'] }),
      option('driver', 'db', [one('Driver')], { status: 'hidden' }),
    ];
    expect(companions(hidden, { id: 'Driver', version: '1.0.0', optionIds: ['driver'] }).map((c) => c.packages.map((p) => p.id))).toEqual([['Orm', 'NUnit'], ['Orm']]);
    // Several options bring the package: only what all of them have.
    expect(of('Mongo', 'mongo', 'extra').at(-1)).toEqual(['library', [], ['mongo']]);
    expect(() => of('Broken', 'broken')).toThrow('no test runner of the catalog can have it');
    expect(auditProject({ id: 'Lib', version: '1.0.0' }, 'net10.0', [{ id: 'NUnit', version: '4.6.1' }])).toContain('<PackageReference Include="NUnit" Version="4.6.1" />');
    expect(() => auditProject({ id: 'Lib', version: '1.0.0' }, 'net10.0', [{ id: 'x"/>', version: '1.0.0' }])).toThrow('is not a NuGet package id');
  });

  it('audits the whole graph with the rules of the harness, and lets a package skip an unsupported .NET version only', () => {
    const folder = mkdtempSync(join(tmpdir(), 'fb-catalog-audit-'));
    try {
      const nuspec = (id: string, licence: string) => {
        mkdirSync(join(folder, id, '1.0.0'), { recursive: true });
        writeFileSync(join(folder, id, '1.0.0', `${id}.nuspec`), `<package><metadata><license type="expression">${licence}</license></metadata></package>`);
      };
      nuspec('lib', 'MIT');
      nuspec('dep', 'LicenseRef-Commercial');
      const lib = { id: 'Lib', version: '1.0.0' };
      const assets = (tfm: string, ...ids: string[]) => ({ targets: { [tfm]: Object.fromEntries(ids.map((id) => [`${id}/1.0.0`, { type: 'package' }])) } });
      const failed = (code: string) => ({ targets: {}, logs: [{ code, level: 'Error', message: 'no' }] });
      const problems = (...restored: { tfm: string; runner?: string; assets: unknown }[]) => packageProblems(lib, restored, new Set(), folder);
      expect(problems({ tfm: 'net10.0', assets: assets('net10.0', 'Lib') }, { tfm: 'net11.0', assets: assets('net11.0', 'Lib') })).toEqual([]);
      expect(problems({ tfm: 'net10.0', assets: failed('NU1202') }, { tfm: 'net11.0', assets: assets('net11.0', 'Lib', 'Dep') })).toEqual([
        'Lib 1.0.0 (net11.0): Dep 1.0.0: licence LicenseRef-Commercial is not an allowed OSI licence',
      ]);
      expect(problems({ tfm: 'net10.0', assets: failed('NU1202') })).toEqual(['Lib 1.0.0 supports no .NET version of the catalog (net10.0)']);
      expect(problems({ tfm: 'net10.0', assets: assets('net10.0', 'Lib') }, { tfm: 'net11.0', assets: failed('NU1301') })).toEqual(['Lib 1.0.0 (net11.0): NU1301: no']);
      // A companion without support for a .NET version is a problem, not a reason to skip it.
      const companion = { targets: {}, logs: [{ code: 'NU1202', level: 'Error', message: 'no', libraryId: 'NUnit' }] };
      expect(problems({ tfm: 'net10.0', runner: 'nunit', assets: companion }, { tfm: 'net11.0', assets: assets('net11.0', 'Lib') })).toEqual(['Lib 1.0.0 (net10.0, nunit): NU1202: no']);
      expect(problems({ tfm: 'net10.0', assets: undefined })).toEqual(['Lib 1.0.0 (net10.0): not restored']);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
