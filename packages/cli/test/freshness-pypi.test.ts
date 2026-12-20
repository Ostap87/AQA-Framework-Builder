import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import type { Option } from '@fb/engine';
import { applyReport, templateNotes } from '../src/freshness/apply.ts';
import { catalogPythonMinors, checkFreshness } from '../src/freshness/check.ts';
import type { GroupResult } from '../src/freshness/check.ts';
import { freshnessEntry } from '../src/freshness/command.ts';
import { httpPypiClient, pypiGithubRepo, PypiNotFoundError } from '../src/freshness/pypi.ts';
import { actionPins, checkPythonCi, httpEndoflifeClient, pythonMinorChecks } from '../src/freshness/python-ci.ts';
import { renderMarkdown } from '../src/freshness/report.ts';
import type { FullReport } from '../src/freshness/report.ts';
import { collectTargets, groupTargets, packageRegistryOf } from '../src/freshness/targets.ts';
import type { CatalogFile } from '../src/freshness/targets.ts';
import type { GithubClient } from '../src/metrics/github.ts';
import { fakeClient } from './freshness-fake.ts';
import { fakePypi } from './pypi-fake.ts';

const TODAY = '2026-12-17';
const OLD = '2026-11-01';
const NEW = '2026-12-16';

function file(path: string, yaml: string): CatalogFile {
  return { path, text: yaml, option: parse(yaml) as Option };
}

function option(id: string, versions: string): CatalogFile {
  return file(`options/${id}.yaml`, `id: ${id}\nstep: x\nverifiedAt: "2026-12-01"\nversions:\n${versions}`);
}

const pkg = (id: string, version: string, name = id): CatalogFile =>
  option(id, `  - label: current\n    version: ${version}\n    artifacts: []\n    packages:\n      - name: ${name}\n        version: ${version}\n`);

/** The build options of the Python catalog: Python 3.12 and 3.14 with uv. */
const PYTHON = ['3.12', '3.14'].map((v) =>
  file(
    `options/build/python-${v.replace('.', '')}.yaml`,
    `id: python-${v.replace('.', '')}\nstep: build\nverifiedAt: "2026-12-01"\nversions:\n  - label: current\n    version: "${v}"\n    artifacts: []\n    packageManager: uv@0.13.15\n`,
  ),
);

const UV = { releases: { '0.13.15': OLD } };

function groupOf(groups: GroupResult[], name: string): GroupResult {
  const found = groups.find((g) => g.coordinates.includes(name));
  if (found === undefined) throw new Error(`no group for ${name}`);
  return found;
}

describe('PyPI targets (plan 9i, N3)', () => {
  it('derives the registry from the catalog language and checks Python packages on PyPI, not npm', () => {
    expect(packageRegistryOf('python')).toBe('pypi');
    expect(packageRegistryOf('typescript')).toBe('npm');
    const files = [...PYTHON, pkg('httpx', '0.29.0'), option('poetry', `  - label: current\n    version: 2.5.3\n    packageManager: poetry@2.5.3\n`)];
    const { targets, unchecked } = collectTargets(files, 'pypi');
    expect(targets.filter((t) => t.kind === 'package').map((t) => `${t.registry} ${t.coordinates[0]} ${t.prefix ?? ''}`.trim())).toEqual([
      'pypi uv uv@',
      'pypi uv uv@',
      'pypi httpx',
      'pypi poetry poetry@',
    ]);
    expect(unchecked).toEqual([]);
    const grouped = groupTargets(targets);
    expect(grouped.unchecked.map((u) => `${u.optionId} ${u.version} ${u.reason}`)).toEqual(['python-312 3.12 unlinked-display', 'python-314 3.14 unlinked-display']);
    expect(grouped.groups.map((g) => [g.coordinates, g.registry])).toEqual([
      [['httpx'], 'pypi'],
      [['poetry'], 'pypi'],
      [['uv'], 'pypi'],
    ]);
    expect(catalogPythonMinors(files)).toEqual(['3.12', '3.14']);
  });
});

