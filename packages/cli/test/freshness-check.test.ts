import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { validateCatalog } from '@fb/engine';
import type { Option } from '@fb/engine';
import { PLUGIN_VERSIONS } from '@fb/generator';
import { checkFreshness } from '../src/freshness/check.ts';
import type { GroupResult } from '../src/freshness/check.ts';
import { GENERATOR_PIN_SOURCES, generatorPins } from '../src/freshness/generator-pins.ts';
import type { MavenClient } from '../src/freshness/maven.ts';
import type { CatalogFile } from '../src/freshness/targets.ts';
import { loadCatalogFromDir, loadOptionFiles, loadSchemas } from '../src/fs-catalog.ts';
import { fakeClient } from './freshness-fake.ts';

const TODAY = '2026-12-06';
const OLD = '2026-11-01';

function file(path: string, yaml: string): CatalogFile {
  return { path, text: yaml, option: parse(yaml) as Option };
}

function option(id: string, versions: string, verifiedAt = '2026-12-01'): CatalogFile {
  return file(`options/${id}.yaml`, `id: ${id}\nverifiedAt: "${verifiedAt}"\nversions:\n${versions}`);
}

function groupOf(groups: GroupResult[], coordinate: string, version?: string): GroupResult {
  const found = groups.find((g) => g.coordinates.includes(coordinate) && (version === undefined || g.version === version));
  if (found === undefined) throw new Error(`no group for ${coordinate}`);
  return found;
}

const check = (files: CatalogFile[], client: MavenClient) => checkFreshness(files, client, { today: TODAY, minAgeDays: 3 });

describe('checkFreshness groups', () => {
  it('bumps a coordinate shared by an explicit artifact and an inherited variant version together, with its display mirror', async () => {
    const files = [
      option('lib', `  - label: current\n    version: 1.0.0\n    artifacts:\n      - { groupId: org.lib, artifactId: lib-core }\n`),
      option('other', `  - label: current\n    version: "9"\n    artifacts:\n      - { groupId: org.lib, artifactId: lib-core, version: 1.0.0 }\n`),
      option('mirror', `  - label: current\n    version: 1.0.0\n    artifacts:\n      - { groupId: org.lib, artifactId: lib-extra, bomManaged: true }\n`),
    ];
    const report = await check(files, fakeClient({ 'org.lib:lib-core': { '1.0.0': OLD, '1.0.1': OLD, '1.1.0': OLD } }));
    const group = groupOf(report.groups, 'org.lib:lib-core');
    expect(group).toMatchObject({ status: 'bump', version: '1.0.0', proposed: '1.1.0', proposedReleasedAt: OLD });
    expect(group.targets.map((t) => `${t.optionId}:${t.kind}`)).toEqual(['lib:variant', 'mirror:display', 'other:artifact']);
    expect(report.unchecked).toEqual([{ optionId: 'other', variantLabel: 'current', version: '9', reason: 'unlinked-display' }]);
  });

  it('checks a Gradle plugin through its plugin marker and moves a followsVariant plugin with its variant', async () => {
    const files = [
      option(
        'bdd',
        `  - label: current\n    version: 5.0.0\n    gradlePlugins:\n      - { id: org.bdd.gradle, version: 5.0.0, followsVariant: true }\n` +
          `      - { id: org.tool, version: 1.0.0 }\n      - { id: checkstyle }\n    artifacts:\n      - { groupId: org.bdd, artifactId: bdd-core }\n`,
      ),
    ];
    const report = await check(
      files,
      fakeClient({
        'org.bdd:bdd-core': { '5.0.0': OLD, '5.1.0': OLD, '5.2.0': OLD },
        'org.bdd.gradle:org.bdd.gradle.gradle.plugin': { '5.0.0': OLD, '5.1.0': OLD },
        'org.tool:org.tool.gradle.plugin': { '1.0.0': OLD, '1.0.1': OLD },
      }),
    );
    const bdd = groupOf(report.groups, 'org.bdd:bdd-core');
    expect(bdd).toMatchObject({ status: 'bump', proposed: '5.1.0', coordinates: ['org.bdd.gradle:org.bdd.gradle.gradle.plugin', 'org.bdd:bdd-core'] });
    expect(bdd.targets.map((t) => t.path)).toEqual([
      ['versions', 0, 'version'],
      ['versions', 0, 'gradlePlugins', 0, 'version'],
    ]);
    expect(groupOf(report.groups, 'org.tool:org.tool.gradle.plugin')).toMatchObject({ status: 'bump', proposed: '1.0.1' });
    expect(report.groups).toHaveLength(2);
  });

  it('needs the candidate for every coordinate of a variant', async () => {
    const files = [
      option('pair', `  - label: current\n    version: 2.0.0\n    artifacts:\n      - { groupId: org.p, artifactId: a }\n      - { groupId: org.p, artifactId: b }\n`),
    ];
    const report = await check(
      files,
      fakeClient({ 'org.p:a': { '2.0.0': OLD, '2.0.1': OLD, '2.0.2': OLD }, 'org.p:b': { '2.0.0': OLD, '2.0.1': OLD } }),
    );
    expect(groupOf(report.groups, 'org.p:a')).toMatchObject({ status: 'bump', proposed: '2.0.1', coordinates: ['org.p:a', 'org.p:b'] });
  });

  it('reports pin-only groups and held groups without making them bumps', async () => {
    const files = [
      option(
        'pins',
        `  - label: current\n    version: 1.0.0\n    artifacts:\n      - { groupId: org.x, artifactId: pinned, version: 3.0.0, managedOnly: true }\n` +
          `      - { groupId: org.x, artifactId: held, version: 4.0.0, versionHold: "aligned to x" }\n      - { groupId: org.x, artifactId: core }\n`,
      ),
    ];
    const report = await check(
      files,
      fakeClient({
        'org.x:pinned': { '3.0.0': OLD, '3.0.1': OLD },
        'org.x:held': { '4.0.0': OLD, '4.1.0': OLD },
        'org.x:core': { '1.0.0': OLD },
      }),
    );
    expect(groupOf(report.groups, 'org.x:pinned')).toMatchObject({ status: 'pin', proposed: '3.0.1' });
    expect(groupOf(report.groups, 'org.x:held')).toMatchObject({ status: 'held', proposed: '4.1.0', holds: ['aligned to x'] });
    expect(groupOf(report.groups, 'org.x:core')).toMatchObject({ status: 'up-to-date' });
  });

  it('lets a pin follow a library used directly in the same version', async () => {
    const files = [
      option('lib', `  - label: current\n    version: 33.8.0-jre\n    artifacts:\n      - { groupId: com.google.guava, artifactId: guava }\n`),
      option('pin', `  - label: current\n    version: 1.0.0\n    artifacts:\n      - { groupId: com.google.guava, artifactId: guava, version: 33.8.0-jre, managedOnly: true }\n      - { groupId: org.y, artifactId: y }\n`),
    ];
    const report = await check(
      files,
      fakeClient({ 'com.google.guava:guava': { '33.8.0-jre': OLD, '33.9.0-jre': OLD }, 'org.y:y': { '1.0.0': OLD } }),
    );
    expect(groupOf(report.groups, 'com.google.guava:guava')).toMatchObject({ status: 'bump', proposed: '33.9.0-jre' });
  });
});

