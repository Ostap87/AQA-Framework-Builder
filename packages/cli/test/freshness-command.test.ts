import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { validateCatalog } from '@fb/engine';
import type { MavenClient } from '../src/freshness/maven.ts';
import { loadCatalogFromDir, loadSchemas } from '../src/fs-catalog.ts';
import { collectTargets } from '../src/freshness/targets.ts';
import { loadOptionFiles } from '../src/fs-catalog.ts';
import { run } from '../src/main.ts';
import type { GithubClient } from '../src/metrics/github.ts';
import { fakeNpm } from './npm-fake.ts';
import { fakePypi } from './pypi-fake.ts';

const CATALOG = join(import.meta.dirname, '..', '..', '..', 'catalog', 'java');
/** The day of the newest changelog entry: a release may not be dated before it, so no fixed date here. */
const TODAY = /^ +date: "?(\d{4}-\d{2}-\d{2})/m.exec(readFileSync(join(CATALOG, 'changelog.yaml'), 'utf8'))![1]!;
const GUAVA = 'com.google.guava:guava';

/** Maven Central with one newer Guava patch (shared by a library option and several pins) and nothing else. */
const client: MavenClient = {
  async versions(g, a) {
    return `${g}:${a}` === GUAVA ? ['33.8.0-jre', '33.8.1-jre', '34.0.0-jre-rc1'] : [];
  },
  async releasedAt() {
    return '2026-11-01';
  },
};

function capture() {
  const out = { stdout: '', stderr: '' };
  return { out, io: { stdout: (s: string) => void (out.stdout += s), stderr: (s: string) => void (out.stderr += s) } };
}

function snapshot(dir: string): Map<string, string> {
  const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile());
  return new Map(files.map((e) => [join(e.parentPath, e.name), readFileSync(join(e.parentPath, e.name), 'utf8')]));
}

