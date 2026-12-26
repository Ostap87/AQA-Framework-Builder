import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import type { Option } from '@fb/engine';
import { applyReport, packageKeyword, plannedEdits, templateNotes } from '../src/freshness/apply.ts';
import { catalogNodeMajors, checkFreshness } from '../src/freshness/check.ts';
import type { GroupResult } from '../src/freshness/check.ts';
import { freshnessCommand, freshnessEntry } from '../src/freshness/command.ts';
import { encodePackageName, githubRepoOf, httpNpmClient, retryAfterMs } from '../src/freshness/npm.ts';
import { renderMarkdown } from '../src/freshness/report.ts';
import type { FullReport } from '../src/freshness/report.ts';
import { collectTargets, groupTargets } from '../src/freshness/targets.ts';
import type { CatalogFile } from '../src/freshness/targets.ts';
import { fakeClient } from './freshness-fake.ts';
import { fakeNpm } from './npm-fake.ts';

const TODAY = '2026-12-14';
const OLD = '2026-11-01';
const NEW = '2026-12-13';

function file(path: string, yaml: string): CatalogFile {
  return { path, text: yaml, option: parse(yaml) as Option };
}

function option(id: string, versions: string, extra = ''): CatalogFile {
  return file(`options/${id}.yaml`, `id: ${id}\nstep: x\nverifiedAt: "2026-12-01"\n${extra}versions:\n${versions}`);
}

const NODE = [22, 24, 26].map((n) =>
  file(`options/build/node-${n}.yaml`, `id: node-${n}\nstep: build\nverifiedAt: "2026-12-01"\nversions:\n  - label: current\n    version: "${n}"\n    artifacts: []\n    packages:\n      - { name: "@types/node", version: ${n}.1.0, dev: true }\n`),
);

function groupOf(groups: GroupResult[], name: string): GroupResult {
  const found = groups.find((g) => g.coordinates.includes(name));
  if (found === undefined) throw new Error(`no group for ${name}`);
  return found;
}

const TYPES_NODE = { versions: { '22.1.0': OLD, '24.1.0': OLD, '26.1.0': OLD } };

describe('npm targets (plan 7i2)', () => {
  it('turns packages and packageManager into npm targets and links the variant version to its packages', () => {
    const files = [
      option('drizzle', `  - label: current\n    version: 1.0.0-rc.6\n    artifacts: []\n    packages:\n      - { name: drizzle-orm, version: 1.0.0-rc.6 }\n      - { name: drizzle-kit, version: 1.0.0-rc.6, dev: true }\n`),
      option('pnpm', `  - label: current\n    version: 12.29.0\n    artifacts: []\n    packageManager: pnpm@12.29.0\n`),
      option('chrome', `  - label: current\n    version: stable\n    artifacts: []\n`),
    ];
    const { targets, unchecked } = collectTargets(files);
    expect(targets.map((t) => `${t.id} ${t.kind} ${t.registry ?? ''} ${t.coordinates.join(',')} ${t.prefix ?? ''}`.trim())).toEqual([
      'options/drizzle.yaml#0.package0 package npm drizzle-orm',
      'options/drizzle.yaml#0.package1 package npm drizzle-kit',
      'options/drizzle.yaml#0 display',
      'options/pnpm.yaml#0.packageManager package npm pnpm pnpm@',
      'options/pnpm.yaml#0 display',
    ]);
    expect(unchecked).toEqual([{ optionId: 'chrome', variantLabel: 'current', version: 'stable', reason: 'no-artifacts' }]);
    const { groups } = groupTargets(targets);
    expect(groups.map((g) => [g.coordinates, g.registry, g.targets.length])).toEqual([
      [['drizzle-kit', 'drizzle-orm'], 'npm', 3],
      [['pnpm'], 'npm', 2],
    ]);
  });

  it('a transitive pin (R-T793) moves with the same package in another option', () => {
    const { targets } = collectTargets([
      option('mysql', `  - label: current\n    version: 3.26.6\n    artifacts: []\n    packages:\n      - { name: mysql2, version: 3.26.6 }\n`),
      option('prisma', `  - label: current\n    version: 7.10.1\n    artifacts: []\n    packages:\n      - { name: prisma, version: 7.10.1 }\n    transitivePins:\n      - { name: mysql2, version: 3.26.6, dependencyOf: prisma }\n`),
    ]);
    const { groups } = groupTargets(targets);
    expect(groups.map((g) => [g.coordinates, g.targets.map((t) => t.path.join('.'))])).toEqual([
      [['mysql2'], ['versions.0.version', 'versions.0.packages.0.version', 'versions.0.transitivePins.0.version']],
      [['prisma'], ['versions.0.version', 'versions.0.packages.0.version']],
    ]);
  });

  it('reads the Node.js majors from the build options with packages', () => {
    expect(catalogNodeMajors([...NODE, option('java-21', `  - label: current\n    version: "21"\n    artifacts: []\n`)])).toEqual([22, 24, 26]);
  });
});