describe('checkFreshness on PyPI (plan 9i, N3)', () => {
  const run = (files: CatalogFile[], pypi: ReturnType<typeof fakePypi>, minAgeDays = 3) =>
    checkFreshness([...PYTHON, ...files], fakeClient({}), { today: TODAY, minAgeDays, pypi, packageRegistry: 'pypi' });

  it('bumps to the newest final release on the line, skipping yanked, file-less, pre-, post- and dev releases', async () => {
    const pypi = fakePypi({
      uv: UV,
      httpx: {
        releases: {
          '0.29.0': OLD,
          '0.29.1': OLD,
          '0.29.2': { date: OLD, yanked: 'broken wheel' },
          '0.29.3': { date: OLD, noFiles: true },
          '0.29.4rc1': OLD,
          '0.29.1.post1': OLD,
          '0.29.4.dev1': OLD,
          '0.30.0': OLD,
        },
      },
    });
    const report = await run([pkg('httpx', '0.29.0')], pypi);
    expect(report.registries).toEqual(['pypi']);
    expect(report.pythonMinors).toEqual(['3.12', '3.14']);
    expect(groupOf(report.groups, 'httpx')).toMatchObject({ status: 'bump', registry: 'pypi', proposed: '0.29.1', newLine: '0.30.0' });
    expect(pypi.calls).not.toContain('downloads httpx');
  });

  it('finds a catalog version PyPI writes with a trailing zero (17.4 is 17.4.0)', async () => {
    const pypi = fakePypi({ uv: UV, lib: { releases: { '17.4.0': OLD, '17.4.1': OLD } } });
    expect(groupOf((await run([pkg('lib', '"17.4"')], pypi)).groups, 'lib')).toMatchObject({ status: 'bump', proposed: '17.4.1' });
  });

  it('holds a release whose Requires-Python drops a catalog Python minor and takes the newest one that keeps it', async () => {
    const pypi = fakePypi({
      uv: UV,
      lib: {
        releases: {
          '2.0.0': { date: OLD, requiresPython: '>=3.10' },
          '2.1.0': { date: OLD, requiresPython: '>=3.11' },
          '2.2.0': { date: OLD, requiresPython: '>=3.13' },
        },
      },
    });
    const group = groupOf((await run([pkg('lib', '2.0.0')], pypi)).groups, 'lib');
    expect(group).toMatchObject({ status: 'bump', proposed: '2.1.0', requiresPython: [{ version: '2.2.0', requiresPython: '>=3.13', drops: ['3.12'] }] });
  });

  it('reports requires-python when every newer release drops a minor, and holds back releases younger than G11', async () => {
    const pypi = fakePypi({
      uv: UV,
      a: { releases: { '1.0.0': OLD, '1.1.0': { date: OLD, requiresPython: '>=3.13' } } },
      b: { releases: { '1.0.0': OLD, '1.1.0': NEW } },
    });
    const report = await run([pkg('a', '1.0.0'), pkg('b', '1.0.0')], pypi);
    expect(groupOf(report.groups, 'a').status).toBe('requires-python');
    expect(groupOf(report.groups, 'b')).toMatchObject({ status: 'held-back', heldBack: [{ version: '1.1.0', releasedAt: NEW }] });
    const markdown = renderMarkdown({ ...report, catalogVersion: '2026.12.9', applied: false, changedFiles: [], reviewNotes: [] });
    expect(markdown).toContain('Requires-Python');
    expect(markdown).not.toContain('npm registry');
  });

  it('turns an unknown project into an error, never a request to npm', async () => {
    const pypi = fakePypi({ uv: UV });
    const group = groupOf((await run([pkg('ghost', '1.0.0')], pypi)).groups, 'ghost');
    expect(group.status).toBe('error');
    expect(group.errors.join()).toContain('PyPI project ghost was not found');
  });

  it('applies a PyPI bump to the package and to the packageManager prefix and names PyPI in the changelog', async () => {
    const files = [pkg('httpx', '0.29.0')];
    const pypi = fakePypi({ uv: { releases: { '0.13.15': OLD, '0.13.16': OLD } }, httpx: { releases: { '0.29.0': OLD, '0.29.1': OLD } } });
    const report = await run(files, pypi);
    const applied = applyReport([...PYTHON, ...files], report);
    expect(applied.map((f) => f.path).sort()).toEqual(['options/build/python-312.yaml', 'options/build/python-314.yaml', 'options/httpx.yaml']);
    expect(applied.find((f) => f.path === 'options/httpx.yaml')!.text).toContain('version: 0.29.1');
    expect(applied.find((f) => f.path === 'options/build/python-312.yaml')!.text).toContain('packageManager: uv@0.13.16');
    const entry = freshnessEntry(report, TODAY);
    expect(entry.summary).toEqual({ en: 'Freshness bot: 2 version bump(s) from PyPI.', uk: 'Бот свіжості: оновлено версій із PyPI: 2.' });
    const notes = templateNotes([{ path: 'templates/python/ci.hbs', text: 'image: ghcr.io/astral-sh/uv:0.13.15-python3.12\n' }], report);
    expect(notes.map((n) => n.line)).toEqual([1]);
  });
});

