import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { PomClient } from '../src/freshness/maven.ts';
import { collectTargets } from '../src/freshness/targets.ts';
import { loadOptionFiles } from '../src/fs-catalog.ts';
import { run } from '../src/main.ts';
import type { GithubClient } from '../src/metrics/github.ts';
import { fakeClient } from './freshness-fake.ts';
import { fakeNpm } from './npm-fake.ts';
import { fakePypi } from './pypi-fake.ts';

/** GitHub where `google/truth` is archived and every other repository is active. */
const github: GithubClient = {
  async repository(name) {
    return { fullName: name, url: `https://github.com/${name}`, stars: 1, archived: name === 'google/truth', pushedAt: '2026-12-01' };
  },
  async latestRelease() {
    return null;
  },
};
/** Maven Central with no newer release for anything and no relocations. */
const maven = fakeClient({});
const emptyMaven = { ...maven, versions: async () => [] };
const pom: PomClient = { pom: async () => '<project/>' };

function capture() {
  const out = { stdout: '', stderr: '' };
  return { out, io: { stdout: (s: string) => void (out.stdout += s), stderr: (s: string) => void (out.stderr += s) } };
}

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('fb status', () => {
  it('prints the Markdown report of the repository catalog and exits 0 with findings', async () => {
    const { out, io } = capture();
    const env = { GITHUB_TOKEN: undefined };
    expect(await run(['status', '--today', '2026-12-07'], io, { githubClient: github, mavenClient: emptyMaven, pomClient: pom, env })).toBe(0);
    expect(out.stdout).toContain('# Catalog status check (2026-12-07)');
    expect(out.stdout).toContain('- To review: 1');
    expect(out.stdout).toContain('| [google/truth](https://github.com/google/truth) | archived | truth |');
  });

  it('writes --json and --markdown and prints a summary line', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'fb-status-'));
    dirs.push(dir);
    const { out, io } = capture();
    const args = ['status', '--today', '2026-12-07', '--inactive-days', '3', '--json', join(dir, 's.json'), '--markdown', join(dir, 's.md')];
    expect(await run(args, io, { githubClient: github, mavenClient: emptyMaven, pomClient: pom })).toBe(0);
    expect(out.stdout).toMatch(/^status 2026-12-07: 1 to review; \d+ repositories \(1 archived, .*\d+ inactive/);
    const json = JSON.parse(readFileSync(join(dir, 's.json'), 'utf8'));
    expect(json.inactiveDays).toBe(3);
    expect(json.actionable).toBe(1);
    expect(json.repositories.findings.filter((f: { kind: string }) => f.kind === 'inactive').length).toBeGreaterThan(0);
    expect(readFileSync(join(dir, 's.md'), 'utf8')).toContain('no push for 3 days or more');
  });

  it('rejects a malformed --today or --inactive-days', async () => {
    const { out, io } = capture();
    expect(await run(['status', '--today', '7.12.2026'], io, { githubClient: github, mavenClient: emptyMaven, pomClient: pom })).toBe(64);
    expect(await run(['status', '--inactive-days', '0'], io, { githubClient: github, mavenClient: emptyMaven, pomClient: pom })).toBe(64);
    expect(out.stderr).toContain('--today must be YYYY-MM-DD');
    expect(out.stderr).toContain('--inactive-days must be a positive whole number');
  });

  it('checks the Python catalog on PyPI, never on Maven Central or npm (plan 9i, N3)', async () => {
    const { out, io } = capture();
    const fail = async (): Promise<never> => {
      throw new Error('no Maven Central or npm request expected');
    };
    const python = join(import.meta.dirname, '..', '..', '..', 'catalog', 'python');
    const releases: Record<string, Record<string, string>> = {};
    for (const t of collectTargets(await loadOptionFiles(python), 'pypi').targets) {
      if (t.registry === 'pypi') (releases[t.coordinates[0]!] ??= {})[t.version] = '2026-11-01';
    }
    const pypi = fakePypi(Object.fromEntries(Object.entries(releases).map(([name, r]) => [name, { releases: r }])));
    const npm = fakeNpm({});
    const clients = {
      githubClient: github,
      mavenClient: { versions: fail, releasedAt: fail },
      pomClient: { pom: fail },
      npmClient: npm,
      pypiClient: pypi,
    };
    expect(await run(['status', '--catalog', python, '--today', '2026-12-17'], io, clients), out.stderr).toBe(0);
    expect(out.stdout).toMatch(/- PyPI projects: \d+ versions of \d+ projects checked; yanked: 0; archived: 0; deprecated: 0; quarantined: 0; project not found: 0; version not found: 0; errors: 0/);
    expect(pypi.calls.some((c) => c.startsWith('status '))).toBe(true);
    expect(npm.calls).toEqual([]);
  });
});
