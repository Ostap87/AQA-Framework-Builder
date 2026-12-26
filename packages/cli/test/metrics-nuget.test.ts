import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { validateCatalog } from '@fb/engine';
import type { CatalogMetrics } from '@fb/engine';
import { NUGET_DOWNLOADS_SOURCE } from '../src/freshness/nuget.ts';
import { loadCatalogFromDir, loadSchemas } from '../src/fs-catalog.ts';
import { run } from '../src/main.ts';
import { catalogPackages } from '../src/metrics/command.ts';
import type { GithubClient } from '../src/metrics/github.ts';
import { fakeNuget } from './nuget-fake.ts';
import type { FakeNugetPackage } from './nuget-fake.ts';

const CS = join(import.meta.dirname, '..', '..', '..', 'catalog', 'csharp');

const github: GithubClient = {
  async repository(name) {
    return { fullName: name, url: `https://github.com/${name}`, stars: 7, archived: false, pushedAt: '2026-12-01' };
  },
  async latestRelease() {
    return { tag: 'v1.0.0', publishedAt: '2026-11-30' };
  },
};

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

async function setUp(options: { noCount?: string; error?: Error; downloads?: number } = {}, from?: string) {
  let dir = from;
  if (dir === undefined) {
    const root = mkdtempSync(join(tmpdir(), 'fb-metrics-nuget-'));
    dirs.push(root);
    dir = join(root, 'csharp');
    cpSync(CS, dir, { recursive: true });
    rmSync(join(dir, 'metrics.json'), { force: true });
  }
  const packages: Record<string, FakeNugetPackage> = {};
  for (const [id, version] of catalogPackages(await loadCatalogFromDir(dir), 'nuget')) {
    packages[id] = { releases: { [version]: '2026-11-01' }, repo: `cs-${id}/repo`, ...(id === options.noCount ? {} : { downloads: options.downloads ?? 500 }) };
  }
  const nugetClient = fakeNuget(packages, options.error === undefined ? {} : { downloadsError: options.error });
  const collect = async (today: string, ...extra: string[]) => {
    const out: string[] = [];
    const io = { stdout: (s: string) => void out.push(s), stderr: (s: string) => void out.push(s) };
    const code = await run(['metrics', '--write', '--catalog', dir, '--today', today, ...extra], io, { githubClient: github, nugetClient, env: {} });
    return { code, out: out.join('') };
  };
  const read = () => JSON.parse(readFileSync(join(dir, 'metrics.json'), 'utf8')) as CatalogMetrics;
  return { dir, collect, read };
}

describe('fb metrics with NuGet packages (plan 10i)', () => {
  it('writes the total downloads, labelled as totals, and the repositories, valid against the schema', async () => {
    const { dir, collect, read } = await setUp();
    const { code, out } = await collect('2026-12-26');
    expect(code, out).toBe(0);
    const written = read();
    expect(written.downloadsSource).toBe(NUGET_DOWNLOADS_SOURCE);
    expect(written.packages!['NUnit']).toEqual({ totalDownloads: 500, repository: 'cs-NUnit/repo' });
    expect(JSON.stringify(written)).not.toContain('weeklyDownloads');
    expect(validateCatalog(await loadCatalogFromDir(dir), await loadSchemas(dir))).toEqual([]);
    expect(out).toMatch(/^metrics 2026-12-26: \d+ repositories, \d+ NuGet packages\n/);
    // A weekly number would be a lie: the schema of the C# catalog refuses the field.
    written.packages!['NUnit'] = { weeklyDownloads: 1, repository: null };
    writeFileSync(join(dir, 'metrics.json'), JSON.stringify(written));
    expect(validateCatalog(await loadCatalogFromDir(dir), await loadSchemas(dir)).map((i) => i.message).join()).toMatch(/metrics .*NUnit/);
  });

  it('leaves out a package the search does not list, keeps its earlier total, and keeps a young file without a request', async () => {
    const first = await setUp({ noCount: 'NUnit' });
    const one = await first.collect('2026-12-01');
    expect(one.code, one.out).toBe(0);
    expect(one.out).toContain('not in the nuget.org search and no previous total downloads, left out: NUnit');
    expect(first.read().packages!['NUnit']).toBeUndefined();
    expect((await first.collect('2026-12-02', '--older-than-days', '28')).out).toContain('kept metrics.json collected 2026-12-01');
    const previous = first.read();
    previous.packages!['NUnit'] = { totalDownloads: 9, repository: null };
    writeFileSync(join(first.dir, 'metrics.json'), JSON.stringify(previous));
    const second = await setUp({ noCount: 'NUnit', downloads: 600 }, first.dir);
    expect((await second.collect('2026-12-26')).out).toContain('kept the stale total downloads from metrics.json collected 2026-12-01: NUnit');
    expect(second.read().packages!['NUnit']!.totalDownloads).toBe(9);
    expect(second.read().packages!['Bogus']!.totalDownloads).toBe(600);
  });

  it('writes nothing when nuget.org fails', async () => {
    const { dir, collect } = await setUp({ error: new Error('HTTP 503') });
    const { code, out } = await collect('2026-12-26');
    expect(code).toBe(1);
    expect(out).toContain('NuGet metrics failed; nothing was written:\n  NuGet downloads: HTTP 503');
    expect(existsSync(join(dir, 'metrics.json'))).toBe(false);
  });
});
