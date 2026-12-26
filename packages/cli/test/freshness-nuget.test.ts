import { afterEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import type { Option } from '@fb/engine';
import { applyReport, templateNotes } from '../src/freshness/apply.ts';
import { catalogDotnetMajors, checkFreshness, optionsWith } from '../src/freshness/check.ts';
import type { GroupResult } from '../src/freshness/check.ts';
import { freshnessEntry } from '../src/freshness/command.ts';
import { compareNugetVersions, isNugetPreRelease, nearestFramework, normalizeNugetVersion, rangeMinimum } from '../src/freshness/nuget-version.ts';
import { httpNugetClient, MAX_NUPKG_BYTES, NugetNotFoundError, NupkgUnreadableError, nuspecGithubRepo } from '../src/freshness/nuget.ts';
import { openNupkg } from '../src/freshness/nupkg.ts';
import { renderMarkdown, summaryCounts } from '../src/freshness/report.ts';
import { collectTargets, groupTargets, packageRegistryOf } from '../src/freshness/targets.ts';
import type { CatalogFile } from '../src/freshness/targets.ts';
import { LICENCE_FILES, licenceTextSha256, NATIVE_FILES, RESTRICTIVE_LICENCE_OPTIONS } from '../src/nuget-licence.ts';
import { fakeClient } from './freshness-fake.ts';
import { fakeNuget } from './nuget-fake.ts';
import { hangOnce } from './timeout-fake.ts';
import { zipOf } from './zip-fake.ts';

const TODAY = '2026-12-26';
const OLD = '2026-11-01';
const NEW = '2026-12-25';

function option(id: string, versions: string, extra = ''): CatalogFile {
  const text = `id: ${id}\nstep: x\nstatus: active\nverifiedAt: "2026-12-01"\n${extra}versions:\n${versions}`;
  return { path: `options/${id}.yaml`, text, option: parse(text) as Option };
}

const pkg = (id: string, version: string, name = id, extra = ''): CatalogFile =>
  option(id.toLowerCase(), `  - label: current\n    version: ${version}\n    artifacts: []\n    nuget:\n      - id: ${name}\n        version: ${version}\n`, extra);

/** The build options of the C# catalog: .NET 10 and .NET 11. */
const DOTNET = ['10', '11'].map((v): CatalogFile => {
  const text = `id: dotnet-${v}\nstep: build\nstatus: active\nverifiedAt: "2026-12-01"\nversions:\n  - label: current\n    version: "${v}"\n    artifacts: []\n`;
  return { path: `options/build/dotnet-${v}.yaml`, text, option: parse(text) as Option };
});

function groupOf(groups: GroupResult[], name: string): GroupResult {
  const found = groups.find((g) => g.coordinates.includes(name));
  if (found === undefined) throw new Error(`no group for ${name}`);
  return found;
}

const run = (files: CatalogFile[], nuget: ReturnType<typeof fakeNuget>) =>
  checkFreshness([...DOTNET, ...files], fakeClient({}), { today: TODAY, minAgeDays: 3, nuget, packageRegistry: 'nuget' });

describe('NuGet versions and frameworks (plan 10i)', () => {
  it('orders versions of three and four numbers and SemVer pre-releases, and normalises them', () => {
    const sorted = ['5.2.0', '5.2.0-beta.2', '5.2.0-beta.10', '5.2.0-BETA.1', '5.2.0.1603', '10.0.0', '5.2.0-rc'];
    expect([...sorted].reverse().sort(compareNugetVersions)).toEqual(['5.2.0-BETA.1', '5.2.0-beta.2', '5.2.0-beta.10', '5.2.0-rc', '5.2.0', '5.2.0.1603', '10.0.0']);
    expect(compareNugetVersions('4.2', '4.2.0.0')).toBe(0);
    expect(['4.2', '1.0.0.0', '6.0.3+sha.1', '01.2.3', '1.0.0-RC1+x'].map(normalizeNugetVersion)).toEqual(['4.2.0', '1.0.0', '6.0.3', '1.2.3', '1.0.0-RC1']);
    expect(['1.0.0', '1.0.0-a', 'latest'].map(isNugetPreRelease)).toEqual([false, true, true]);
  });

  it('takes the lowest version of a dependency range', () => {
    expect(['[2.16.0, )', '[1.2.3]', '2.0', '(1.0, 2.0]', '(, 2.0]', ''].map(rangeMinimum)).toEqual(['2.16.0', '1.2.3', '2.0.0', undefined, undefined, undefined]);
  });

  it('finds the dependency group a net10.0 project uses', () => {
    expect(nearestFramework(['net8.0', 'net9.0', 'net11.0', '.NETStandard2.0'], 10)).toBe('net9.0');
    expect(nearestFramework(['.NETFramework4.6.2', '.NETStandard2.0', '.NETStandard2.1'], 10)).toBe('.NETStandard2.1');
    expect(nearestFramework(['.NETCoreApp3.1', '.NETStandard2.0'], 10)).toBe('.NETCoreApp3.1');
    expect(nearestFramework(['net11.0', '.NETFramework4.6.2', 'net8.0-windows7.0'], 10)).toBeUndefined();
    expect(nearestFramework([''], 10)).toBe('');
  });
});

describe('NuGet targets (plan 10i)', () => {
  it('derives the registry from the catalog language and groups ids without case', () => {
    expect(packageRegistryOf('csharp')).toBe('nuget');
    const { targets, unchecked } = collectTargets([...DOTNET, pkg('NUnit', '4.6.1'), pkg('other', '4.6.1', 'nunit')], 'nuget');
    expect(unchecked.map((u) => `${u.optionId} ${u.reason}`)).toEqual(['dotnet-10 no-artifacts', 'dotnet-11 no-artifacts']);
    const { groups } = groupTargets(targets);
    expect(groups.map((g) => [g.registry, g.coordinates, g.targets.map((t) => t.optionId)])).toEqual([['nuget', ['NUnit'], ['nunit', 'nunit', 'other', 'other']]]);
    expect(groups[0]!.targets[1]!.path).toEqual(['versions', 0, 'nuget', 0, 'version']);
    expect(catalogDotnetMajors(DOTNET)).toEqual([10, 11]);
  });
});

describe('checkFreshness on nuget.org (plan 10i)', () => {
  it('bumps to the newest listed, not deprecated release on the line and names a newer line', async () => {
    const nuget = fakeNuget({
      Lib: {
        releases: {
          '1.0.0': OLD,
          '1.1.0': OLD,
          '1.2.0': { date: OLD, unlisted: true },
          '1.3.0': { date: OLD, deprecated: { reasons: ['CriticalBugs'] } },
          '1.4.0-rc.1': OLD,
          '2.0.0': OLD,
          '3.0.0-beta': OLD,
        },
      },
    });
    const report = await run([pkg('Lib', '1.0.0')], nuget);
    expect(report.registries).toEqual(['nuget']);
    expect(report.targetFrameworks).toEqual(['net10.0', 'net11.0']);
    expect(groupOf(report.groups, 'Lib')).toMatchObject({ status: 'bump', registry: 'nuget', proposed: '1.1.0', proposedReleasedAt: OLD, newLine: '2.0.0' });
  });

  it('keeps the version lines of two variants of one package (10 and 11) and holds back a young release', async () => {
    const both = option(
      'ef',
      ['10.0.1', '11.0.0']
        .map((v, i) => `  - label: ${i === 0 ? 'previous' : 'current'}\n    version: ${v}\n    artifacts: []\n    nuget:\n      - id: Ef\n        version: ${v}\n`)
        .join(''),
    );
    const nuget = fakeNuget({ Ef: { releases: { '10.0.1': OLD, '10.0.2': OLD, '11.0.0': OLD, '11.0.1': NEW } } });
    const { groups } = await run([both], nuget);
    expect(groups.map((g) => [g.version, g.status, g.proposed, g.newLine])).toEqual([
      ['10.0.1', 'bump', '10.0.2', undefined],
      ['11.0.0', 'held-back', undefined, undefined],
    ]);
    expect(groups[1]!.heldBack).toEqual([{ version: '11.0.1', releasedAt: NEW }]);
  });

  it('holds a release that drops a target framework of the catalog and takes the newest one that keeps it', async () => {
    const nuget = fakeNuget({
      Lib: {
        releases: {
          '1.0.0': { date: OLD, frameworks: ['net8.0'] },
          '1.1.0': { date: OLD, frameworks: ['.NETStandard2.0'] },
          '1.2.0': { date: OLD, frameworks: ['net11.0'] },
        },
      },
      Only11: { releases: { '1.0.0': OLD, '1.1.0': { date: OLD, frameworks: ['net11.0'] } } },
      Unknown: { releases: { '1.0.0': OLD, '1.1.0': { date: OLD, frameworks: [] } } },
    });
    const { groups } = await run([pkg('Lib', '1.0.0'), pkg('Only11', '1.0.0'), pkg('Unknown', '1.0.0')], nuget);
    expect(groupOf(groups, 'Lib')).toMatchObject({ status: 'bump', proposed: '1.1.0', targetFrameworks: [{ version: '1.2.0', frameworks: ['net11.0'], drops: ['net10.0'] }] });
    expect(groupOf(groups, 'Only11')).toMatchObject({ status: 'target-frameworks' });
    expect(groupOf(groups, 'Unknown')).toMatchObject({ status: 'bump', proposed: '1.1.0' });
  });

  it('turns an unknown package and a failing nuget.org into errors', async () => {
    const { groups } = await run([pkg('Ghost', '1.0.0'), pkg('Down', '1.0.0')], fakeNuget({ Down: new Error('HTTP 503') }));
    expect(groupOf(groups, 'Ghost').errors.join()).toContain('NuGet package Ghost was not found');
    expect(groupOf(groups, 'Down')).toMatchObject({ status: 'error', errors: ['Down: HTTP 503'] });
  });

  it('applies a bump to the package and the display version, and names nuget.org in the changelog and the report', async () => {
    const files = [pkg('Lib', '1.0.0')];
    const report = await run(files, fakeNuget({ Lib: { releases: { '1.0.0': OLD, '1.1.0': OLD } } }));
    expect(applyReport([...DOTNET, ...files], report).map((f) => f.text.match(/1\.1\.0/g)?.length)).toEqual([2]);
    expect(freshnessEntry(report, TODAY).summary).toEqual({ en: 'Freshness bot: 1 version bump(s) from nuget.org.', uk: 'Бот свіжості: оновлено версій із nuget.org: 1.' });
    expect(templateNotes([{ path: 'templates/csharp/x.hbs', text: 'lib 1.0.0\n' }], report)).toHaveLength(1);
    const markdown = renderMarkdown({ ...report, catalogVersion: '2026.12.11', applied: false, changedFiles: [], reviewNotes: [] });
    expect(markdown).toContain('the target frameworks of the catalog kept: net10.0, net11.0');
    expect(markdown).not.toMatch(/npm registry|PyPI|engines|Requires-Python/);
  });
});

describe('the licence gate (plan 10i, R-C23)', () => {
  const restore: (() => void)[] = [];
  afterEach(() => restore.splice(0).forEach((f) => f()));
  /** Adds an entry to one of the shared rule lists for one test. */
  function rule<T>(rules: Record<string, T>, id: string, value: T): void {
    restore.push(() => void delete rules[id]);
    rules[id] = value;
  }
  const COMMERCIAL = '<license type="expression">LicenseRef-Commercial</license>';

  it('never proposes a version whose licence is not allowed, and says that the package needs a replacement', async () => {
    const nuget = fakeNuget({
      Gone: { releases: { '1.0.0': OLD, '1.1.0': { date: OLD, licence: COMMERCIAL } } },
      Later: { releases: { '1.0.0': OLD, '1.1.0': OLD, '1.2.0': { date: OLD, licence: COMMERCIAL }, '2.0.0': { date: OLD, licence: COMMERCIAL } } },
    });
    const files = [pkg('Gone', '1.0.0'), pkg('Later', '1.0.0')];
    const report = await run(files, nuget);
    const gone = groupOf(report.groups, 'Gone');
    expect(gone.status).toBe('licence');
    expect(gone.proposed).toBeUndefined();
    expect(gone.licence).toEqual([{ version: '1.1.0', licence: 'LicenseRef-Commercial', problem: 'Gone 1.1.0: licence LicenseRef-Commercial is not an allowed OSI licence' }]);
    const later = groupOf(report.groups, 'Later');
    expect(later).toMatchObject({ status: 'bump', proposed: '1.1.0' });
    // A newer line with such a licence is no available line but a finding.
    expect(later.newLine).toBeUndefined();
    expect(later.licence!.map((l) => [l.version, l.newLine])).toEqual([['1.2.0', undefined], ['2.0.0', true]]);
    expect(applyReport(files, report).map((f) => f.path)).toEqual(['options/later.yaml']);
    expect(summaryCounts(report)).toMatchObject({ bump: 1, licence: 2 });
    const markdown = renderMarkdown({ ...report, catalogVersion: '2026.12.11', applied: false, changedFiles: [], reviewNotes: [] });
    expect(markdown).toContain('## Licence not allowed: needs a replacement / потребує заміни (R-C23, never applied)');
    expect(markdown).toContain('| `Gone` | 1.0.0 | 1.1.0 | LicenseRef-Commercial | Gone 1.1.0: licence LicenseRef-Commercial is not an allowed OSI licence | gone |');
    expect(markdown).toContain('| `Later` | 1.0.0 | 2.0.0 (new line) |');
  });

  it('reads the archive only for a licence text and allows only the known hash of the id', async () => {
    const TEXT = 'The licence of the test';
    rule(LICENCE_FILES, 'withfile', { [licenceTextSha256(TEXT)]: 'MIT' });
    const licence = '<license type="file">docs\\LICENSE.txt</license>';
    const nuget = fakeNuget({
      WithFile: {
        releases: {
          '1.0.0': OLD,
          '1.1.0': { date: OLD, licence, files: { 'docs\\LICENSE.txt': `${TEXT}\r\n` } },
          '1.2.0': { date: OLD, licence, files: { 'docs\\LICENSE.txt': 'a new text' } },
          '1.3.0': { date: OLD, licence, files: new NupkgUnreadableError('the body is larger than allowed') },
        },
      },
      Plain: { releases: { '1.0.0': OLD, '1.1.0': OLD } },
    });
    const { groups } = await run([pkg('WithFile', '1.0.0'), pkg('Plain', '1.0.0')], nuget);
    const found = groupOf(groups, 'WithFile');
    expect(found).toMatchObject({ status: 'bump', proposed: '1.1.0' });
    expect(found.licence!.map((l) => l.problem)).toEqual([
      'WithFile 1.3.0: the body is larger than allowed',
      expect.stringMatching(/^WithFile 1\.2\.0: licence file docs\\LICENSE\.txt \(SHA-256 [0-9a-f]{64}\) is not in the allow-list$/),
    ]);
    expect(nuget.calls.filter((c) => c.startsWith('archive'))).toEqual(['archive WithFile 1.3.0', 'archive WithFile 1.2.0', 'archive WithFile 1.1.0']);
  });

  it('a network failure of the gate is an error of the package, never an allowed licence', async () => {
    const nuget = fakeNuget({ Lib: { releases: { '1.0.0': OLD, '1.1.0': { date: OLD, licence: '<license type="file">L</license>', files: new Error('HTTP 503') } } } });
    expect(groupOf((await run([pkg('Lib', '1.0.0')], nuget)).groups, 'Lib')).toMatchObject({ status: 'error', errors: ['HTTP 503'] });
  });

  it('holds a native package until its new binaries are reviewed, without downloading them', async () => {
    rule(NATIVE_FILES, 'nativelib', { version: '1.0.0', files: ['runtimes/linux-x64/native/a.so'] });
    const nuget = fakeNuget({
      NativeLib: { releases: { '1.0.0': OLD, '1.1.0': OLD } },
      User: { releases: { '1.0.0': OLD, '1.1.0': { date: OLD, dependencies: { NativeLib: '[1.1.0, )', Other: '[9.0.0, )' } } } },
      Same: { releases: { '1.0.0': OLD, '1.1.0': { date: OLD, dependencies: { nativelib: '[1.0.0, )' } } } },
    });
    const native = fakeNuget({ NativeLib: { releases: { '1.0.0': { date: OLD, files: { 'runtimes/linux-x64/native/a.so': '' } } } } });
    const { groups } = await run([pkg('NativeLib', '1.0.0'), pkg('User', '1.0.0')], nuget);
    expect(groupOf(groups, 'NativeLib').licence![0]!.problem).toBe('NativeLib 1.1.0: native files not reviewed (NATIVE_FILES covers 1.0.0 only)');
    expect(groupOf(groups, 'User').licence![0]!.problem).toBe(
      'User 1.1.0 depends on a package that is not allowed: NativeLib 1.1.0: native files not reviewed (NATIVE_FILES covers 1.0.0 only)',
    );
    expect(nuget.calls.filter((c) => c.startsWith('archive'))).toEqual([]);
    // The reviewed version passes when its files are the reviewed ones.
    const same = { ...nuget, archive: native.archive };
    expect(groupOf((await run([pkg('Same', '1.0.0')], same)).groups, 'Same')).toMatchObject({ status: 'bump', proposed: '1.1.0' });
  });

  it('refuses a new version that brings a denied package, whatever its range', async () => {
    const nuget = fakeNuget({ User: { releases: { '1.0.0': OLD, '1.1.0': { date: OLD, dependencies: { moq: '(, 5.0]' } } } } });
    const { groups } = await run([pkg('User', '1.0.0')], nuget);
    expect(groupOf(groups, 'User').licence![0]!.problem).toMatch(/^User 1\.1\.0 depends on a package that is not allowed: moq is denied: /);
  });

  it('allows a restrictive licence only for its own option and the hidden options that come with it', async () => {
    const TEXT = 'Free, not OSI';
    rule(LICENCE_FILES, 'driver', { [licenceTextSha256(TEXT)]: 'LicenseRef-Driver' });
    rule(RESTRICTIVE_LICENCE_OPTIONS, 'driver', 'vendor');
    const release = { date: OLD, licence: '<license type="file">L</license>', files: { L: TEXT } };
    const nuget = fakeNuget({
      Driver: { releases: { '1.0.0': release, '1.1.0': release } },
      Adapter: { releases: { '1.0.0': OLD, '1.1.0': { date: OLD, dependencies: { Driver: '[1.1.0, )' } } } },
    });
    const vendor = option('vendor', '  - label: current\n    version: 1.0.0\n    artifacts: []\n    nuget:\n      - id: Driver\n        version: 1.0.0\n');
    const orm = option('orm', '  - label: current\n    version: n/a\n    artifacts: []\n', 'autoInclude:\n  - option: hidden-adapter\n    ifSelected: [vendor]\n');
    const adapter = (id: string, status: string): CatalogFile => {
      const file = pkg(id, '1.0.0', 'Adapter');
      return { ...file, option: { ...file.option, status: status as Option['status'] } };
    };
    const allowed = await run([vendor, orm, adapter('hidden-adapter', 'hidden')], nuget);
    expect(allowed.groups.map((g) => [g.coordinates[0], g.status])).toEqual([['Adapter', 'bump'], ['Driver', 'bump']]);
    const visible = await run([vendor, orm, adapter('adapter', 'active')], nuget);
    expect(groupOf(visible.groups, 'Adapter').licence![0]!.problem).toContain('LicenseRef-Driver is allowed only with the restrictive option vendor, which is not chosen');
    expect([...optionsWith([vendor, orm, adapter('hidden-adapter', 'hidden')], 'hidden-adapter')].sort()).toEqual(['hidden-adapter', 'orm', 'vendor']);
  });
});

describe('openNupkg (plan 10i)', () => {
  it('reads stored and deflated entries by their exact name and lists the native files', () => {
    for (const store of [true, false]) {
      const archive = openNupkg(zipOf([['docs/LICENSE.txt', 'MIT'], ['my%20licence.txt', 'x'], ['runtimes/win-x64/native/a.dll', ''], ['runtimes/win-x64/lib/b.dll', '']], { store }));
      expect(archive.readText('docs\\LICENSE.txt')).toBe('MIT');
      expect(archive.readText('my licence.txt')).toBe('x');
      expect(archive.readText('LICENSE.txt')).toBeUndefined();
      expect(archive.readText('../docs/LICENSE.txt')).toBeUndefined();
      expect(archive.nativeFiles()).toEqual(['runtimes/win-x64/native/a.dll']);
    }
  });

  it('fails closed on broken archives, doubled names, a wrong size or checksum and a text that inflates without end', () => {
    expect(() => openNupkg(new Uint8Array(10))).toThrow('no end of central directory');
    expect(() => openNupkg(zipOf([['LICENSE', 'a'], ['license', 'b']]))).toThrow('two entries named license');
    expect(() => openNupkg(zipOf([['L', 'text']], { badCrc: true })).readText('L')).toThrow('does not match its checksum');
    expect(() => openNupkg(zipOf([['L', 'text']], { claimSize: 3 })).readText('L')).toThrow('does not match its checksum');
    // 8 MiB of zeros that claim to be 10 bytes.
    expect(() => openNupkg(zipOf([['L', '\0'.repeat(8 * 1024 * 1024)]], { claimSize: 10 })).readText('L')).toThrow(/cannot be read: L: /);
    expect(() => openNupkg(zipOf([['L', 'x'.repeat(3 * 1024 * 1024)]])).readText('L')).toThrow('larger than');
    const cut = zipOf([['L', 'text']]).slice();
    cut[cut.length - 6] = 0xff;
    expect(() => openNupkg(cut)).toThrow('a broken central directory');
  });
});

describe('httpNugetClient (plan 10i)', () => {
  type Answer = { status: number; body?: unknown; bytes?: Uint8Array; headers?: Record<string, string> };
  const INDEX = {
    resources: [
      { '@id': 'https://api.nuget.org/v3/registration5-gz-semver2/', '@type': 'RegistrationsBaseUrl/3.6.0' },
      { '@id': 'https://api.nuget.org/v3-flatcontainer/', '@type': 'PackageBaseAddress/3.0.0' },
      { '@id': 'https://search-a.nuget.org/query', '@type': 'SearchQueryService/3.5.0' },
      { '@id': 'https://search-b.nuget.org/query', '@type': 'SearchQueryService/3.5.0' },
    ],
  };
  const REG = 'https://api.nuget.org/v3/registration5-gz-semver2';
  const FLAT = 'https://api.nuget.org/v3-flatcontainer';

  function fakeFetch(routes: Record<string, Answer | Answer[]>, index: unknown = INDEX) {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const all: Record<string, Answer | Answer[]> = { 'https://api.nuget.org/v3/index.json': { status: 200, body: index }, ...routes };
    const fetchImpl = (async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      const route = all[url];
      const answer = Array.isArray(route) ? (route.shift() ?? { status: 500 }) : (route ?? { status: 404 });
      const body = answer.bytes === undefined ? (answer.body === undefined ? null : typeof answer.body === 'string' ? answer.body : JSON.stringify(answer.body)) : Buffer.from(answer.bytes);
      return new Response(body, { status: answer.status, headers: answer.headers ?? {} });
    }) as typeof fetch;
    return { client: httpNugetClient({ fetch: fetchImpl, retryDelayMs: 0 }), calls };
  }

  const leaf = (version: string, extra: Record<string, unknown> = {}) => ({ catalogEntry: { version, listed: true, published: '2026-11-01T10:00:00Z', ...extra } });

  it('reads inline and linked pages, unlisted and deprecated releases and the dependency groups', async () => {
    const page = `${REG}/acme.lib/page/2.json`;
    const { client, calls } = fakeFetch({
      [`${REG}/acme.lib/index.json`]: {
        status: 200,
        body: {
          items: [
            { '@id': 'inline', items: [leaf('1.0.0+sha', { dependencyGroups: [{ targetFramework: 'net10.0', dependencies: [{ id: 'Dep', range: '[1.0.0, )' }] }, {}] }), leaf('0.9.0', { listed: false, published: '1900-01-01T00:00:00Z' })] },
            { '@id': page },
          ],
        },
      },
      [page]: { status: 200, body: { items: [leaf('1.1.0', { deprecation: { reasons: ['Legacy'], message: 'old', alternatePackage: { id: 'Acme.New', range: '*' } } })] } },
    });
    const info = await client.package('Acme.Lib');
    expect(info.releases).toEqual([
      { version: '0.9.0', listed: false, groups: [] },
      {
        version: '1.0.0',
        listed: true,
        publishedAt: '2026-11-01',
        groups: [{ framework: 'net10.0', dependencies: [{ id: 'Dep', range: '[1.0.0, )' }] }, { framework: '', dependencies: [] }],
      },
      { version: '1.1.0', listed: true, publishedAt: '2026-11-01', deprecation: { reasons: ['Legacy'], message: 'old', alternate: 'Acme.New' }, groups: [] },
    ]);
    await client.package('acme.lib');
    expect(calls).toHaveLength(3);
    expect(calls.every((c) => c.init?.redirect === 'error' && !('x-nuget-apikey' in (c.init.headers as object)))).toBe(true);
    await expect(client.package('Ghost')).rejects.toBeInstanceOf(NugetNotFoundError);
  });

  it('asks only nuget.org, whatever an answer or the catalog names', async () => {
    const evil = (id: string) => fakeFetch({ [`${REG}/lib/index.json`]: { status: 200, body: { items: [{ '@id': id }] } } });
    for (const url of ['https://evil.example/page.json', 'http://api.nuget.org/x', 'https://api.nuget.org.evil.example/x', 'https://api.nuget.org:8443/x', 'https://a@api.nuget.org/x', 'https://azuresearch-usnc.nuget.org/x']) {
      const { client, calls } = evil(url);
      await expect(client.package('Lib'), url).rejects.toThrow('an address that is not its own');
      expect(calls.map((c) => new URL(c.url).hostname)).toEqual(['api.nuget.org', 'api.nuget.org']);
    }
    const index = { resources: INDEX.resources.map((r) => (r['@type'].startsWith('Search') ? { ...r, '@id': 'https://nuget.org.evil.example/query' } : r)) };
    await expect(fakeFetch({}, index).client.totalDownloads(['Lib'])).rejects.toThrow('an address that is not its own');
    const { client, calls } = fakeFetch({});
    await expect(client.package('../../x')).rejects.toThrow('is not a NuGet package id');
    await expect(client.nuspec('Lib', '1.0.0/../x')).rejects.toThrow('is not a NuGet version');
    expect(calls.map((c) => c.url)).toEqual(['https://api.nuget.org/v3/index.json']);
  });

  it('retries a rate limit and a timeout, then fails with the status', async () => {
    const { client, calls } = fakeFetch({ [`${FLAT}/lib/1.0.0/lib.nuspec`]: [{ status: 429, headers: { 'retry-after': '0' } }, { status: 200, body: '<package/>' }] });
    expect(await client.nuspec('Lib', '1.0.0.0')).toBe('<package/>');
    expect(calls).toHaveLength(3);
    await expect(fakeFetch({ [`${REG}/lib/index.json`]: { status: 503 } }).client.package('Lib')).rejects.toThrow('HTTP 503');
    const hanging = hangOnce(() => new Response(JSON.stringify(INDEX), { status: 200 }));
    const slow = httpNugetClient({ fetch: hanging, retryDelayMs: 0, timeoutMs: 10 });
    await slow.package('Lib');
    expect(hanging.calls).toBe(3);
  });

  it('reads a package archive in memory and refuses one that is too large or broken', async () => {
    const url = `${FLAT}/lib/1.0.0/lib.1.0.0.nupkg`;
    const good = fakeFetch({ [url]: { status: 200, bytes: zipOf([['LICENSE', 'MIT']]) } });
    expect((await good.client.archive('Lib', '1.0.0'))!.readText('LICENSE')).toBe('MIT');
    expect(await good.client.archive('Lib', '2.0.0')).toBeUndefined();
    await expect(fakeFetch({ [url]: { status: 200, body: 'no zip' } }).client.archive('Lib', '1.0.0')).rejects.toBeInstanceOf(NupkgUnreadableError);
    const large = fakeFetch({ [url]: { status: 200, body: 'x', headers: { 'content-length': String(MAX_NUPKG_BYTES + 1) } } });
    await expect(large.client.archive('Lib', '1.0.0')).rejects.toBeInstanceOf(NupkgUnreadableError);
    expect(large.calls).toHaveLength(2);
  });

  it('reads the total downloads of the exact id and asks the second search host when the first one is down', async () => {
    const query = (host: string, id: string) => `https://${host}.nuget.org/query?q=packageid:${id}&prerelease=true&semVerLevel=2.0.0&take=1`;
    const { client } = fakeFetch({
      [query('search-a', 'nunit')]: { status: 200, body: { data: [{ id: 'NUnit', totalDownloads: 7 }] } },
      [query('search-a', 'other')]: { status: 200, body: { data: [{ id: 'Other.Thing', totalDownloads: 9 }] } },
      [query('search-a', 'busy')]: { status: 503 },
      [query('search-b', 'busy')]: { status: 200, body: { data: [{ id: 'busy', totalDownloads: 3 }] } },
      [query('search-a', 'down')]: { status: 503 },
      [query('search-b', 'down')]: { status: 503 },
    });
    expect(await client.totalDownloads(['nunit', 'Other', 'Busy'])).toEqual(new Map([['nunit', 7], ['Busy', 3]]));
    await expect(client.totalDownloads(['Down'])).rejects.toThrow('HTTP 503');
  });

  it('finds the GitHub repository in a nuspec', () => {
    expect(nuspecGithubRepo('<repository type="git" url="https://github.com/nunit/nunit.git" commit="x"/><projectUrl>https://nunit.org</projectUrl>')).toBe('nunit/nunit');
    expect(nuspecGithubRepo('<projectUrl> https://github.com/App-vNext/Polly </projectUrl>')).toBe('App-vNext/Polly');
    expect(nuspecGithubRepo('<repository url="https://dev.azure.com/x/y"/><projectUrl>https://github.com/sponsors/x</projectUrl>')).toBeUndefined();
  });
});
