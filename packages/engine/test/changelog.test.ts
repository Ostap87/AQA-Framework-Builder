import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Catalog, Option, Step } from '../src/types.ts';
import {
  catalogSnapshot,
  changelogSince,
  compareCatalogVersions,
  diffSnapshots,
  emptySnapshot,
  groupChanges,
  headlineVersions,
  optionsChangedSince,
  pendingChanges,
  replayChangelog,
  validateChangelog,
} from '../src/changelog.ts';
import type { ChangelogEntry } from '../src/changelog.ts';
import { validateCatalog } from '../src/catalog-validate.ts';

const i18n = (s: string) => ({ en: s, uk: s });

function step(id: string, order: number): Step {
  return { id, order, title: i18n(id), select: 'single', required: false };
}

function option(id: string, over: Partial<Option> = {}): Option {
  return {
    id,
    step: 'web',
    name: id.toUpperCase(),
    summary: i18n('summary'),
    details: i18n('details'),
    status: 'active',
    pricing: { model: 'free' },
    license: { spdx: 'MIT' },
    depth: 'full',
    module: 'ui',
    versions: [{ label: 'current', version: '1.0.0', artifacts: [] }],
    verifiedAt: '2026-12-03',
    sourceUrls: ['https://example.com'],
    ...over,
  };
}

function catalog(over: Partial<Catalog> = {}): Catalog {
  return { catalogVersion: '2026.12.1', language: 'java', steps: [step('web', 1)], options: [option('selenium')], ...over };
}

/** The changelog entry that records `to` after `from` (or from nothing). */
function entry(version: string, date: string, to: Catalog, from?: Catalog): ChangelogEntry {
  const changes = diffSnapshots(from === undefined ? emptySnapshot() : catalogSnapshot(from), catalogSnapshot(to));
  return { catalogVersion: version, date, source: 'test', summary: i18n(`release ${version}`), changes };
}

describe('catalog versions', () => {
  it('compares numerically per segment', () => {
    expect(compareCatalogVersions('2026.12.9', '2026.12.10')).toBe(-1);
    expect(compareCatalogVersions('2026.12.10', '2026.12.9')).toBe(1);
    expect(compareCatalogVersions('2027.1.0', '2026.12.21')).toBe(1);
    expect(compareCatalogVersions('2026.12.0', '2026.12.0')).toBe(0);
  });

  it('lists headline versions once each, newest first (natural order)', () => {
    const o = option('x', {
      versions: [
        { label: 'previous', version: '1.9.0', artifacts: [] },
        { label: 'current', version: '1.10.0', artifacts: [] },
        { label: 'newer', version: '1.10.0', artifacts: [] },
      ],
    });
    expect(headlineVersions(o)).toEqual(['1.10.0', '1.9.0']);
  });

  it('tolerates a malformed option without versions so validation can report it', () => {
    const broken = { ...option('x'), versions: undefined } as unknown as Option;
    expect(headlineVersions(broken)).toEqual([]);
    const schemaDir = join(import.meta.dirname, '..', '..', '..', 'catalog', 'java', 'schema');
    const read = (name: string) => JSON.parse(readFileSync(join(schemaDir, name), 'utf8')) as object;
    const schemas = { option: read('option.schema.json'), step: read('step.schema.json'), changelog: read('changelog.schema.json') };
    const messages = validateCatalog(catalog({ options: [broken] }), schemas).map((i) => i.message);
    expect(messages).toEqual(expect.arrayContaining([expect.stringMatching(/must have required property 'versions'/)]));
  });
});