describe('checkFreshness candidates', () => {
  it('keeps the qualifier, skips pre-releases and reports a new major line', async () => {
    const files = [option('guava', `  - label: current\n    version: 33.8.0-jre\n    artifacts:\n      - { groupId: g, artifactId: guava }\n`)];
    const report = await check(
      files,
      fakeClient({
        'g:guava': {
          '33.8.0-jre': OLD,
          '33.9.0-android': OLD,
          '33.9.0-jre': OLD,
          '33.10.0-jre-rc1': OLD,
          '35.0.0-jre-rc1': OLD,
          '34.0.0-jre': OLD,
        },
      }),
    );
    expect(groupOf(report.groups, 'g:guava')).toMatchObject({ status: 'bump', proposed: '33.9.0-jre', newLine: '34.0.0-jre' });
  });

  it('stays on major.minor when a coordinate has two catalog versions on one major, and never overtakes', async () => {
    const files = [
      option(
        'log',
        `  - label: current\n    version: 2.26.1\n    artifacts:\n      - { groupId: l, artifactId: log }\n` +
          `  - label: previous\n    version: 2.25.6\n    artifacts:\n      - { groupId: l, artifactId: log }\n`,
      ),
      option(
        'h2',
        `  - label: current\n    version: 1.0.5\n    artifacts:\n      - { groupId: h, artifactId: h2 }\n` +
          `  - label: previous\n    version: 1.0.0\n    artifacts:\n      - { groupId: h, artifactId: h2 }\n`,
      ),
    ];
    const report = await check(
      files,
      fakeClient({
        'l:log': { '2.25.6': OLD, '2.25.7': OLD, '2.26.1': OLD, '2.26.2': OLD, '2.27.0': OLD },
        'h:h2': { '1.0.0': OLD, '1.0.3': OLD, '1.0.5': OLD, '1.0.6': OLD },
      }),
    );
    expect(groupOf(report.groups, 'l:log', '2.25.6')).toMatchObject({ proposed: '2.25.7' });
    expect(groupOf(report.groups, 'l:log', '2.25.6').newLine).toBeUndefined();
    expect(groupOf(report.groups, 'l:log', '2.26.1')).toMatchObject({ proposed: '2.26.2', newLine: '2.27.0' });
    expect(groupOf(report.groups, 'h:h2', '1.0.0')).toMatchObject({ proposed: '1.0.3' });
    expect(groupOf(report.groups, 'h:h2', '1.0.5')).toMatchObject({ proposed: '1.0.6' });
  });

  it('keeps a versionLine (an LTS line) and reports the newer line; a version off its line is an error', async () => {
    const files = [
      option('lts', `  - label: current\n    version: 2.21.9\n    versionLine: "2.21"\n    artifacts:\n      - { groupId: j, artifactId: databind }\n`),
      option('bom', `  - label: current\n    version: "1"\n    artifacts:\n      - { groupId: j, artifactId: bom, version: 2.21.9, versionLine: "2.20" }\n`),
    ];
    const report = await check(
      files,
      fakeClient({
        'j:databind': { '2.21.9': OLD, '2.21.10': OLD, '2.22.0': OLD, '2.23.0': OLD },
        'j:bom': { '2.21.9': OLD, '2.21.10': OLD },
      }),
    );
    expect(groupOf(report.groups, 'j:databind')).toMatchObject({ status: 'bump', proposed: '2.21.10', newLine: '2.23.0' });
    expect(groupOf(report.groups, 'j:bom')).toMatchObject({ status: 'error', errors: ['version 2.21.9 is not on its versionLine 2.20'] });
  });

  it('holds back releases younger than the minimum age and falls back to an older one', async () => {
    const files = [option('fresh', `  - label: current\n    version: 1.0.0\n    artifacts:\n      - { groupId: f, artifactId: f }\n`)];
    const client = fakeClient({ 'f:f': { '1.0.0': OLD, '1.0.1': '2026-12-03', '1.0.2': '2026-12-04', '1.0.3': undefined } });
    const report = await check(files, client);
    expect(groupOf(report.groups, 'f:f')).toMatchObject({
      status: 'bump',
      proposed: '1.0.1',
      heldBack: [{ version: '1.0.3' }, { version: '1.0.2', releasedAt: '2026-12-04' }],
    });

    const young = fakeClient({ 'f:f': { '1.0.0': OLD, '1.0.1': '2026-12-05' } });
    expect(groupOf((await check(files, young)).groups, 'f:f')).toMatchObject({ status: 'held-back', heldBack: [{ version: '1.0.1' }] });
  });

  it('turns a failing coordinate into an error row', async () => {
    const files = [option('gone', `  - label: current\n    version: 1.0.0\n    artifacts:\n      - { groupId: n, artifactId: gone }\n`)];
    const report = await check(files, fakeClient({}));
    expect(groupOf(report.groups, 'n:gone')).toMatchObject({ status: 'error', errors: ['n:gone: HTTP 404'] });
  });
});

