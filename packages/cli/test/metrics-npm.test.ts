import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { validateCatalog } from '@fb/engine';
import type { CatalogMetrics } from '@fb/engine';
import { loadCatalogFromDir, loadSchemas } from '../src/fs-catalog.ts';
import { run } from '../src/main.ts';
import { catalogPackages, renderMetrics } from '../src/metrics/command.ts';
import { GithubNotFoundError } from '../src/metrics/github.ts';
import type { GithubClient } from '../src/metrics/github.ts';
import { fakeNpm } from './npm-fake.ts';
import type { FakePackage } from './npm-fake.ts';

const TS = join(import.meta.dirname, '..', '..', '..', 'catalog', 'typescript');

const asked: string[] = [];
const github: GithubClient = {
  async repository(name) {
    asked.push(name);
    return { fullName: name, url: `https://github.com/${name}`, stars: 11, archived: false, pushedAt: '2026-12-01' };
  },
  async latestRelease() {
    return { tag: 'v1.0.0', publishedAt: '2026-11-30' };
  },
};

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  asked.splice(0);
});

function copyCatalog(): string {
  const root = mkdtempSync(join(tmpdir(), 'fb-metrics-npm-'));
  dirs.push(root);
  const dir = join(root, 'typescript');
  cpSync(TS, dir, { recursive: true });
  return dir;
}

/** Every catalog package with 1000 downloads and a GitHub repository `npm-<name>/repo`, except knex (knex/knex). */
async function npmFor(dir: string) {
  const catalog = await loadCatalogFromDir(dir);
  const packages: Record<string, FakePackage> = {};
  for (const [name, version] of catalogPackages(catalog)) {
    const repo = name === 'knex' ? 'knex/knex' : name === '@types/node' ? undefined : `npm-${name.replace(/[@/]/g, '')}/repo`;
    packages[name] = { versions: { [version]: { date: '2026-11-01', ...(repo === undefined ? {} : { repo }) } }, downloads: 1000 };
  }
  return fakeNpm(packages);
}

describe('fb metrics with npm packages (plan 7i2)', () => {
  it('writes weekly downloads and the package repositories, valid against the schema', async () => {
    const dir = copyCatalog();
    const npm = await npmFor(dir);
    const out: string[] = [];
    const code = await run(['metrics', '--write', '--catalog', dir, '--today', '2026-12-14'], { stdout: (s) => out.push(s), stderr: (s) => out.push(s) }, {
      githubClient: github,
      npmClient: npm,
      env: {},
    });
    expect(code, out.join('')).toBe(0);
    const written = JSON.parse(readFileSync(join(dir, 'metrics.json'), 'utf8')) as CatalogMetrics;
    expect(Object.keys(written)).toEqual(['collectedAt', 'source', 'repositories', 'downloadsSource', 'packages']);
    expect(written.downloadsSource).toBe('https://api.npmjs.org/downloads/point/last-week/');
    expect(written.packages!['knex']).toEqual({ weeklyDownloads: 1000, repository: 'knex/knex' });
    expect(written.packages!['@types/node']).toEqual({ weeklyDownloads: 1000, repository: null });
    expect(written.repositories['knex/knex']).toMatchObject({ stars: 11 });
    expect(written.repositories['pnpm/pnpm']).toBeDefined();
    const catalog = await loadCatalogFromDir(dir);
    expect(validateCatalog(catalog, await loadSchemas(dir))).toEqual([]);
    expect(out.join('')).toMatch(/^metrics 2026-12-14: \d+ repositories, \d+ npm packages/);
  });

  it('leaves out a repository only a package manifest names when GitHub does not know it; an option repository still fails', async () => {
    const dir = copyCatalog();
    const npm = await npmFor(dir);
    const gone = (missing: string): GithubClient => ({
      ...github,
      async repository(name) {
        if (name === missing) throw new GithubNotFoundError(name);
        return github.repository(name);
      },
    });
    const out: string[] = [];
    const io = { stdout: (s: string) => out.push(s), stderr: (s: string) => out.push(s) };
    const args = ['metrics', '--write', '--catalog', dir, '--today', '2026-12-14'];
    expect(await run(args, io, { githubClient: gone('npm-pino/repo'), npmClient: npm, env: {} }), out.join('')).toBe(0);
    const written = JSON.parse(readFileSync(join(dir, 'metrics.json'), 'utf8')) as CatalogMetrics;
    expect(written.packages!['pino']).toEqual({ weeklyDownloads: 1000, repository: null });
    expect(written.repositories['npm-pino/repo']).toBeUndefined();
    expect(out.join('')).toContain("not found on GitHub (a package's repository, left out): npm-pino/repo");
    expect(validateCatalog(await loadCatalogFromDir(dir), await loadSchemas(dir))).toEqual([]);

    out.splice(0);
    expect(await run(args, io, { githubClient: gone('pnpm/pnpm'), npmClient: npm, env: {} })).toBe(1);
    expect(out.join('')).toContain('GitHub metrics failed; nothing was written');
  });

  it('accepts a package without an entry, flags a package repository without metrics', async () => {
    const dir = copyCatalog();
    const catalog = await loadCatalogFromDir(dir);
    const schemas = await loadSchemas(dir);
    // Every option's githubRepo (pnpm, Yarn, the tools of plan 7f2, ...) plus the repository of the knex package entry.
    const optionRepos = catalog.options.flatMap((o) => (o.githubRepo === undefined ? [] : [o.githubRepo]));
    const metrics: CatalogMetrics = {
      collectedAt: '2026-12-14',
      source: 'https://docs.github.com/en/rest/repos/repos#get-a-repository',
      repositories: Object.fromEntries(
        [...new Set([...optionRepos, 'knex/knex'])].map((r) => [r, { url: `https://github.com/${r}`, stars: 1, archived: false, pushedAt: '2026-12-01', latestRelease: null }]),
      ),
      downloadsSource: 'https://api.npmjs.org/downloads/point/last-week/',
      packages: { knex: { weeklyDownloads: 5, repository: 'knex/knex' } },
    };
    expect(validateCatalog({ ...catalog, metrics }, schemas)).toEqual([]);
    const broken = { ...metrics, packages: { ...metrics.packages, zod: { weeklyDownloads: 5, repository: 'colinhacks/zod' } } };
    expect(validateCatalog({ ...catalog, metrics: broken }, schemas).map((i) => i.message)).toEqual([
      "metrics: package 'zod' names repository 'colinhacks/zod' without an entry (run fb metrics --write)",
    ]);
  });

  it('keeps a young metrics.json only while every package has an entry', async () => {
    const dir = copyCatalog();
    const npm = await npmFor(dir);
    const io = { stdout: () => {}, stderr: () => {} };
    expect(await run(['metrics', '--write', '--catalog', dir, '--today', '2026-12-14'], io, { githubClient: github, npmClient: npm, env: {} })).toBe(0);
    const out: string[] = [];
    const keep = await run(['metrics', '--write', '--older-than-days', '28', '--catalog', dir, '--today', '2026-12-20'], { stdout: (s) => out.push(s), stderr: () => {} }, {
      githubClient: github,
      npmClient: npm,
      env: {},
    });
    expect(keep).toBe(0);
    expect(out.join('')).toContain('kept metrics.json collected 2026-12-14');
  });

  it('renders metrics without packages exactly as before', () => {
    const metrics: CatalogMetrics = { collectedAt: '2026-12-07', source: 'https://x', repositories: {} };
    expect(renderMetrics(metrics)).toBe('{\n  "collectedAt": "2026-12-07",\n  "source": "https://x",\n  "repositories": {}\n}\n');
  });
});