describe('checkFreshness on the npm registry (plan 7i2)', () => {
  const run = (files: CatalogFile[], npm: ReturnType<typeof fakeNpm>, minAgeDays = 3) =>
    checkFreshness([...NODE, ...files], fakeClient({}), { today: TODAY, minAgeDays, npm });

  it('bumps to the newest stable release on the line, skips deprecated and pre-releases, reports a new major', async () => {
    const files = [option('knex', `  - label: current\n    version: 3.3.0\n    artifacts: []\n    packages:\n      - { name: knex, version: 3.3.0 }\n`)];
    const npm = fakeNpm({
      '@types/node': TYPES_NODE,
      knex: { versions: { '3.3.0': OLD, '3.4.0': OLD, '3.5.0': { date: OLD, deprecated: 'broken' }, '3.6.0-next.1': OLD, '4.0.0': OLD } },
    });
    const report = await run(files, npm);
    expect(report.registries).toEqual(['npm']);
    expect(report.nodeMajors).toEqual([22, 24, 26]);
    expect(groupOf(report.groups, 'knex')).toMatchObject({ status: 'bump', registry: 'npm', proposed: '3.4.0', newLine: '4.0.0' });
  });

  it('keeps @types/node of each Node.js option on its own major line', async () => {
    const npm = fakeNpm({ '@types/node': { versions: { '22.1.0': OLD, '22.2.0': OLD, '24.1.0': OLD, '24.3.0': OLD, '26.1.0': OLD } } });
    const report = await run([], npm);
    const proposed = report.groups.filter((g) => g.coordinates[0] === '@types/node').map((g) => `${g.version}->${g.proposed ?? '='}`);
    expect(proposed).toEqual(['22.1.0->22.2.0', '24.1.0->24.3.0', '26.1.0->=']);
  });

  it('never goes above the latest dist-tag for a stable catalog version', async () => {
    const files = [option('lib', `  - label: current\n    version: 2.0.0\n    artifacts: []\n    packages:\n      - { name: lib, version: 2.0.0 }\n`)];
    const npm = fakeNpm({ '@types/node': TYPES_NODE, lib: { versions: { '2.0.0': OLD, '2.1.0': OLD, '2.2.0': OLD }, tags: { latest: '2.1.0' } } });
    expect(groupOf((await run(files, npm)).groups, 'lib')).toMatchObject({ status: 'bump', proposed: '2.1.0' });
  });

  it('stays on the latest dist-tag when the catalog is on it and a newer stable is tagged otherwise', async () => {
    const files = [option('lib', `  - label: current\n    version: 2.1.0\n    artifacts: []\n    packages:\n      - { name: lib, version: 2.1.0 }\n`)];
    const npm = fakeNpm({ '@types/node': TYPES_NODE, lib: { versions: { '2.1.0': OLD, '2.2.0': OLD, '3.0.0': OLD }, tags: { latest: '2.1.0', next: '2.2.0' } } });
    const lib = groupOf((await run(files, npm)).groups, 'lib');
    expect(lib.status).toBe('up-to-date');
    expect(lib.proposed).toBeUndefined();
    expect(lib.newLine).toBeUndefined();
  });

  it('moves a pre-release pin to a later candidate or the stable release, never down to the older stable line', async () => {
    const files = [
      option(
        'drizzle',
        `  - label: current\n    version: 1.0.0-rc.6\n    artifacts: []\n    packages:\n      - { name: drizzle-orm, version: 1.0.0-rc.6 }\n      - { name: drizzle-kit, version: 1.0.0-rc.6, dev: true }\n`,
      ),
    ];
    const versions = { '0.45.2': OLD, '1.0.0-rc.5-ab785fc': OLD, '1.0.0-rc.6': OLD, '1.0.0-rc.9': OLD, '1.0.0-rc.10': OLD, '1.1.0-rc.1': OLD };
    const npm = fakeNpm({
      '@types/node': TYPES_NODE,
      'drizzle-orm': { versions, tags: { latest: '0.45.2' } },
      'drizzle-kit': { versions: { ...versions, '1.0.0-rc.11': OLD }, tags: { latest: '0.31.0' } },
    });
    const group = groupOf((await run(files, npm)).groups, 'drizzle-orm');
    expect(group).toMatchObject({ status: 'bump', proposed: '1.0.0-rc.10' });
    expect(group.targets.map((t) => t.kind)).toEqual(['display', 'package', 'package']);
    expect(group.notes).toEqual([
      'the packages of this group differ: drizzle-kit 1.0.0-rc.11, drizzle-orm 1.0.0-rc.10; the group moves only to a version every package has',
    ]);

    const stable = fakeNpm({
      '@types/node': TYPES_NODE,
      'drizzle-orm': { versions: { ...versions, '1.0.0': OLD } },
      'drizzle-kit': { versions: { ...versions, '1.0.0': OLD } },
    });
    expect(groupOf((await run(files, stable)).groups, 'drizzle-orm')).toMatchObject({ status: 'bump', proposed: '1.0.0' });
  });

  it('skips a release whose engines.node drops a Node.js major of the catalog', async () => {
    const files = [option('lib', `  - label: current\n    version: 1.0.0\n    artifacts: []\n    packages:\n      - { name: lib, version: 1.0.0 }\n`)];
    const npm = fakeNpm({
      '@types/node': TYPES_NODE,
      lib: { versions: { '1.0.0': { date: OLD, node: '>=20' }, '1.1.0': { date: OLD, node: '^20.19.0 || >=22.12.0' }, '1.2.0': { date: OLD, node: '>=24' } } },
    });
    const group = groupOf((await run(files, npm)).groups, 'lib');
    expect(group).toMatchObject({ status: 'bump', proposed: '1.1.0', engines: [{ version: '1.2.0', node: '>=24', drops: [22] }] });

    const only = fakeNpm({ '@types/node': TYPES_NODE, lib: { versions: { '1.0.0': { date: OLD, node: '>=20' }, '1.2.0': { date: OLD, node: '>=24' } } } });
    expect(groupOf((await run(files, only)).groups, 'lib')).toMatchObject({ status: 'engines' });
  });

  it('holds back a release younger than --min-age-days (time of the full metadata) and reports a missing package', async () => {
    const files = [
      option('lib', `  - label: current\n    version: 1.0.0\n    artifacts: []\n    packages:\n      - { name: lib, version: 1.0.0 }\n`),
      option('gone', `  - label: current\n    version: 1.0.0\n    artifacts: []\n    packages:\n      - { name: gone, version: 1.0.0 }\n`),
    ];
    const npm = fakeNpm({ '@types/node': TYPES_NODE, lib: { versions: { '1.0.0': OLD, '1.0.1': NEW } } });
    const report = await run(files, npm);
    expect(groupOf(report.groups, 'lib')).toMatchObject({ status: 'held-back', heldBack: [{ version: '1.0.1', releasedAt: NEW }] });
    expect(groupOf(report.groups, 'gone')).toMatchObject({ status: 'error', errors: ['gone: npm package gone was not found'] });
  });

  it('bumps a packageManager through its npm package and keeps the name@ prefix on --apply', async () => {
    const files = [option('yarn', `  - label: current\n    version: 4.19.0\n    artifacts: []\n    packageManager: yarn@4.19.0\n`)];
    const npm = fakeNpm({ '@types/node': TYPES_NODE, '@yarnpkg/cli-dist': { versions: { '4.19.0': OLD, '4.20.0': OLD } } });
    const report = await run(files, npm);
    expect(groupOf(report.groups, '@yarnpkg/cli-dist')).toMatchObject({ status: 'bump', proposed: '4.20.0' });
    expect(plannedEdits(report).get('options/yarn.yaml')).toEqual([
      { path: ['versions', 0, 'version'], value: '4.20.0' },
      { path: ['versions', 0, 'packageManager'], value: 'yarn@4.20.0' },
      { path: ['verifiedAt'], value: TODAY },
    ]);
    const applied = applyReport([...NODE, ...files], report).find((f) => f.option.id === 'yarn')!;
    expect(applied.option.versions![0]).toMatchObject({ version: '4.20.0', packageManager: 'yarn@4.20.0' });
  });
});