describe('checkFreshness report', () => {
  it('lists unchecked variants, stale options and generator constants, deterministically', async () => {
    const files = [
      option('jdk', `  - label: current\n    version: "21"\n    artifacts: []\n`, '2026-08-01'),
      option('lib', `  - label: current\n    version: 1.0.0\n    artifacts:\n      - { groupId: o, artifactId: lib }\n`),
    ];
    const client = fakeClient({ 'o:lib': { '1.0.0': OLD }, 'p:plugin': { '3.0.0': OLD, '3.1.0': OLD } });
    const pins = [
      { key: 'plugin', version: '3.0.0', groupId: 'p', artifactId: 'plugin' },
      { key: 'npm', version: '1.0.0', notOnCentral: 'npm only' },
    ];
    const report = await checkFreshness(files, client, { today: TODAY, minAgeDays: 3, generatorPins: pins });
    expect(report.unchecked).toEqual([{ optionId: 'jdk', variantLabel: 'current', version: '21', reason: 'no-artifacts' }]);
    expect(report.stale).toEqual([{ optionId: 'jdk', verifiedAt: '2026-08-01', ageDays: 127 }]);
    expect(report.generatorPins).toEqual([
      { key: 'plugin', version: '3.0.0', coordinate: 'p:plugin', status: 'bump', proposed: '3.1.0', proposedReleasedAt: OLD, heldBack: [], errors: [] },
      { key: 'npm', version: '1.0.0', status: 'not-checked', heldBack: [], errors: [], note: 'npm only' },
    ]);
    const again = await checkFreshness([...files].reverse(), client, { today: TODAY, minAgeDays: 3, generatorPins: pins });
    expect(JSON.stringify(again)).toBe(JSON.stringify(report));
  });

  it('maps every generator constant', () => {
    expect(Object.keys(GENERATOR_PIN_SOURCES).sort()).toEqual(Object.keys(PLUGIN_VERSIONS).sort());
    expect(generatorPins().find((p) => p.key === 'compiler')).toMatchObject({ artifactId: 'maven-compiler-plugin' });
  });
});

describe('real catalog', () => {
  const dir = join(import.meta.dirname, '..', '..', '..', 'catalog', 'java');

  it('validates with the versionHold field and holds Serenity’s Cucumber BOM with its mirror', async () => {
    expect(validateCatalog(await loadCatalogFromDir(dir), await loadSchemas(dir))).toEqual([]);
    const files = await loadOptionFiles(dir);
    const client: MavenClient = {
      async versions(_g, _a) {
        return [];
      },
      async releasedAt() {
        return OLD;
      },
    };
    const report = await check(files, client);
    const serenityCucumber = groupOf(report.groups, 'io.cucumber:cucumber-bom', '8.0.4');
    expect(serenityCucumber.holds).toHaveLength(1);
    expect(serenityCucumber.targets.map((t) => t.optionId)).toContain('cucumber-picocontainer');
    expect(report.groups.every((g) => g.status === 'up-to-date')).toBe(true);
  });
});
