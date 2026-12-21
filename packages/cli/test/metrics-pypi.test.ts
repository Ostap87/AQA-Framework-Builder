import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { validateCatalog } from '@fb/engine';
import type { CatalogMetrics } from '@fb/engine';
import { loadCatalogFromDir, loadSchemas } from '../src/fs-catalog.ts';
import { run } from '../src/main.ts';
import { catalogPackages, PYPI_DOWNLOADS_SOURCE } from '../src/metrics/command.ts';
import type { GithubClient } from '../src/metrics/github.ts';
import { fakeNpm } from './npm-fake.ts';
import { fakePypi } from './pypi-fake.ts';
import type { FakePypiProject } from './pypi-fake.ts';

const PY = join(import.meta.dirname, '..', '..', '..', 'catalog', 'python');

const github: GithubClient = {
  async repository(name) {
    return { fullName: name, url: `https://github.com/${name}`, stars: 7, archived: false, pushedAt: '2026-12-01' };
  },
  async latestRelease() {
    return { tag: 'v1.0.0', publishedAt: '2026-11-30' };
  },
};

const npmClient = fakeNpm({});

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  expect(npmClient.calls).toEqual([]);
});

function copyCatalog(): string {
  const root = mkdtempSync(join(tmpdir(), 'fb-metrics-pypi-'));
  dirs.push(root);
  const dir = join(root, 'python');
  cpSync(PY, dir, { recursive: true });
  rmSync(join(dir, 'metrics.json'), { force: true });
  return dir;
}

/**
 * Every catalog project with 500 (or `downloads`) weekly downloads and the repository `py-<name>/repo`, except httpx
 * (encode/httpx); the `noCount` projects have no pypistats.org count (404).
 */
async function pypiFor(dir: string, options: { downloadsError?: Error; downloads?: number; noCount?: string[] } = {}) {
  const catalog = await loadCatalogFromDir(dir);
  const projects: Record<string, FakePypiProject> = {};
  for (const [name, version] of catalogPackages(catalog, 'pypi')) {
    projects[name] = {
      releases: { [version]: '2026-11-01' },
      repo: name === 'httpx' ? 'encode/httpx' : `py-${name}/repo`,
      ...(options.noCount?.includes(name) ? {} : { downloads: options.downloads ?? 500 }),
    };
  }
  return fakePypi(projects, options.downloadsError === undefined ? {} : { downloadsError: options.downloadsError });
}

const io = (out: string[]) => ({ stdout: (s: string) => out.push(s), stderr: (s: string) => out.push(s) });

