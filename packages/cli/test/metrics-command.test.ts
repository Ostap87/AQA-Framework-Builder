import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { validateCatalog } from '@fb/engine';
import { loadCatalogFromDir, loadSchemas } from '../src/fs-catalog.ts';
import { run } from '../src/main.ts';
import { GithubNotFoundError, httpGithubClient } from '../src/metrics/github.ts';
import type { GithubClient } from '../src/metrics/github.ts';
import { catalogPackages } from '../src/metrics/command.ts';
import { fakePypi } from './pypi-fake.ts';
import { hangOnce } from './timeout-fake.ts';

const CATALOG = join(import.meta.dirname, '..', '..', '..', 'catalog', 'java');

/** GitHub where every repository has 7 stars and a release, except the JUnit one (renamed) and Truth (no release). */
const client: GithubClient = {
  async repository(name) {
    const fullName = name === 'junit-team/junit-framework' ? 'junit-team/junit' : name;
    return { fullName, url: `https://github.com/${fullName}`, stars: 7, archived: name === 'google/truth', pushedAt: '2026-12-01' };
  },
  async latestRelease(name) {
    return name === 'google/truth' ? null : { tag: 'v1.0.0', publishedAt: '2026-11-30' };
  },
};

function capture() {
  const out = { stdout: '', stderr: '' };
  return { out, io: { stdout: (s: string) => void (out.stdout += s), stderr: (s: string) => void (out.stderr += s) } };
}