describe('npm reports (plan 7i2)', () => {
  it('renders npm wording and sections only for a catalog with packages, and changelog text from the npm registry', async () => {
    const files = [option('lib', `  - label: current\n    version: 1.0.0\n    artifacts: []\n    packages:\n      - { name: lib, version: 1.0.0 }\n`)];
    const npm = fakeNpm({ '@types/node': TYPES_NODE, lib: { versions: { '1.0.0': { date: OLD, node: '>=20' }, '1.1.0': OLD, '1.2.0': { date: OLD, node: '>=24' } } } });
    const checked = await checkFreshness([...NODE, ...files], fakeClient({}), { today: TODAY, minAgeDays: 3, npm });
    const report: FullReport = { ...checked, catalogVersion: '2026.12.9', applied: false, changedFiles: [], reviewNotes: [] };
    const md = renderMarkdown(report);
    expect(md).toContain('npm registry versions of every catalog package');
    expect(md).toContain('`engines.node` keeps the Node.js majors of the catalog: 22, 24, 26');
    expect(md).toContain('| `lib` | 1.0.0 | 1.2.0 | >=24 | 22 | lib |');
    expect(md).toContain('| Package | Catalog | New | Released | Options |');
    expect(md).not.toContain('Generator constants');
    expect(freshnessEntry(checked, TODAY).summary).toEqual({
      en: 'Freshness bot: 1 version bump(s) from the npm registry.',
      uk: 'Бот свіжості: оновлено версій із реєстру npm: 1.',
    });
  });

  it('notes template lines that mention the old version of a bumped package', async () => {
    const files = [option('runner', `  - label: current\n    version: 1.65.2\n    artifacts: []\n    packages:\n      - { name: "@playwright/test", version: 1.65.2, dev: true }\n`)];
    const npm = fakeNpm({ '@types/node': TYPES_NODE, '@playwright/test': { versions: { '1.65.2': OLD, '1.66.0': OLD } } });
    const checked = await checkFreshness([...NODE, ...files], fakeClient({}), { today: TODAY, minAgeDays: 3, npm });
    expect(packageKeyword('@playwright/test')).toBe('playwright');
    const notes = templateNotes(
      [
        { path: 'templates/typescript/ci/ci.yml.hbs', text: 'image: mcr.microsoft.com/playwright:v1.65.2-noble\nversion: 1.65.2\n' },
        { path: 'templates/typescript/core/README.md.hbs', text: 'Playwright 1.65.20 is not it\n' },
      ],
      checked,
    );
    expect(notes).toEqual([
      {
        optionId: 'runner',
        file: 'templates/typescript/ci/ci.yml.hbs',
        line: 1,
        message: 'still mentions 1.65.2 (now 1.66.0): image: mcr.microsoft.com/playwright:v1.65.2-noble',
      },
    ]);
  });
});