describe('diffSnapshots', () => {
  it('records added, removed and changed options and ids', () => {
    const before = catalog({
      options: [option('selenium'), option('old', { name: 'Old tool' }), option('gson', { step: 'json' })],
      starters: [],
    });
    const after = catalog({
      steps: [step('web', 1), step('secrets', 2)],
      options: [
        option('selenium', { versions: [{ label: 'current', version: '4.40.0', artifacts: [] }] }),
        option('gson', { step: 'data', status: 'deprecated', deprecatedNote: i18n('Use Jackson.') }),
        option('gitleaks', { step: 'secrets', name: 'Gitleaks', status: 'hidden' }),
      ],
    });
    expect(diffSnapshots(catalogSnapshot(before), catalogSnapshot(after))).toEqual({
      steps: { added: ['secrets'] },
      options: {
        added: [{ id: 'gitleaks', name: 'Gitleaks', step: 'secrets', status: 'hidden', versions: ['1.0.0'] }],
        changed: [
          {
            id: 'gson',
            name: 'GSON',
            status: { from: 'active', to: 'deprecated' },
            note: i18n('Use Jackson.'),
            step: { from: 'json', to: 'data' },
          },
          { id: 'selenium', name: 'SELENIUM', versions: { from: ['1.0.0'], to: ['4.40.0'] } },
        ],
        removed: [{ id: 'old', name: 'Old tool', step: 'web' }],
      },
    });
  });

  it('is empty for equal catalogs, ignoring names and texts', () => {
    const a = catalog();
    const b = catalog({ options: [option('selenium', { name: 'Renamed', summary: i18n('new text') })] });
    expect(diffSnapshots(catalogSnapshot(a), catalogSnapshot(b))).toEqual({});
  });
});

describe('replay and validation', () => {
  const v0 = catalog({ catalogVersion: '2026.12.0' });
  const v1 = catalog({
    catalogVersion: '2026.12.1',
    options: [option('selenium', { versions: [{ label: 'current', version: '2.0.0', artifacts: [] }] }), option('playwright')],
    presets: [{ id: 'finance', order: 1, title: i18n('F'), summary: i18n('F'), notes: [], recommends: [], harnessCombo: 'x' }],
  });
  const entries = [entry('2026.12.1', '2026-12-05', v1, v0), entry('2026.12.0', '2026-12-04', v0)];

  it('replays the entries into the current catalog', () => {
    const { snapshot, issues } = replayChangelog(entries);
    expect(issues).toEqual([]);
    expect(diffSnapshots(snapshot, catalogSnapshot(v1))).toEqual({});
    expect(validateChangelog({ ...v1, changelog: { entries } })).toEqual([]);
    expect(pendingChanges({ ...v1, changelog: { entries } })).toEqual({});
  });

  it('fails when the catalog changed without a new entry', () => {
    const v2 = { ...v1, options: [...v1.options, option('cypress')], changelog: { entries } };
    expect(pendingChanges(v2)).toEqual({ options: { added: [expect.objectContaining({ id: 'cypress' })] } });
    expect(validateChangelog(v2)).toEqual([expect.stringMatching(/differs from its changelog \(1 unrecorded change\(s\): option cypress added\)/)]);
  });

  it('fails when catalogVersion is bumped without an entry', () => {
    expect(validateChangelog({ ...v1, catalogVersion: '2026.12.2', changelog: { entries } })).toEqual([
      'catalogVersion 2026.12.2 has no changelog entry (newest: 2026.12.1); run fb changelog add',
    ]);
  });

  it('fails on order, dates and inconsistent records', () => {
    const swapped = [entries[1]!, entries[0]!];
    expect(validateChangelog({ ...v1, changelog: { entries: swapped } })).toEqual(
      expect.arrayContaining([
        '2026.12.1 must come after 2026.12.0: entries are newest first, one per version',
        '2026.12.0 is dated before the older 2026.12.1',
      ]),
    );
    const wrongFrom: ChangelogEntry = {
      ...entries[0]!,
      changes: { options: { changed: [{ id: 'selenium', name: 'S', versions: { from: ['9.9'], to: ['2.0.0'] } }], added: entries[0]!.changes.options!.added! }, presets: { added: ['finance'] } },
    };
    expect(validateChangelog({ ...v1, changelog: { entries: [wrongFrom, entries[1]!] } })).toEqual([
      '2026.12.1: option \'selenium\' versions from [9.9] but they were [1.0.0]',
    ]);
  });

  it('is part of validateCatalog, with the schema', () => {
    const schemaDir = join(import.meta.dirname, '..', '..', '..', 'catalog', 'java', 'schema');
    const read = (name: string) => JSON.parse(readFileSync(join(schemaDir, name), 'utf8')) as object;
    const schemas = { option: read('option.schema.json'), step: read('step.schema.json'), changelog: read('changelog.schema.json') };
    const good = { ...v1, presets: [], changelog: { entries: [entry('2026.12.1', '2026-12-05', { ...v1, presets: [] }, v0), entries[1]!] } };
    expect(validateCatalog(good, schemas)).toEqual([]);
    const bad = { ...good, catalogVersion: '2026.12.2', changelog: { entries: [{ ...good.changelog.entries[0]!, date: 'today' }, entries[1]!] } };
    const messages = validateCatalog(bad, schemas).map((i) => i.message);
    expect(messages).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^changelog \/entries\/0\/date must match pattern/),
        'changelog: 2026.12.1: date must be formatted YYYY-MM-DD',
        'changelog: catalogVersion 2026.12.2 has no changelog entry (newest: 2026.12.1); run fb changelog add',
      ]),
    );
  });
});