const dirs: string[] = [];
function copyCatalog(): string {
  const root = mkdtempSync(join(tmpdir(), 'fb-metrics-'));
  dirs.push(root);
  const dir = join(root, 'java');
  cpSync(CATALOG, dir, { recursive: true });
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('fb metrics', () => {
  it('dry run reports renamed and archived repositories and writes nothing', async () => {
    const dir = copyCatalog();
    const before = readFileSync(join(dir, 'metrics.json'), 'utf8');
    const { out, io } = capture();
    expect(await run(['metrics', '--catalog', dir, '--today', '2026-12-07'], io, { githubClient: client })).toBe(0);
    expect(out.stdout).toMatch(/^metrics 2026-12-07: \d+ repositories/);
    expect(out.stdout).toContain('renamed (update githubRepo): junit-team/junit-framework -> junit-team/junit');
    expect(out.stdout).toContain('archived: google/truth');
    expect(out.stdout).toContain('dry run: nothing was written');
    expect(readFileSync(join(dir, 'metrics.json'), 'utf8')).toBe(before);
  });

  it('collects the Python catalog from GitHub and PyPI as a dry run (plan 9i, N3; more in metrics-pypi.test.ts)', async () => {
    const python = join(CATALOG, '..', 'python');
    const projects = catalogPackages(await loadCatalogFromDir(python), 'pypi');
    const pypi = fakePypi(Object.fromEntries([...projects].map(([name, version]) => [name, { releases: { [version]: '2026-11-01' }, downloads: 3 }])));
    const { out, io } = capture();
    expect(await run(['metrics', '--catalog', python, '--today', '2026-12-17'], io, { githubClient: client, pypiClient: pypi, env: {} }), out.stderr).toBe(0);
    expect(out.stdout).toMatch(new RegExp(`^metrics 2026-12-17: \\d+ repositories, ${projects.size} PyPI projects\\n`));
    expect(out.stdout).toContain('dry run: nothing was written');
  });

  it('--write writes sorted, valid metrics.json for every githubRepo', async () => {
    const dir = copyCatalog();
    const { io } = capture();
    expect(await run(['metrics', '--write', '--catalog', dir], io, { githubClient: client, now: () => new Date('2026-12-08T09:00:00Z') })).toBe(0);
    const text = readFileSync(join(dir, 'metrics.json'), 'utf8');
    expect(text.endsWith('}\n')).toBe(true);
    const written = JSON.parse(text);
    expect(written.collectedAt).toBe('2026-12-08');
    const keys = Object.keys(written.repositories);
    expect(keys).toEqual([...keys].sort());
    expect(written.repositories['google/truth']).toEqual({
      url: 'https://github.com/google/truth',
      stars: 7,
      archived: true,
      pushedAt: '2026-12-01',
      latestRelease: null,
    });
    const catalog = await loadCatalogFromDir(dir);
    expect(validateCatalog(catalog, await loadSchemas(dir))).toEqual([]);
  });

  it('fails without writing when a repository cannot be read', async () => {
    const dir = copyCatalog();
    const before = readFileSync(join(dir, 'metrics.json'), 'utf8');
    const failing: GithubClient = { ...client, repository: async () => Promise.reject(new Error('HTTP 403')) };
    const { out, io } = capture();
    expect(await run(['metrics', '--write', '--catalog', dir], io, { githubClient: failing })).toBe(1);
    expect(out.stderr).toContain('GitHub metrics failed; nothing was written');
    expect(readFileSync(join(dir, 'metrics.json'), 'utf8')).toBe(before);
  });

  it('a stale metrics.json fails catalog validation', async () => {
    const dir = copyCatalog();
    const metrics = JSON.parse(readFileSync(join(dir, 'metrics.json'), 'utf8'));
    delete metrics.repositories['google/truth'];
    writeFileSync(join(dir, 'metrics.json'), JSON.stringify(metrics));
    const issues = validateCatalog(await loadCatalogFromDir(dir), await loadSchemas(dir)).map((i) => i.message);
    expect(issues).toContain("metrics: no entry for githubRepo 'google/truth' (run fb metrics --write)");
  });

  describe('--older-than-days (plan 4b)', () => {
    const counting = () => {
      const seen: string[] = [];
      const c: GithubClient = {
        repository: async (name) => (seen.push(name), client.repository(name)),
        latestRelease: (name) => client.latestRelease(name),
      };
      return { seen, c };
    };
    const collectedAt = (dir: string): string => JSON.parse(readFileSync(join(dir, 'metrics.json'), 'utf8')).collectedAt;

    it('keeps a young metrics.json without any request', async () => {
      const dir = copyCatalog();
      const before = readFileSync(join(dir, 'metrics.json'), 'utf8');
      const today = new Date(Date.parse(collectedAt(dir)) + 27 * 86_400_000).toISOString().slice(0, 10);
      const { seen, c } = counting();
      const { out, io } = capture();
      expect(await run(['metrics', '--write', '--older-than-days', '28', '--catalog', dir, '--today', today], io, { githubClient: c })).toBe(0);
      expect(seen).toEqual([]);
      expect(out.stdout).toContain('kept metrics.json collected');
      expect(readFileSync(join(dir, 'metrics.json'), 'utf8')).toBe(before);
    });

    it('refreshes metrics.json once it is old enough', async () => {
      const dir = copyCatalog();
      const today = new Date(Date.parse(collectedAt(dir)) + 28 * 86_400_000).toISOString().slice(0, 10);
      const { seen, c } = counting();
      const { io } = capture();
      expect(await run(['metrics', '--write', '--older-than-days', '28', '--catalog', dir, '--today', today], io, { githubClient: c })).toBe(0);
      expect(seen.length).toBeGreaterThan(0);
      expect(collectedAt(dir)).toBe(today);
    });

    it('refreshes a young metrics.json that misses a githubRepo', async () => {
      const dir = copyCatalog();
      const metrics = JSON.parse(readFileSync(join(dir, 'metrics.json'), 'utf8'));
      delete metrics.repositories['google/truth'];
      writeFileSync(join(dir, 'metrics.json'), JSON.stringify(metrics));
      const { seen, c } = counting();
      const { io } = capture();
      expect(await run(['metrics', '--write', '--older-than-days', '28', '--catalog', dir, '--today', metrics.collectedAt], io, { githubClient: c })).toBe(0);
      expect(seen).toContain('google/truth');
    });

    it('needs --write and a whole number', async () => {
      const { out, io } = capture();
      expect(await run(['metrics', '--older-than-days', '28'], io, { githubClient: client })).toBe(64);
      expect(await run(['metrics', '--write', '--older-than-days', 'x'], io, { githubClient: client })).toBe(64);
      expect(out.stderr).toContain('--older-than-days needs --write.');
      expect(out.stderr).toContain('--older-than-days must be a whole number');
    });
  });

  it('rejects a malformed --today', async () => {
    const { out, io } = capture();
    expect(await run(['metrics', '--today', '7.12.2026'], io, { githubClient: client })).toBe(64);
    expect(out.stderr).toContain('--today must be YYYY-MM-DD');
  });
});

describe('httpGithubClient', () => {
  function fakeFetch(routes: Record<string, { status: number; body?: unknown }>, seen: { url: string; auth?: string }[] = []) {
    return (async (url: string, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      seen.push({ url, ...(headers['authorization'] === undefined ? {} : { auth: headers['authorization'] }) });
      const route = routes[url] ?? { status: 404 };
      return new Response(route.body === undefined ? null : JSON.stringify(route.body), { status: route.status });
    }) as typeof fetch;
  }

  it('maps the repository and the latest release, sending the token', async () => {
    const seen: { url: string; auth?: string }[] = [];
    const github = httpGithubClient({
      token: 'secret',
      retryDelayMs: 0,
      fetch: fakeFetch(
        {
          'https://api.github.com/repos/o/r': {
            status: 200,
            body: { full_name: 'o/r', html_url: 'https://github.com/o/r', stargazers_count: 12, archived: false, disabled: true, pushed_at: '2026-12-06T23:59:59Z' },
          },
          'https://api.github.com/repos/o/r/releases/latest': { status: 200, body: { tag_name: 'v2', published_at: '2026-11-02T10:00:00Z' } },
        },
        seen,
      ),
    });
    expect(await github.repository('o/r')).toEqual({ fullName: 'o/r', url: 'https://github.com/o/r', stars: 12, archived: false, disabled: true, pushedAt: '2026-12-06' });
    expect(await github.latestRelease('o/r')).toEqual({ tag: 'v2', publishedAt: '2026-11-02' });
    expect(seen.every((s) => s.auth === 'Bearer secret')).toBe(true);
  });

  it('returns null for a repository without releases, fails for a missing repository and retries server errors', async () => {
    let calls = 0;
    const flaky = (async (url: string) => {
      if (url.endsWith('/repos/o/flaky')) {
        calls++;
        return calls < 2 ? new Response(null, { status: 502 }) : new Response(JSON.stringify({ full_name: 'o/flaky', html_url: 'u', stargazers_count: 1, pushed_at: '2026-01-01T00:00:00Z' }), { status: 200 });
      }
      return new Response(null, { status: url.endsWith('/forbidden') ? 403 : 404 });
    }) as typeof fetch;
    const github = httpGithubClient({ fetch: flaky, retryDelayMs: 0 });
    expect(await github.latestRelease('o/r')).toBeNull();
    await expect(github.repository('o/missing')).rejects.toThrow(GithubNotFoundError);
    await expect(github.repository('o/missing')).rejects.toThrow('GitHub repository o/missing was not found');
    expect((await github.repository('o/flaky')).stars).toBe(1);
    expect(calls).toBe(2);
    await expect(github.repository('o/forbidden')).rejects.toThrow('HTTP 403');
  });

  it('resolves a lightweight and an annotated tag to its commit, and an unknown tag to null (plan 9i, RN3-3)', async () => {
    const [commit, tagObject] = ['c'.repeat(40), 'd'.repeat(40)];
    const seen: { url: string }[] = [];
    const base = 'https://api.github.com/repos/astral-sh/setup-uv/git';
    const github = httpGithubClient({
      retryDelayMs: 0,
      fetch: fakeFetch(
        {
          [`${base}/ref/tags/v10.4.2`]: { status: 200, body: { ref: 'refs/tags/v10.4.2', object: { type: 'commit', sha: commit } } },
          [`${base}/ref/tags/v10.5.0`]: { status: 200, body: { ref: 'refs/tags/v10.5.0', object: { type: 'tag', sha: tagObject } } },
          [`${base}/tags/${tagObject}`]: { status: 200, body: { object: { type: 'commit', sha: commit } } },
          [`${base}/ref/tags/odd`]: { status: 200, body: { object: { type: 'tree', sha: commit } } },
        },
        seen,
      ),
    });
    expect(await github.tagCommit!('astral-sh/setup-uv', 'v10.4.2')).toBe(commit);
    expect(await github.tagCommit!('astral-sh/setup-uv', 'v10.5.0')).toBe(commit);
    expect(await github.tagCommit!('astral-sh/setup-uv', 'v99.0.0')).toBeNull();
    expect(await github.tagCommit!('astral-sh/setup-uv', 'odd')).toBeNull();
    expect(seen.map((s) => s.url)).toContain(`${base}/tags/${tagObject}`);
  });

  it('retries a GitHub request that times out (RN3-2)', async () => {
    const fetchImpl = hangOnce(() => new Response(JSON.stringify({ tag_name: 'v2', published_at: '2026-11-02T10:00:00Z' }), { status: 200 }));
    const github = httpGithubClient({ fetch: fetchImpl, retryDelayMs: 0, timeoutMs: 10 });
    expect(await github.latestRelease('o/r')).toEqual({ tag: 'v2', publishedAt: '2026-11-02' });
    expect(fetchImpl.calls).toBe(2);
    const stuck = httpGithubClient({ fetch: hangOnce(() => new Response(null), 99), retries: 1, retryDelayMs: 0, timeoutMs: 10 });
    await expect(stuck.latestRelease('o/r')).rejects.toThrow(/releases\/latest: .*(Timeout|abort)/i);
  });
});