describe('fb metrics with PyPI projects (plan 9i, N3)', () => {
  it('writes the pypistats.org weekly downloads and the project repositories, valid against the schema', async () => {
    const dir = copyCatalog();
    const pypi = await pypiFor(dir);
    const out: string[] = [];
    const code = await run(['metrics', '--write', '--catalog', dir, '--today', '2026-12-17'], { stdout: (s) => out.push(s), stderr: (s) => out.push(s) }, {
      githubClient: github,
      pypiClient: pypi,
      npmClient,
      env: {},
    });
    expect(code, out.join('')).toBe(0);
    const written = JSON.parse(readFileSync(join(dir, 'metrics.json'), 'utf8')) as CatalogMetrics;
    expect(written.downloadsSource).toBe(PYPI_DOWNLOADS_SOURCE);
    expect(PYPI_DOWNLOADS_SOURCE).toBe('https://pypistats.org/api/packages/');
    expect(written.packages!['httpx']).toEqual({ weeklyDownloads: 500, repository: 'encode/httpx' });
    expect(written.packages!['uv']).toEqual({ weeklyDownloads: 500, repository: 'py-uv/repo' });
    expect(written.repositories['encode/httpx']).toMatchObject({ stars: 7 });
    expect(validateCatalog(await loadCatalogFromDir(dir), await loadSchemas(dir))).toEqual([]);
    expect(out.join('')).toMatch(/^metrics 2026-12-17: \d+ repositories, \d+ PyPI projects\n/);
  });

  it('falls back to GitHub-only metrics without failing when pypistats.org is rate-limited', async () => {
    const dir = copyCatalog();
    const catalog = await loadCatalogFromDir(dir);
    const pypi = await pypiFor(dir, { downloadsError: new Error('GET https://pypistats.org/api/packages/httpx/recent?period=week: HTTP 429') });
    const out: string[] = [];
    const code = await run(['metrics', '--write', '--catalog', dir, '--today', '2026-12-17'], { stdout: (s) => out.push(s), stderr: (s) => out.push(s) }, {
      githubClient: github,
      pypiClient: pypi,
      npmClient,
      env: {},
    });
    expect(code, out.join('')).toBe(0);
    const written = JSON.parse(readFileSync(join(dir, 'metrics.json'), 'utf8')) as CatalogMetrics;
    expect(Object.keys(written)).toEqual(['collectedAt', 'source', 'repositories']);
    expect(Object.keys(written.repositories)).toEqual([...new Set(catalog.options.flatMap((o) => (o.githubRepo === undefined ? [] : [o.githubRepo])))].sort());
    expect(pypi.calls.filter((c) => c.startsWith('project '))).toEqual([]);
    expect(out.join('')).toContain('pypistats.org unavailable, GitHub metrics only (no weekly downloads): GET https://pypistats.org/api/packages/httpx/recent?period=week: HTTP 429');
    expect(validateCatalog(await loadCatalogFromDir(dir), await loadSchemas(dir))).toEqual([]);
  });

  it('keeps the previous weekly downloads (stale, with the previous collectedAt) when pypistats.org is rate-limited', async () => {
    const dir = copyCatalog();
    const first: string[] = [];
    const firstCode = await run(['metrics', '--write', '--catalog', dir, '--today', '2026-11-01'], io(first), {
      githubClient: github,
      pypiClient: await pypiFor(dir),
      npmClient,
      env: {},
    });
    expect(firstCode, first.join('')).toBe(0);
    const previous = JSON.parse(readFileSync(join(dir, 'metrics.json'), 'utf8')) as CatalogMetrics;
    previous.packages!['httpx'] = { weeklyDownloads: 123, repository: 'encode/httpx' };
    delete previous.packages!['uv'];
    writeFileSync(join(dir, 'metrics.json'), `${JSON.stringify(previous, null, 2)}\n`);

    const pypi = await pypiFor(dir, { downloadsError: new Error('GET https://pypistats.org/api/packages/httpx/recent?period=week: HTTP 429') });
    const out: string[] = [];
    const code = await run(['metrics', '--write', '--catalog', dir, '--today', '2026-12-17'], io(out), {
      githubClient: github,
      pypiClient: pypi,
      npmClient,
      env: {},
    });
    expect(code, out.join('')).toBe(0);
    const written = JSON.parse(readFileSync(join(dir, 'metrics.json'), 'utf8')) as CatalogMetrics;
    expect(written.collectedAt).toBe('2026-11-01');
    expect(written.downloadsSource).toBe(PYPI_DOWNLOADS_SOURCE);
    expect(written.packages!['httpx']).toEqual({ weeklyDownloads: 123, repository: 'encode/httpx' });
    expect(written.packages!['uv']).toBeUndefined();
    expect(written.repositories['py-uv/repo']).toBeUndefined();
    expect(Object.keys(written.packages!).length).toBe(Object.keys(previous.packages!).length);
    expect(out.join('')).toContain(
      `pypistats.org unavailable, kept the stale weekly downloads of ${Object.keys(previous.packages!).length} PyPI projects from metrics.json collected 2026-11-01 (collectedAt stays 2026-11-01): GET https://pypistats.org/api/packages/httpx/recent?period=week: HTTP 429`,
    );
    expect(out.join('')).toContain('no previous weekly downloads, left out: uv\n');
    expect(validateCatalog(await loadCatalogFromDir(dir), await loadSchemas(dir))).toEqual([]);
  });
  it('falls back for one project only when pypistats.org has no count for it; the others keep their fresh counts', async () => {
    const dir = copyCatalog();
    const first: string[] = [];
    expect(await run(['metrics', '--write', '--catalog', dir, '--today', '2026-11-01'], io(first), { githubClient: github, pypiClient: await pypiFor(dir), npmClient, env: {} }), first.join('')).toBe(0);
    const previous = JSON.parse(readFileSync(join(dir, 'metrics.json'), 'utf8')) as CatalogMetrics;
    previous.packages!['httpx'] = { weeklyDownloads: 123, repository: 'encode/httpx' };
    delete previous.packages!['uv'];
    writeFileSync(join(dir, 'metrics.json'), `${JSON.stringify(previous, null, 2)}\n`);

    const out: string[] = [];
    const code = await run(['metrics', '--write', '--catalog', dir, '--today', '2026-12-17'], io(out), {
      githubClient: github,
      pypiClient: await pypiFor(dir, { downloads: 777, noCount: ['httpx', 'uv'] }),
      npmClient,
      env: {},
    });
    expect(code, out.join('')).toBe(0);
    const written = JSON.parse(readFileSync(join(dir, 'metrics.json'), 'utf8')) as CatalogMetrics;
    expect(written.collectedAt).toBe('2026-12-17');
    expect(written.packages!['httpx']).toEqual({ weeklyDownloads: 123, repository: 'encode/httpx' });
    expect(written.packages!['uv']).toBeUndefined();
    const others = Object.entries(written.packages!).filter(([name]) => name !== 'httpx');
    expect(others.length).toBe(Object.keys(previous.packages!).length - 1);
    expect(others.every(([, p]) => p.weeklyDownloads === 777)).toBe(true);
    expect(out.join('')).toContain('  no pypistats.org count, kept the stale weekly downloads from metrics.json collected 2026-11-01: httpx\n');
    expect(out.join('')).toContain('  no pypistats.org count and no previous weekly downloads, left out: uv\n');
    expect(out.join('')).not.toContain('unavailable');
    expect(validateCatalog(await loadCatalogFromDir(dir), await loadSchemas(dir))).toEqual([]);
  });

  it('leaves out a project without a pypistats.org count when there is no previous metrics.json, and keeps the file next week', async () => {
    const dir = copyCatalog();
    const out: string[] = [];
    const pypi = await pypiFor(dir, { noCount: ['httpx'] });
    const code = await run(['metrics', '--write', '--catalog', dir, '--today', '2026-12-17'], io(out), { githubClient: github, pypiClient: pypi, npmClient, env: {} });
    expect(code, out.join('')).toBe(0);
    const written = JSON.parse(readFileSync(join(dir, 'metrics.json'), 'utf8')) as CatalogMetrics;
    expect(written.collectedAt).toBe('2026-12-17');
    expect(written.downloadsSource).toBe(PYPI_DOWNLOADS_SOURCE);
    expect(written.packages!['httpx']).toBeUndefined();
    expect(written.packages!['uv']).toEqual({ weeklyDownloads: 500, repository: 'py-uv/repo' });
    expect(out.join('')).toContain('  no pypistats.org count and no previous weekly downloads, left out: httpx\n');
    expect(validateCatalog(await loadCatalogFromDir(dir), await loadSchemas(dir))).toEqual([]);

    const again: string[] = [];
    expect(await run(['metrics', '--write', '--older-than-days', '28', '--catalog', dir, '--today', '2026-12-24'], io(again), { githubClient: github, pypiClient: pypi, npmClient, env: {} })).toBe(0);
    expect(again.join('')).toBe('metrics 2026-12-24: kept metrics.json collected 2026-12-17 (7 days old, refreshed from 28 days)\n');
  });

  it('fails without writing when pypi.org does not know a catalog project', async () => {
    const dir = copyCatalog();
    const catalog = await loadCatalogFromDir(dir);
    const projects: Record<string, FakePypiProject> = {};
    for (const [name, version] of catalogPackages(catalog, 'pypi')) projects[name] = { releases: { [version]: '2026-11-01' }, downloads: 1 };
    const base = fakePypi(projects);
    const pypi = {
      ...base,
      async project(name: string) {
        if (name === 'httpx') throw new Error('GET https://pypi.org/pypi/httpx/json: HTTP 503');
        return base.project(name);
      },
    };
    const out: string[] = [];
    const code = await run(['metrics', '--write', '--catalog', dir, '--today', '2026-12-17'], { stdout: (s) => out.push(s), stderr: (s) => out.push(s) }, {
      githubClient: github,
      pypiClient: pypi,
      npmClient,
      env: {},
    });
    expect(code).not.toBe(0);
    expect(out.join('')).toContain('PyPI metrics failed; nothing was written');
    expect(existsSync(join(dir, 'metrics.json'))).toBe(false);
  });
});