describe('queries', () => {
  const changelog = {
    entries: [
      {
        catalogVersion: '2026.12.10',
        date: '2026-12-06',
        source: 't',
        summary: i18n('s'),
        changes: { options: { removed: [{ id: 'gone', name: 'Gone', step: 'web' }] } },
      },
      {
        catalogVersion: '2026.12.9',
        date: '2026-12-06',
        source: 't',
        summary: i18n('s'),
        changes: { options: { changed: [{ id: 'gson', name: 'Gson', status: { from: 'active' as const, to: 'deprecated' as const } }] } },
      },
      { catalogVersion: '2026.12.8', date: '2026-12-05', source: 't', summary: i18n('s'), changes: {} },
    ],
  };

  it('lists entries newer than a version (numeric order) and all for a non-version', () => {
    expect(changelogSince(changelog, '2026.12.9').map((e) => e.catalogVersion)).toEqual(['2026.12.10']);
    expect(changelogSince(changelog, '2026.12.10')).toEqual([]);
    expect(changelogSince(changelog, 'unknown')).toHaveLength(3);
  });

  it('finds the chosen options changed or removed since a version', () => {
    expect(optionsChangedSince(changelog, '2026.12.8', ['selenium', 'gone', 'gson'])).toEqual([
      { id: 'gone', name: 'Gone', removed: true },
      { id: 'gson', name: 'Gson', removed: false },
    ]);
    expect(optionsChangedSince(changelog, '2026.12.9', ['gson'])).toEqual([]);
  });

  it('groups changes as Keep a Changelog does', () => {
    const grouped = groupChanges({
      steps: { added: ['secrets'] },
      options: {
        changed: [
          { id: 'gson', name: 'Gson', status: { from: 'active', to: 'deprecated' }, note: i18n('Use Jackson.') },
          { id: 'x', name: 'X', status: { from: 'hidden', to: 'active' }, versions: { from: ['1'], to: ['2'] } },
        ],
        removed: [{ id: 'old', name: 'Old', step: 'web' }],
      },
    });
    expect(grouped.added.steps).toEqual(['secrets']);
    expect(grouped.deprecated).toEqual([{ id: 'gson', name: 'Gson', note: i18n('Use Jackson.') }]);
    expect(grouped.changed.status).toEqual([{ id: 'x', name: 'X', from: 'hidden', to: 'active' }]);
    expect(grouped.changed.versions).toEqual([{ id: 'x', name: 'X', from: ['1'], to: ['2'] }]);
    expect(grouped.removed.options).toEqual([{ id: 'old', name: 'Old', step: 'web' }]);
  });

  it('groups a hand-recorded output change (R-P644) and lists it among the options changed since a version', () => {
    const changes = { options: { changed: [{ id: 'snmp', name: 'SNMP', output: true as const }] } };
    expect(groupChanges(changes).changed.output).toEqual([{ id: 'snmp', name: 'SNMP' }]);
    const log = { entries: [{ catalogVersion: '2026.12.10', date: '2026-12-20', source: 't', summary: i18n('s'), changes }] };
    expect(optionsChangedSince(log, '2026.12.9', ['snmp'])).toEqual([{ id: 'snmp', name: 'SNMP', removed: false }]);
  });
});
