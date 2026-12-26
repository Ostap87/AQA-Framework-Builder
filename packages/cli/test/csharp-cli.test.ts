import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadCatalogFromDir } from '../src/fs-catalog.ts';
import { run } from '../src/main.ts';
import { catalogPackages } from '../src/metrics/command.ts';
import type { GithubClient } from '../src/metrics/github.ts';
import { fakeNpm } from './npm-fake.ts';
import { fakeNuget } from './nuget-fake.ts';
import type { FakeNugetPackage } from './nuget-fake.ts';
import { fakePypi } from './pypi-fake.ts';

// Plan 10i: `fb freshness`, `fb metrics`, `fb status` and `fb upgrade` know NuGet; until then they refused C# (plan 10a).

const REPO = join(import.meta.dirname, '..', '..', '..');
const CATALOG = join(REPO, 'catalog', 'csharp');
const tmp = mkdtempSync(join(tmpdir(), 'fb-csharp-cli-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

function capture() {
  const out = { stdout: '', stderr: '' };
  return { out, io: { stdout: (s: string) => void (out.stdout += s), stderr: (s: string) => void (out.stderr += s) } };
}

/** Every package of the real C# catalog at its catalog version, with a repository and downloads. */
async function catalogNuget() {
  const packages: Record<string, FakeNugetPackage> = {};
  for (const [id, version] of catalogPackages(await loadCatalogFromDir(CATALOG), 'nuget')) {
    packages[id] = { releases: { [version]: { date: '2026-11-01', frameworks: ['.NETStandard2.0'] } }, repo: `cs-${id}/repo`, downloads: 500 };
  }
  return fakeNuget(packages);
}

const npmClient = fakeNpm({});
const pypiClient = fakePypi({});
const githubClient: GithubClient = {
  async repository(name) {
    return { fullName: name, url: `https://github.com/${name}`, stars: 7, archived: false, pushedAt: '2026-12-01' };
  },
  async latestRelease() {
    return { tag: 'v6.1.0', publishedAt: '2026-11-30' };
  },
  async tagCommit() {
    return '0f4a354dd5547a28c70b7853dbd95d5b67886e73';
  },
};

describe('C# in the CLI (plan 10i)', () => {
  it.each([
    ['freshness', '# Catalog freshness check (2026-12-26)'],
    ['metrics', / repositories, \d{3} NuGet packages\n/],
    ['status', '# Catalog status check (2026-12-26)'],
  ])('fb %s checks the C# catalog on nuget.org, never on npm or PyPI', async (command, expected) => {
    const c = capture();
    const nugetClient = await catalogNuget();
    const code = await run([command, '--catalog', CATALOG, '--today', '2026-12-26'], c.io, {
      nugetClient,
      npmClient,
      pypiClient,
      githubClient,
      endoflifeClient: { pythonCycles: async () => [], dotnetCycles: async () => [{ name: '10', releaseDate: '2025-11-11', eolFrom: '2028-11-14' }] },
      imageTagsClient: { tags: async () => ['10.0-noble', '11.0-resolute'] },
      env: {},
    });
    expect(code, c.out.stderr).toBe(0);
    if (typeof expected === 'string') expect(c.out.stdout).toContain(expected);
    else expect(c.out.stdout).toMatch(expected);
    expect(nugetClient.calls.length).toBeGreaterThan(100);
    expect([...npmClient.calls, ...pypiClient.calls]).toEqual([]);
  });

  it('generates a C# project that fb upgrade finds up to date', async () => {
    let c = capture();
    const selection = join(REPO, 'harness', 'combos', 'cs-starter-minimal-single.json');
    expect(await run(['generate', '--selection', selection, '--out', tmp], c.io)).toBe(0);
    c = capture();
    expect(await run(['upgrade', join(tmp, 'cs-starter-minimal-single'), '--dry-run'], c.io), c.out.stderr).toBe(0);
    expect(c.out.stdout).toContain('the current generator');
  });
});