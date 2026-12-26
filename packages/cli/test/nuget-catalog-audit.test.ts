import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Option } from '@fb/engine';
import { auditProject, newPackages, packageProblems } from '../../../harness/nuget-catalog-audit.mjs';

const file = (id: string, ...packages: [string, string][]) => ({ option: { id, versions: [{ nuget: packages.map(([name, version]) => ({ id: name, version })) }] } as unknown as Option });

describe('the licence audit of the C# packages of a pull request (plan 10i, R-C23)', () => {
  it('takes the added and re-versioned packages only, whatever the case of the id', () => {
    const base = [file('a', ['Lib', '1.0.0'], ['Same', '2.0.0'])];
    const head = [file('a', ['Lib', '1.1.0'], ['same', '2.0.0']), file('b', ['Added', '3.0.0'], ['lib', '1.1.0'])];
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

  it('writes no value of the pull request into a project before checking it', () => {
    expect(auditProject({ id: 'Lib.Core', version: '1.0.0-rc.1' }, 'net10.0')).toContain('<PackageReference Include="Lib.Core" Version="[1.0.0-rc.1]" />');
    for (const id of ['a"/><Import Project="x', '$(PATH)', '../x', '']) expect(() => auditProject({ id, version: '1.0.0' }, 'net10.0'), id).toThrow('is not a NuGet package id');
    for (const version of ['1.*', '[1.0,2.0]', '1.0.0"/>', '$(V)', '1']) expect(() => auditProject({ id: 'Lib', version }, 'net10.0'), version).toThrow('is not an exact NuGet version');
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
      const problems = (...restored: { tfm: string; assets: unknown }[]) => packageProblems(lib, restored, new Set(), folder);
      expect(problems({ tfm: 'net10.0', assets: assets('net10.0', 'Lib') }, { tfm: 'net11.0', assets: assets('net11.0', 'Lib') })).toEqual([]);
      expect(problems({ tfm: 'net10.0', assets: failed('NU1202') }, { tfm: 'net11.0', assets: assets('net11.0', 'Lib', 'Dep') })).toEqual([
        'Lib 1.0.0 (net11.0): Dep 1.0.0: licence LicenseRef-Commercial is not an allowed OSI licence',
      ]);
      expect(problems({ tfm: 'net10.0', assets: failed('NU1202') })).toEqual(['Lib 1.0.0 supports no .NET version of the catalog (net10.0)']);
      expect(problems({ tfm: 'net10.0', assets: assets('net10.0', 'Lib') }, { tfm: 'net11.0', assets: failed('NU1301') })).toEqual(['Lib 1.0.0 (net11.0): NU1301: no']);
      expect(problems({ tfm: 'net10.0', assets: undefined })).toEqual(['Lib 1.0.0 (net10.0): not restored']);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