describe('httpPypiClient (plan 9i, N3)', () => {
  type Answer = { status: number; body?: unknown; headers?: Record<string, string> };
  function fakeFetch(routes: Record<string, Answer | Answer[]>) {
    const calls: { url: string; accept: string | undefined }[] = [];
    const fetchImpl = (async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, accept: (init?.headers as Record<string, string> | undefined)?.['accept'] });
      const route = routes[url];
      const answer = Array.isArray(route) ? (route.shift() ?? { status: 500 }) : (route ?? { status: 404 });
      return new Response(answer.body === undefined ? null : JSON.stringify(answer.body), { status: answer.status, headers: answer.headers ?? {} });
    }) as typeof fetch;
    return { fetchImpl, calls };
  }

  const PROJECT = {
    info: { project_urls: { Homepage: 'https://www.python-httpx.org/', Source: 'https://github.com/encode/httpx' } },
    releases: {
      '0.29.0': [
        { upload_time_iso_8601: '2026-10-02T10:00:00.000000Z', requires_python: '>=3.9', yanked: false },
        { upload_time_iso_8601: '2026-10-01T09:00:00.000000Z', requires_python: '>=3.9', yanked: false },
      ],
      '0.29.1': [{ upload_time_iso_8601: '2026-11-01T00:00:00Z', yanked: true, yanked_reason: 'bad build' }],
      '0.29.2': [],
    },
  };

  it('reads releases, yanks, Requires-Python, first uploads and the GitHub repository by the normalised name', async () => {
    const { fetchImpl, calls } = fakeFetch({ 'https://pypi.org/pypi/httpx-ws/json': { status: 200, body: PROJECT } });
    const client = httpPypiClient({ fetch: fetchImpl, retryDelayMs: 0, statsIntervalMs: 0 });
    const project = await client.project('HTTPX_ws');
    expect(project.githubRepo).toBe('encode/httpx');
    expect(project.releases).toEqual([
      { version: '0.29.0', yanked: false, hasFiles: true, requiresPython: '>=3.9', uploadedAt: '2026-10-01' },
      { version: '0.29.1', yanked: true, yankedReason: 'bad build', hasFiles: true, uploadedAt: '2026-11-01' },
      { version: '0.29.2', yanked: false, hasFiles: false },
    ]);
    await client.project('httpx-ws');
    expect(calls).toHaveLength(1);
    await expect(client.project('ghost')).rejects.toBeInstanceOf(PypiNotFoundError);
    expect(pypiGithubRepo({ home_page: 'https://github.com/sponsors/x' })).toBeUndefined();
  });

  it('retries a rate limit and reads the PEP 792 project status from the Index API', async () => {
    const { fetchImpl, calls } = fakeFetch({
      'https://pypi.org/simple/old-lib/': [{ status: 429, headers: { 'retry-after': '0' } }, { status: 200, body: { 'project-status': { status: 'archived', reason: 'use new-lib' } } }],
      'https://pypi.org/simple/fine/': { status: 200, body: { meta: { 'api-version': '1.4' }, files: [] } },
    });
    const client = httpPypiClient({ fetch: fetchImpl, retryDelayMs: 0, statsIntervalMs: 0 });
    expect(await client.projectStatus('old_lib')).toEqual({ status: 'archived', reason: 'use new-lib' });
    expect(await client.projectStatus('fine')).toEqual({ status: 'active' });
    expect(await client.projectStatus('ghost')).toBeUndefined();
    expect(calls[0]!.accept).toBe('application/vnd.pypi.simple.v1+json');
  });

  it('reads the weekly downloads from pypistats.org, leaves out a project without a count and fails after the retries of a rate limit', async () => {
    const limited = { status: 429, headers: { 'retry-after': '0' } };
    const { fetchImpl } = fakeFetch({
      'https://pypistats.org/api/packages/httpx/recent?period=week': { status: 200, body: { data: { last_day: 1, last_month: 9, last_week: 4 }, package: 'httpx' } },
      'https://pypistats.org/api/packages/fresh/recent?period=week': { status: 200, body: { data: { last_week: null }, package: 'fresh' } },
      'https://pypistats.org/api/packages/busy/recent?period=week': [limited, limited, limited, limited],
    });
    const client = httpPypiClient({ fetch: fetchImpl, retryDelayMs: 0, statsIntervalMs: 0 });
    expect(await client.weeklyDownloads(['httpx', 'ghost', 'fresh'])).toEqual(new Map([['httpx', 4]]));
    await expect(client.weeklyDownloads(['busy'])).rejects.toThrow('HTTP 429');
  });
});