const dirs: string[] = [];
function copyCatalog(): string {
  const root = mkdtempSync(join(tmpdir(), 'fb-freshness-'));
  dirs.push(root);
  const dir = join(root, 'java');
  cpSync(CATALOG, dir, { recursive: true });
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

// Each test copies, loads and validates the whole catalog, which is slow under a parallel `npm test`.
describe('fb freshness', { timeout: 30_000 }, () => {
  it('dry run prints the Markdown report, writes the JSON report and leaves the catalog untouched', async () => {
    const dir = copyCatalog();
    const before = snapshot(dir);
    const json = join(dir, '..', 'report.json');
    const { out, io } = capture();
    expect(await run(['freshness', '--catalog', dir, '--today', '2026-12-06', '--json', json], io, { mavenClient: client })).toBe(0);
    expect(snapshot(dir)).toEqual(before);
    expect(out.stdout).toContain('# Catalog freshness check (2026-12-06)');
    expect(out.stdout).toContain('Dry run: nothing was written.');
    expect(out.stdout).toMatch(/\| `com\.google\.guava:guava` \| 33\.8\.0-jre \| 33\.8\.1-jre \| 2026-11-01 \|/);
    const report = JSON.parse(readFileSync(json, 'utf8'));
    expect(report).toMatchObject({ applied: false, catalogVersion: '2026.12.41', nextCatalogVersion: '2026.12.42' });
    expect(report.changedFiles[0]).toBe('catalog.json');
    expect(report.changedFiles.slice(-2)).toEqual(['changelog.yaml', 'CHANGELOG.md']);
  });

  it('--apply bumps every use of a shared coordinate, keeps the rest of each file and validates', async () => {
    const dir = copyCatalog();
    const before = snapshot(dir);
    const { out, io } = capture();
    const md = join(dir, '..', 'report.md');
    expect(await run(['freshness', '--apply', '--catalog', dir, '--markdown', md], io, { mavenClient: client, now: () => new Date(`${TODAY}T10:00:00Z`) })).toBe(0);
    expect(out.stdout).toMatch(new RegExp(`^freshness ${TODAY}: 1 bump\\(s\\) applied`));
    expect(readFileSync(md, 'utf8')).toContain('## Applied bumps');

    const after = snapshot(dir);
    const changed = [...after].filter(([path, text]) => before.get(path) !== text).map(([path]) => path);
    expect(changed.length).toBeGreaterThan(3);
    const changelogFiles = new Set([join(dir, 'changelog.yaml'), join(dir, 'CHANGELOG.md')]);
    expect(changed.filter((path) => changelogFiles.has(path)).sort()).toEqual([...changelogFiles].sort());
    for (const path of changed.filter((p) => !changelogFiles.has(p))) {
      const oldLines = before.get(path)!.split('\n');
      const newLines = after.get(path)!.split('\n');
      expect(newLines).toHaveLength(oldLines.length);
      const diff = newLines.filter((line, i) => line !== oldLines[i]);
      for (const line of diff) expect(line).toMatch(new RegExp(`33\\.8\\.1-jre|verifiedAt: "?${TODAY}|"catalogVersion": "2026\\.12\\.42"`));
    }
    const catalog = await loadCatalogFromDir(dir);
    expect(catalog.catalogVersion).toBe('2026.12.42');
    expect(validateCatalog(catalog, await loadSchemas(dir))).toEqual([]);
    const guavaVersions = catalog.options.flatMap((o) =>
      o.versions.flatMap((v) => v.artifacts.filter((a) => `${a.groupId}:${a.artifactId}` === GUAVA).map((a) => a.version ?? v.version)),
    );
    expect(guavaVersions.length).toBeGreaterThan(3);
    expect(new Set(guavaVersions)).toEqual(new Set(['33.8.1-jre']));
    // R-C6 (plan 5b): the release is recorded in the changelog, with the bump as a note and the version change computed.
    const entry = catalog.changelog!.entries[0]!;
    expect(entry).toMatchObject({ catalogVersion: '2026.12.42', date: TODAY, source: 'freshness bot' });
    expect(entry.summary.en).toBe('Freshness bot: 1 version bump(s) from Maven Central.');
    expect(entry.notes?.map((n) => n.en)).toEqual([expect.stringMatching(/^`com\.google\.guava:guava` 33\.8\.0-jre → 33\.8\.1-jre \(options: .*guava.*\)\.$/)]);
    expect(entry.changes.options?.changed?.map((c) => c.id)).toContain('guava');
    expect(readFileSync(join(dir, 'CHANGELOG.md'), 'utf8')).toContain(`## 2026.12.42 - ${TODAY}`);
    // Copies, rewrites and validates the whole catalog: close to the 5 s default under a parallel `npm test`.
  }, 30_000);

  it('rejects bad arguments with the usage exit code', async () => {
    for (const argv of [['--today', '2026/12/06'], ['--min-age-days', '-1'], ['--bogus']]) {
      const { out, io } = capture();
      expect(await run(['freshness', ...argv], io, { mavenClient: client })).toBe(64);
      expect(out.stderr).toContain('Usage: fb freshness');
    }
  });

  it('checks the Python catalog on PyPI, never on Maven Central or npm, and reports the CI actions and Python minors (plan 9i, N3)', async () => {
    const fail = async (): Promise<never> => {
      throw new Error('no Maven Central or npm request expected');
    };
    const python = join(CATALOG, '..', 'python');
    const releases: Record<string, Record<string, string>> = {};
    for (const t of collectTargets(await loadOptionFiles(python), 'pypi').targets) {
      if (t.registry === 'pypi') (releases[t.coordinates[0]!] ??= {})[t.version] = '2026-11-01';
    }
    const pypi = fakePypi(Object.fromEntries(Object.entries(releases).map(([name, r]) => [name, { releases: r }])));
    const github: GithubClient = {
      async repository() {
        throw new Error('not used');
      },
      async latestRelease() {
        return { tag: 'v99.0.0', publishedAt: '2026-12-01' };
      },
    };
    const endoflife = { pythonCycles: async () => [{ name: '3.14', releaseDate: '2025-10-07', eolFrom: '2030-10-31' }] };
    const npm = fakeNpm({});
    const dir = mkdtempSync(join(tmpdir(), 'fb-freshness-py-'));
    dirs.push(dir);
    const { out, io } = capture();
    const code = await run(['freshness', '--catalog', python, '--today', '2026-12-17', '--markdown', join(dir, 'report.md')], io, {
      mavenClient: { versions: fail, releasedAt: fail },
      npmClient: npm,
      pypiClient: pypi,
      githubClient: github,
      endoflifeClient: endoflife,
      env: {},
    });
    expect(code, out.stderr).toBe(0);
    expect(out.stdout).toMatch(/^freshness 2026-12-17: 0 bump\(s\)/);
    expect(pypi.calls.length).toBeGreaterThan(0);
    expect(npm.calls).toEqual([]);
    const markdown = readFileSync(join(dir, 'report.md'), 'utf8');
    expect(markdown).toContain('## Python CI actions (report-only, edit by hand)');
    expect(markdown).toContain('`astral-sh/setup-uv`');
    expect(markdown).toContain('| 3.14 | yes | 2025-10-07 | 2030-10-31 |  | supported |');
  });
});