describe('fb freshness --catalog with npm packages (plan 7i2)', () => {
  let tmp: string | undefined;
  afterEach(() => {
    if (tmp !== undefined) rmSync(tmp, { recursive: true, force: true });
    tmp = undefined;
  });

  it('applies npm bumps: versions, verifiedAt, catalogVersion and a changelog entry; skips the generator constants', async () => {
    tmp = mkdtempSync(join(tmpdir(), 'fb-npm-'));
    const dir = join(tmp, 'catalog');
    cpSync(join(import.meta.dirname, '..', '..', '..', 'catalog', 'typescript'), dir, { recursive: true });
    const knex = readFileSync(join(dir, 'options', 'db', 'knex.yaml'), 'utf8');
    // Every other package of the copy is up to date: the fake answers each with its catalog version only.
    const catalogPackages = new Map<string, Set<string>>();
    const { loadOptionFiles } = await import('../src/fs-catalog.ts');
    for (const t of collectTargets(await loadOptionFiles(dir)).targets) {
      if (t.registry === 'npm') catalogPackages.set(t.coordinates[0]!, (catalogPackages.get(t.coordinates[0]!) ?? new Set()).add(t.version));
    }
    const packages = Object.fromEntries([...catalogPackages].map(([name, versions]) => [name, { versions: Object.fromEntries([...versions].map((v) => [v, OLD])) }]));
    // The test copies the real catalog, so it reads what it depends on from the copy instead of fixing it here: the
    // current Knex version, and a --today that is not before the newest changelog entry or Knex's verifiedAt (a later
    // catalog would otherwise make the new changelog entry dated before an older one).
    const current = [...catalogPackages.get('knex')!][0]!;
    const [major, minor, patch] = current.split('.').map(Number);
    const next = `${major}.${minor}.${patch! + 1}`;
    const changelogDates = [...readFileSync(join(dir, 'changelog.yaml'), 'utf8').matchAll(/^\s+date: (\d{4}-\d{2}-\d{2})/gm)].map((m) => m[1]!);
    const knexVerifiedAt = /^verifiedAt: "(\d{4}-\d{2}-\d{2})"/m.exec(knex)![1]!;
    const today = [TODAY, knexVerifiedAt, ...changelogDates].sort().at(-1)!;
    packages['knex'] = { versions: { [current]: OLD, [next]: OLD } };
    const maven = fakeClient({});
    const out: string[] = [];
    const json = join(tmp, 'fresh.json');
    mkdirSync(join(tmp, 'templates'), { recursive: true });
    const code = await freshnessCommand(['--apply', '--catalog', dir, '--today', today, '--json', json, '--markdown', join(tmp, 'fresh.md')], {
      defaultCatalogDir: dir,
      client: maven,
      npm: fakeNpm(packages),
      stdout: (t) => out.push(t),
    });
    expect(code).toBe(0);
    expect(maven.calls).toEqual([]);
    expect(out.join('')).toMatch(new RegExp(`^freshness ${today}: 1 bump\\(s\\) applied, 0 pin\\(s\\), 0 held, 0 held back, 0 held for engines, 0 error\\(s\\)`));
    const report = JSON.parse(readFileSync(json, 'utf8')) as FullReport;
    expect(report.generatorPins).toEqual([]);
    expect(report.changedFiles).toEqual(['catalog.json', 'options/db/knex.yaml', 'changelog.yaml', 'CHANGELOG.md']);
    const after = readFileSync(join(dir, 'options', 'db', 'knex.yaml'), 'utf8');
    expect(after).toBe(knex.replaceAll(`version: ${current}`, `version: ${next}`).replace(/^verifiedAt: "[^"]*"/m, `verifiedAt: "${today}"`));
    expect(report.reviewNotes.some((n) => n.optionId === 'knex' && n.message.startsWith(`still mentions ${current}`))).toBe(true);
    const version = JSON.parse(readFileSync(join(dir, 'catalog.json'), 'utf8')).catalogVersion as string;
    expect(version).toBe(report.nextCatalogVersion);
    expect(readFileSync(join(dir, 'changelog.yaml'), 'utf8')).toContain(`\`knex\` ${current} → ${next} (options: knex).`);
  });
});

describe('httpNpmClient (plan 7i2)', () => {
  const response = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

  it('encodes scoped names, asks for the abbreviated metadata and reads time from the full metadata', async () => {
    const urls: string[] = [];
    const accepts: (string | undefined)[] = [];
    const client = httpNpmClient({
      retryDelayMs: 0,
      downloadsIntervalMs: 0,
      fetch: (async (url: string, init?: RequestInit) => {
        urls.push(url);
        accepts.push((init?.headers as Record<string, string>)['accept']);
        if (url.endsWith('/1.66.0')) return response(200, { version: '1.66.0', repository: { url: 'git+https://github.com/microsoft/playwright.git' } });
        if (url.includes('downloads')) return response(200, { downloads: 42, package: '@playwright/test' });
        return (init?.headers as Record<string, string>)['accept']
          ? response(200, { 'dist-tags': { latest: '1.66.0' }, versions: { '1.66.0': { version: '1.66.0', engines: { node: '>=20' } }, '1.0.0': { version: '1.0.0', deprecated: 'old' } } })
          : response(200, { time: { '1.66.0': '2026-12-10T19:55:20.615Z' } });
      }) as typeof fetch,
    });
    expect(await client.packument('@playwright/test')).toEqual({
      name: '@playwright/test',
      distTags: { latest: '1.66.0' },
      versions: [{ version: '1.66.0', node: '>=20' }, { version: '1.0.0', deprecated: 'old' }],
    });
    expect(await client.releasedAt('@playwright/test', '1.66.0')).toBe('2026-12-10');
    expect(await client.manifest('@playwright/test', '1.66.0')).toEqual({ version: '1.66.0', githubRepo: 'microsoft/playwright' });
    expect(await client.weeklyDownloads(['@playwright/test'])).toEqual(new Map([['@playwright/test', 42]]));
    expect(urls).toEqual([
      'https://registry.npmjs.org/@playwright%2Ftest',
      'https://registry.npmjs.org/@playwright%2Ftest',
      'https://registry.npmjs.org/@playwright%2Ftest/1.66.0',
      'https://api.npmjs.org/downloads/point/last-week/@playwright/test',
    ]);
    expect(accepts[0]).toBe('application/vnd.npm.install-v1+json');
    expect(accepts[1]).toBeUndefined();
  });

  it('retries 429 and 5xx, then answers 404 as not found', async () => {
    const statuses = [429, 503, 200];
    let calls = 0;
    const client = httpNpmClient({
      retryDelayMs: 0,
      fetch: (async () => {
        const status = statuses[calls++]!;
        return status === 200 ? response(200, { 'dist-tags': {}, versions: {} }) : response(status, {}, { 'retry-after': '1' });
      }) as typeof fetch,
    });
    expect(await client.packument('lib')).toEqual({ name: 'lib', distTags: {}, versions: [] });
    expect(calls).toBe(3);
    const missing = httpNpmClient({ retryDelayMs: 0, fetch: (async () => response(404, { error: 'Not found' })) as typeof fetch });
    await expect(missing.packument('gone')).rejects.toThrow('npm package gone was not found');
    expect(await missing.manifest('gone', '1.0.0')).toBeUndefined();
  });

  it('asks for unscoped downloads in bulk and for scoped ones one by one', async () => {
    const urls: string[] = [];
    const client = httpNpmClient({
      retryDelayMs: 0,
      downloadsIntervalMs: 0,
      fetch: (async (url: string) => {
        urls.push(url);
        if (url.endsWith('/knex,zod')) return response(200, { knex: { downloads: 1, package: 'knex' }, zod: { downloads: 2, package: 'zod' } });
        return response(200, { downloads: 3, package: '@types/node' });
      }) as typeof fetch,
    });
    expect(await client.weeklyDownloads(['knex', '@types/node', 'zod'])).toEqual(new Map([['knex', 1], ['zod', 2], ['@types/node', 3]]));
    expect(urls).toEqual(['https://api.npmjs.org/downloads/point/last-week/knex,zod', 'https://api.npmjs.org/downloads/point/last-week/@types/node']);
    const gap = httpNpmClient({ retryDelayMs: 0, downloadsIntervalMs: 0, fetch: (async () => response(200, { knex: null, zod: { downloads: 1 } })) as typeof fetch });
    await expect(gap.weeklyDownloads(['knex', 'zod'])).rejects.toThrow('no download count for knex');
  });

  it('reads GitHub repositories, encodes names and Retry-After', () => {
    expect(githubRepoOf({ url: 'git://github.com/knex/knex.git' })).toBe('knex/knex');
    expect(githubRepoOf('github:pnpm/pnpm')).toBe('pnpm/pnpm');
    expect(githubRepoOf('https://github.com/yarnpkg/berry/tree/master/packages/yarnpkg-cli')).toBe('yarnpkg/berry');
    expect(githubRepoOf({ url: 'https://gitlab.com/a/b.git' })).toBeUndefined();
    expect(githubRepoOf('git@github.com:o/r.git')).toBe('o/r');
    expect(githubRepoOf('git+ssh://git@github.com/o/r.git')).toBe('o/r');
    expect(githubRepoOf('https://www.github.com/o/r.js#readme')).toBe('o/r.js');
    // Anchored host, valid owner and name only: the result goes into GitHub API paths (plan 9i, security review RN3-8).
    for (const bad of [
      'https://api.github.com/repos/o/r',
      'https://docs.github.com/en/actions',
      'https://evil.com/github.com/o/r',
      'https://github.com.evil.com/o/r',
      'https://github.com/o/..',
      'https://github.com/o/.',
      'https://github.com/o_x/r',
      'https://github.com/o.x/r',
      'https://github.com/%2e%2e/r',
      '../r',
    ]) {
      expect(githubRepoOf(bad), bad).toBeUndefined();
    }
    expect(encodePackageName('@types/node')).toBe('@types%2Fnode');
    expect(retryAfterMs('2')).toBe(2000);
    expect(retryAfterMs(null)).toBeUndefined();
  });
});
