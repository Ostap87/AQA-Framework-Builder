import { describe, expect, it } from 'vitest';
import { planUpgrade } from '../src/index.ts';

// Plan 10i: the package lines of Directory.Packages.props and *.csproj merge by package id, not by neighbouring lines.
const PROPS = 'Directory.Packages.props';
const CSPROJ = 'tests/Demo.Tests/Demo.Tests.csproj';
const version = (id: string, v: string) => `    <PackageVersion Include="${id}" Version="${v}" />`;
const reference = (id: string) => `    <PackageReference Include="${id}" />`;
const props = (...lines: string[]) =>
  ['<Project>', '  <PropertyGroup>', '    <ManagePackageVersionsCentrally>true</ManagePackageVersionsCentrally>', '  </PropertyGroup>', '  <ItemGroup>', ...lines, '  </ItemGroup>', '</Project>', ''].join('\n');
const csproj = (tail: string[], ...lines: string[]) => ['<Project Sdk="Microsoft.NET.Sdk">', '  <ItemGroup>', ...lines, '  </ItemGroup>', ...tail, '</Project>', ''].join('\n');

function merge(path: string, base: string, ours: string, theirs: string) {
  const plan = planUpgrade({ base: new Map([[path, { content: base }]]), theirs: new Map([[path, { content: theirs }]]), ours: new Map([[path, ours]]) });
  const action = plan.actions.find((a) => a.path === path);
  return { entry: plan.entries[0]!, text: action?.kind === 'write' ? (action.content as string) : undefined };
}