describe('Python CI actions and Python versions (plan 9i, N3, report-only)', () => {
  const SHA = '36300bab3f61b84e19f32b6bd26b7897f3c7e951';
  const FILES = [
    { path: 'packages/generator/src/python/package-manager.ts', text: `'      - uses: astral-sh/setup-uv@${SHA} # v10.4.2',\n'      - uses: actions/setup-python@v7.1.0',\n` },
    { path: '.github/workflows/ci.yml', text: `      - uses: astral-sh/setup-uv@${SHA} # v10.4.2\n      - uses: actions/checkout@v9\n` },
  ];

  function github(latest: Record<string, string>, commits: Record<string, string>): GithubClient {
    return {
      async repository() {
        throw new Error('not used');
      },
      async latestRelease(name) {
        const tag = latest[name];
        if (tag === undefined) throw new Error(`GET /repos/${name}/releases/latest: HTTP 503`);
        return { tag, publishedAt: '2026-12-01' };
      },
      async commitOf(name, ref) {
        return commits[`${name}@${ref}`] ?? null;
      },
    };
  }

  it('collects the pins of setup-uv and setup-python with every file that writes them', () => {
    expect(actionPins(FILES)).toEqual([
      { action: 'actions/setup-python', ref: 'v7.1.0', files: ['packages/generator/src/python/package-manager.ts'] },
      { action: 'astral-sh/setup-uv', ref: SHA, tag: 'v10.4.2', files: ['.github/workflows/ci.yml', 'packages/generator/src/python/package-manager.ts'] },
    ]);
  });

  it('reports a newer release, a commit that is not its tag and a GitHub failure without failing', async () => {
    const endoflife = { pythonCycles: async () => [] };
    const newer = await checkPythonCi({
      github: github({ 'astral-sh/setup-uv': 'v10.5.0', 'actions/setup-python': 'v7.1.0' }, { 'astral-sh/setup-uv@v10.5.0': 'f'.repeat(40) }),
      endoflife,
      files: FILES,
      catalogMinors: [],
      today: TODAY,
    });
    expect(newer.actions.map((a) => [a.action, a.status, a.latestTag, a.latestSha])).toEqual([
      ['actions/setup-python', 'up-to-date', 'v7.1.0', undefined],
      ['astral-sh/setup-uv', 'update', 'v10.5.0', 'f'.repeat(40)],
    ]);
    const moved = await checkPythonCi({
      github: github({ 'astral-sh/setup-uv': 'v10.4.2' }, { 'astral-sh/setup-uv@v10.4.2': 'e'.repeat(40) }),
      endoflife,
      files: FILES,
      catalogMinors: [],
      today: TODAY,
    });
    expect(moved.actions.map((a) => a.status)).toEqual(['error', 'sha-mismatch']);
    const olderMoved = await checkPythonCi({
      github: github({ 'astral-sh/setup-uv': 'v10.5.0' }, { 'astral-sh/setup-uv@v10.5.0': 'f'.repeat(40), 'astral-sh/setup-uv@v10.4.2': 'e'.repeat(40) }),
      endoflife,
      files: FILES,
      catalogMinors: [],
      today: TODAY,
    });
    expect(olderMoved.actions.map((a) => [a.status, a.latestSha])).toEqual([
      ['error', undefined],
      ['sha-mismatch', 'f'.repeat(40)],
    ]);
    expect(moved.actions[0]!.error).toContain('HTTP 503');
    const markdown = renderMarkdown({ today: TODAY, minAgeDays: 3, groups: [], generatorPins: [], unchecked: [], stale: [], catalogVersion: '2026.12.9', applied: false, changedFiles: [], reviewNotes: [], pythonCi: moved } as FullReport);
    expect(markdown).toContain('## Python CI actions (report-only, edit by hand)');
    expect(markdown).toContain('pinned commit is not the commit of its tag');
  });

  it('reports the catalog Python minors against endoflife.date and a released minor the catalog lacks', () => {
    const cycles = [
      { name: '3.16', releaseDate: '2027-10-01' },
      { name: '3.15', releaseDate: '2026-10-01', eolFrom: '2031-10-31', latest: '3.15.1' },
      { name: '3.14', releaseDate: '2025-10-07', eolFrom: '2030-10-31', latest: '3.14.3' },
      { name: '3.12', releaseDate: '2023-10-02', eolFrom: '2027-05-01', latest: '3.12.12' },
      { name: '3.9', releaseDate: '2020-10-05', eolFrom: '2025-10-31', isEol: true },
    ];
    expect(pythonMinorChecks(['3.9', '3.12', '3.13', '3.14'], cycles, TODAY).map((m) => `${m.minor} ${m.status}`)).toEqual([
      '3.9 eol',
      '3.12 eol-soon',
      '3.13 unknown',
      '3.14 supported',
      '3.15 new',
    ]);
  });

  it('reads endoflife.date and turns its outage into a note', async () => {
    const body = { result: { releases: [{ name: '3.14', releaseDate: '2025-10-07', eolFrom: '2030-10-31', isEol: false, latest: { name: '3.14.3' } }] } };
    const ok = httpEndoflifeClient({ fetch: (async () => new Response(JSON.stringify(body), { status: 200 })) as typeof fetch });
    expect(await ok.pythonCycles()).toEqual([{ name: '3.14', releaseDate: '2025-10-07', eolFrom: '2030-10-31', isEol: false, latest: '3.14.3' }]);
    const down = httpEndoflifeClient({ fetch: (async () => new Response(null, { status: 502 })) as typeof fetch });
    const report = await checkPythonCi({ endoflife: down, files: [], catalogMinors: ['3.14'], today: TODAY });
    expect(report.pythonMinors).toEqual([]);
    expect(report.errors).toEqual(['endoflife.date: GET https://endoflife.date/api/v1/products/python: HTTP 502']);
  });
});