describe('the upgrade merge of NuGet package lines', () => {
  const base = props(version('Bogus', '35.0.0'), version('NUnit', '4.6.0'), version('RestSharp', '113.0.0'));

  it('keeps a package of yours between two lines the generation changes', () => {
    const ours = base.replace(version('NUnit', '4.6.0'), `${version('Humanizer', '3.0.1')}\n${version('NUnit', '4.6.0')}`);
    const theirs = props(version('Bogus', '35.6.5'), version('NUnit', '4.6.1'), version('RestSharp', '113.0.0'));
    const { entry, text } = merge(PROPS, base, ours, theirs);
    expect(entry).toEqual({ path: PROPS, status: 'merged' });
    expect(text).toBe(props(version('Bogus', '35.6.5'), version('Humanizer', '3.0.1'), version('NUnit', '4.6.1'), version('RestSharp', '113.0.0')));
  });

  it('marks a version both sides changed, and only that line', () => {
    const { entry, text } = merge(PROPS, base, base.replace('4.6.0', '4.5.0'), base.replace('4.6.0', '4.6.1').replace('35.0.0', '35.6.5'));
    expect(entry).toEqual({ path: PROPS, status: 'conflict', conflicts: 1 });
    expect(text).toBe(
      props(version('Bogus', '35.6.5'), '<<<<<<< yours', version('NUnit', '4.5.0'), '=======', version('NUnit', '4.6.1'), '>>>>>>> generated', version('RestSharp', '113.0.0')),
    );
  });

  it('takes a version both sides set to the same value once', () => {
    const { entry, text } = merge(PROPS, base, base.replace('4.6.0', '4.6.1'), base.replace('4.6.0', '4.6.1').replace('35.0.0', '35.6.5'));
    expect(entry.status).toBe('merged');
    expect(text).toBe(props(version('Bogus', '35.6.5'), version('NUnit', '4.6.1'), version('RestSharp', '113.0.0')));
  });

  it('never lists a package twice when an option adds one you already have, in any case and place', () => {
    const own = version('dapper', '2.1.66');
    const ours = base.replace(version('RestSharp', '113.0.0'), `${version('RestSharp', '113.0.0')}\n${own}`);
    const add = (v: string) => props(version('Bogus', '35.0.0'), version('Dapper', v), version('NUnit', '4.6.0'), version('RestSharp', '113.0.0'));
    const same = merge(PROPS, base, ours, add('2.1.66'));
    expect(same.entry.status).toBe('merged');
    expect(same.text).toBe(ours);
    const other = merge(PROPS, base, ours, add('2.1.79'));
    expect(other.entry).toEqual({ path: PROPS, status: 'conflict', conflicts: 1 });
    expect(other.text).toContain(`<<<<<<< yours\n${own}\n=======\n${version('Dapper', '2.1.79')}\n>>>>>>> generated`);
  });

  it('removes a package that is no longer generated, unless you changed its version', () => {
    const theirs = props(version('Bogus', '35.0.0'), version('RestSharp', '113.0.0'));
    const mine = version('Humanizer', '3.0.1');
    const kept = merge(PROPS, base, base.replace('  </ItemGroup>', `${mine}\n  </ItemGroup>`), theirs);
    expect(kept.text).toBe(props(version('Bogus', '35.0.0'), version('RestSharp', '113.0.0'), mine));
    const changed = merge(PROPS, base, base.replace('4.6.0', '4.5.0'), theirs);
    expect(changed.entry).toEqual({ path: PROPS, status: 'conflict', conflicts: 1 });
    expect(changed.text).toContain(version('NUnit', '4.5.0'));
  });

  it('a package you removed stays removed; it is a conflict when its version moved', () => {
    const ours = props(version('Bogus', '35.0.0'), version('RestSharp', '113.0.0'));
    const quiet = merge(PROPS, base, ours, base.replace('35.0.0', '35.6.5'));
    expect(quiet.text).toBe(props(version('Bogus', '35.6.5'), version('RestSharp', '113.0.0')));
    const moved = merge(PROPS, base, ours, base.replace('4.6.0', '4.6.1'));
    expect(moved.entry).toEqual({ path: PROPS, status: 'conflict', conflicts: 1 });
    expect(moved.text).toContain(`<<<<<<< yours\n=======\n${version('NUnit', '4.6.1')}\n>>>>>>> generated`);
  });

  it('keeps a comment of yours above a package whose version changes, and moves a generated comment with its package', () => {
    const comment = '    <!-- pinned with the platform team -->';
    const ours = base.replace(version('NUnit', '4.6.0'), `${comment}\n${version('NUnit', '4.6.0')}`);
    const { text } = merge(PROPS, base, ours, base.replace('4.6.0', '4.6.1'));
    expect(text).toBe(props(version('Bogus', '35.0.0'), comment, version('NUnit', '4.6.1'), version('RestSharp', '113.0.0')));

    const pin = ['    <!-- A transitive pin:', '     remove it later. -->', version('Microsoft.Bcl.Cryptography', '10.0.16')];
    const added = merge(PROPS, base, base.replace('113.0.0', '112.0.0'), props(version('Bogus', '35.0.0'), ...pin, version('NUnit', '4.6.0'), version('RestSharp', '113.0.0')));
    expect(added.text).toBe(props(version('Bogus', '35.0.0'), ...pin, version('NUnit', '4.6.0'), version('RestSharp', '112.0.0')));
  });

  it('keeps CRLF line ends and a BOM', () => {
    const ours = `\uFEFF${base.replace(version('NUnit', '4.6.0'), `${version('Humanizer', '3.0.1')}\n${version('NUnit', '4.6.0')}`).replace(/\n/g, '\r\n')}`;
    const { text } = merge(PROPS, base, ours, base.replace('4.6.0', '4.6.1'));
    expect(text!.startsWith('\uFEFF')).toBe(true);
    expect(text!.match(/(?<!\r)\n/g)).toBeNull();
    expect(text).toContain(version('Humanizer', '3.0.1'));
  });

  it('keeps your packages with their neighbour when the lines around the group change', () => {
    // The real change from catalog 2026.12.2 on: a new group directly above the packages.
    const old = csproj([], reference('Bogus'), reference('NUnit'));
    const group = ['    <FrameworkReference Include="Microsoft.AspNetCore.App" />', '  </ItemGroup>', '  <ItemGroup>'];
    const comment = '    <!-- ours -->';
    const ours = csproj([], comment, reference('Humanizer'), reference('Polly'), reference('Bogus'), reference('NUnit'), reference('Scriban'));
    const { entry, text } = merge(CSPROJ, old, ours, csproj(['  <!-- end -->'], ...group, reference('Bogus'), reference('NUnit')));
    expect(entry).toEqual({ path: CSPROJ, status: 'merged' });
    expect(text).toBe(
      csproj(['  <!-- end -->'], ...group, comment, reference('Humanizer'), reference('Polly'), reference('Bogus'), reference('NUnit'), reference('Scriban')),
    );
  });

  it('keeps a group of your own as it is', () => {
    const old = csproj([], reference('Bogus'));
    const mine = ['  <ItemGroup Condition="$(CI) == true">', reference('Humanizer'), '  </ItemGroup>'];
    const { entry, text } = merge(CSPROJ, old, csproj(mine, reference('Bogus')), csproj([], '    <Using Include="NUnit.Framework" />', reference('Bogus')));
    expect(entry).toEqual({ path: CSPROJ, status: 'merged' });
    expect(text).toBe(csproj(mine, '    <Using Include="NUnit.Framework" />', reference('Bogus')));
  });

  it('merges a project file whose other lines change too', () => {
    const old = csproj([], reference('Bogus'), reference('NUnit'));
    const ours = csproj([], reference('Bogus'), reference('Humanizer'), reference('NUnit'));
    const using = ['  <ItemGroup>', '    <Using Include="NUnit.Framework" />', '  </ItemGroup>'];
    const { entry, text } = merge(CSPROJ, old, ours, csproj(using, reference('Bogus'), reference('Dapper'), reference('NUnit')));
    expect(entry).toEqual({ path: CSPROJ, status: 'merged' });
    expect(text).toBe(csproj(using, reference('Bogus'), reference('Dapper'), reference('Humanizer'), reference('NUnit')));
  });

  it('falls back to the line merge for package elements it cannot read', () => {
    const conditional = ['    <PackageVersion Include="NUnit" Version="4.6.0" Condition="a" />', '    <PackageVersion Include="NUnit" Version="4.5.0" Condition="b" />'];
    const ours = props(version('Bogus', '35.0.0'), ...conditional, version('RestSharp', '113.0.0'));
    const { entry, text } = merge(PROPS, base, ours, base.replace('4.6.0', '4.6.1'));
    expect(entry.status).toBe('conflict');
    for (const line of conditional) expect(text).toContain(line);

    const long = '    <PackageVersion Include="NUnit">\n      <Version>4.5.0</Version>\n    </PackageVersion>';
    const element = merge(PROPS, base, base.replace(version('NUnit', '4.6.0'), long), base.replace('4.6.0', '4.6.1'));
    expect(element.entry.status).toBe('conflict');
    expect(element.text).toContain(long);
  });

  describe('a new package next to one you moved under a condition', () => {
    const marked = (line: string) => `<<<<<<< yours\n=======\n${line}\n>>>>>>> generated`;
    const moved = (open: string[], close: string[], line: string, ...rest: string[]) =>
      ['<Project>', '  <ItemGroup>', ...rest, '  </ItemGroup>', ...open, line, ...close, '</Project>', ''].join('\n');
    const forms: [string, string[], string[]][] = [
      ['an ItemGroup', [`  <ItemGroup Condition="'$(CI)' == 'true'">`], ['  </ItemGroup>']],
      ['an ItemGroup on two lines', ['  <ItemGroup', `      Condition="'$(CI)' == 'true'">`], ['  </ItemGroup>']],
      ['a When', ['  <Choose>', `    <When Condition="'$(CI)' == 'true'">`, '  <ItemGroup>'], ['  </ItemGroup>', '    </When>', '  </Choose>']],
    ];
    for (const [name, open, close] of forms) {
      for (const [path, line] of [[CSPROJ, reference], [PROPS, (id: string) => version(id, '1.0.0')]] as const) {
        const [bogus, dapper, nunit] = [line('Bogus'), line('Dapper'), line('NUnit')];
        const plain = (...lines: string[]) => ['<Project>', '  <ItemGroup>', ...lines, '  </ItemGroup>', '</Project>', ''].join('\n');
        it(`goes to the unconditional group: ${name}, ${path}`, () => {
          const { entry, text } = merge(path, plain(bogus, nunit), moved(open, close, bogus, nunit), plain(bogus, dapper, nunit));
          expect(entry.status).toBe('merged');
          expect(text).toBe(moved(open, close, bogus, dapper, nunit));
        });
        it(`is a conflict without an unconditional neighbour: ${name}, ${path}`, () => {
          const { entry, text } = merge(path, plain(bogus), moved(open, close, bogus), plain(bogus, dapper));
          expect(entry.status).toBe('conflict');
          expect(text).toContain(dapper);
          expect(text).toContain('>>>>>>> generated');
        });
      }
    }

    it('is a conflict when you gave the whole group a condition', () => {
      const ours = base.replace('  <ItemGroup>', `  <ItemGroup Condition="'$(X)' == ''">`);
      const theirs = props(version('Bogus', '35.0.0'), version('Dapper', '2.1.79'), version('NUnit', '4.6.0'), version('RestSharp', '113.0.0'));
      const { entry, text } = merge(PROPS, base, ours, theirs);
      expect(entry).toEqual({ path: PROPS, status: 'conflict', conflicts: 1 });
      expect(text).toContain(marked(version('Dapper', '2.1.79')));
    });
  });

  it('is a conflict, never a silent second entry, when you have the new package in a form it cannot merge', () => {
    const line = version('NUnit.Analyzers', '4.16.0');
    const theirs = props(version('Bogus', '35.0.0'), version('NUnit', '4.6.0'), line, version('RestSharp', '113.0.0'));
    const forms = [
      ['    <PackageVersion Include="NUnit.Analyzers" Version="4.1.0">', '    </PackageVersion>'],
      ['    <PackageVersion Include="nunit.analyzers" Version="4.16.0" /> <!-- mine -->'],
      ['    <PackageVersion', '        Include="NUnit.Analyzers" Version="4.1.0" />'],
      ['    <PackageVersion Include="Humanizer;NUnit.Analyzers" Version="4.1.0" />'],
      ['    <GlobalPackageReference Include="NUnit.Analyzers" Version="4.1.0" />'],
    ];
    for (const own of forms) {
      const { entry, text } = merge(PROPS, base, base.replace('  </ItemGroup>', `${own.join('\n')}\n  </ItemGroup>`), theirs);
      expect(entry, own.join()).toEqual({ path: PROPS, status: 'conflict', conflicts: 1 });
      expect(text, own.join()).toContain(line);
      expect(text, own.join()).toContain(own.join('\n'));
    }
  });

  it('is a conflict when you have the new package only under a condition, and your line stays', () => {
    const plain = (line: (id: string) => string, ...ids: string[]) => ['<Project>', '  <ItemGroup>', ...ids.map(line), '  </ItemGroup>', '</Project>', ''].join('\n');
    const one = (id: string) => version(id, '1.0.0');
    const wraps: [string, string, (id: string) => string, string, string][] = [
      ['a condition', CSPROJ, reference, `  <ItemGroup Condition="'$(CI)' == 'true'">`, '  </ItemGroup>'],
      ['a target', CSPROJ, reference, '  <Target Name="T">\n  <ItemGroup>', '  </ItemGroup>\n  </Target>'],
      ['a .NET version', PROPS, one, `  <ItemGroup Condition="'$(TargetFramework)' == 'net11.0'">`, '  </ItemGroup>'],
    ];
    for (const [name, path, line, open, close] of wraps) {
      const own = `${open}\n${line('Dapper')}\n${close}\n</Project>`;
      const ours = plain(line, 'Bogus', 'NUnit').replace('</Project>', own);
      const { entry, text } = merge(path, plain(line, 'Bogus', 'NUnit'), ours, plain(line, 'Bogus', 'Dapper', 'NUnit'));
      expect(entry, name).toEqual({ path, status: 'conflict', conflicts: 1 });
      expect(text, name).toBe(ours.replace(line('Bogus'), `${line('Bogus')}\n<<<<<<< yours\n=======\n${line('Dapper')}\n>>>>>>> generated`));
    }
  });

  it('is a conflict when you gave the group a condition and added the package there', () => {
    const plain = (...ids: string[]) => csproj([], ...ids.map(reference));
    const ours = plain('Bogus', 'Dapper', 'NUnit').replace('  <ItemGroup>', `  <ItemGroup Condition="'$(CI)' == 'true'">`);
    const { entry, text } = merge(CSPROJ, plain('Bogus', 'NUnit'), ours, plain('Bogus', 'Dapper', 'NUnit'));
    expect(entry).toEqual({ path: CSPROJ, status: 'conflict', conflicts: 1 });
    expect(text).toBe(ours.replace(reference('Dapper'), `${reference('Dapper')}\n<<<<<<< yours\n=======\n${reference('Dapper')}\n>>>>>>> generated`));
  });

  it('marks the generated line, not yours, when you have the package per .NET version', () => {
    const line = version('Humanizer', '3.0.1');
    const group = (tfm: string) => `  <ItemGroup Condition="'$(TargetFramework)' == '${tfm}'">\n${line}\n  </ItemGroup>`;
    const ours = base.replace('</Project>', `${group('net10.0')}\n${group('net11.0')}\n</Project>`);
    const theirs = props(version('Bogus', '35.0.0'), line, version('NUnit', '4.6.0'), version('RestSharp', '113.0.0'));
    const { entry, text } = merge(PROPS, base, ours, theirs);
    expect(entry).toEqual({ path: PROPS, status: 'conflict', conflicts: 1 });
    expect(text).toBe(ours.replace(version('Bogus', '35.0.0'), `${version('Bogus', '35.0.0')}\n<<<<<<< yours\n=======\n${line}\n>>>>>>> generated`));
  });

  it('is a conflict when a package you wrote in another form is no longer generated', () => {
    const forms = [
      ['    <PackageVersion', '        Include="NUnit" Version="4.6.0" />'],
      ['    <PackageVersion Include="NUnit" Version="4.6.0" /> <!-- mine -->'],
      ['    <PackageVersion Include="NUnit" Version="4.6.0">', '    </PackageVersion>'],
    ];
    const theirs = props(version('Bogus', '35.0.0'), version('RestSharp', '113.0.0'));
    for (const own of forms) {
      for (const ours of [base.replace(version('NUnit', '4.6.0'), own.join('\n')), props(version('Bogus', '35.0.0'), version('RestSharp', '113.0.0'), ...own)]) {
        const { entry, text } = merge(PROPS, base, ours, theirs);
        expect(entry.status, ours).toBe('conflict');
        expect(text, ours).toContain(`<<<<<<< yours\n${own.join('\n')}\n=======\n`);
      }
    }
  });

  it('leaves versions of yours per .NET version alone', () => {
    const group = (tfm: string, v: string) => `  <ItemGroup Condition="'$(TargetFramework)' == '${tfm}'">\n${version('Humanizer', v)}\n  </ItemGroup>`;
    const ours = base.replace('</Project>', `${group('net10.0', '2.14.1')}\n${group('net11.0', '3.0.1')}\n</Project>`);
    const { entry, text } = merge(PROPS, base, ours, base.replace('4.6.0', '4.6.1'));
    expect(entry.status).toBe('merged');
    expect(text).toBe(ours.replace('4.6.0', '4.6.1'));
  });

  it('merges other files by lines as before', () => {
    const { entry } = merge('other.xml', base, base.replace('4.6.0', '4.5.0'), base.replace('35.0.0', '35.6.5'));
    expect(entry).toEqual({ path: 'other.xml', status: 'conflict', conflicts: 1 });
  });
});
