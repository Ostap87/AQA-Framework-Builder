import type { Catalog, I18n, Option, OptionId } from './types.ts';

/** An option a catalog release added. `note` is the deprecation note when it was added as deprecated. */
export interface ChangelogOptionAdded {
  id: OptionId;
  name: string;
  step: string;
  status: Option['status'];
  /** Headline versions: the distinct `version` values of the option's variants, newest first. */
  versions: string[];
  note?: I18n;
}

export interface ChangelogOptionRemoved {
  id: OptionId;
  name: string;
  step: string;
}

/** What a release changed in an existing option; at least one of `versions`, `status`, `step` and `output` is present. */
export interface ChangelogOptionChanged {
  id: OptionId;
  /** The option's name after the release (read only, not compared). */
  name: string;
  versions?: { from: string[]; to: string[] };
  status?: { from: Option['status']; to: Option['status'] };
  /** The option's `deprecatedNote` when the release deprecated it (read only, not compared). */
  note?: I18n;
  step?: { from: string; to: string };
  /**
   * The release changed the option's generated output (its templates), not its catalog data (plan 9i, R-P644). The
   * catalog cannot show this, so `fb changelog add --output-changed <id>` records it; `--amend` keeps it.
   */
  output?: true;
}

export interface ChangelogIdChanges {
  added?: string[];
  removed?: string[];
}

/** The tracked difference between two catalog states (R-C2). Empty parts are left out. */
export interface CatalogChanges {
  steps?: ChangelogIdChanges;
  starters?: ChangelogIdChanges;
  presets?: ChangelogIdChanges;
  options?: {
    added?: ChangelogOptionAdded[];
    changed?: ChangelogOptionChanged[];
    removed?: ChangelogOptionRemoved[];
  };
}

/** One catalog release (`catalogVersion`) in `changelog.yaml`. */
export interface ChangelogEntry {
  catalogVersion: string;
  /** Release date, YYYY-MM-DD. */
  date: string;
  /** Who made the release, e.g. "plan 5a" or "freshness bot". */
  source: string;
  summary: I18n;
  notes?: I18n[];
  /** Computed by `fb changelog add` from the catalog; never edited by hand. */
  changes: CatalogChanges;
}

/** The catalog's changelog (`changelog.yaml`, plan 5b): entries newest first. */
export interface CatalogChangelog {
  entries: ChangelogEntry[];
}

export interface SnapshotOption {
  name: string;
  step: string;
  status: Option['status'];
  versions: string[];
  note?: I18n;
}

/** The tracked facts of a catalog state (R-C2). */
export interface CatalogSnapshot {
  steps: string[];
  starters: string[];
  presets: string[];
  options: Map<OptionId, SnapshotOption>;
}

const VERSION = /^\d+(\.\d+)*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Compares catalog versions numerically per dot-separated segment: `2026.12.9` < `2026.12.10`. */
export function compareCatalogVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

/** Natural order of version strings (digit runs compared as numbers), independent of the platform's collation. */
function naturalCompare(a: string, b: string): number {
  const ca = a.match(/\d+|\D+/g) ?? [];
  const cb = b.match(/\d+|\D+/g) ?? [];
  for (let i = 0; i < Math.min(ca.length, cb.length); i++) {
    const x = ca[i]!;
    const y = cb[i]!;
    if (x === y) continue;
    const nx = /^\d/.test(x);
    const ny = /^\d/.test(y);
    if (nx && ny) return Number(x) - Number(y) || (x < y ? -1 : 1);
    return x < y ? -1 : 1;
  }
  return ca.length - cb.length;
}

const byVersionDesc = (a: string, b: string) => naturalCompare(b, a);

/** The distinct headline versions of an option (its variants' `version`), newest first. */
export function headlineVersions(option: Pick<Option, 'versions'>): string[] {
  // `?? []`: validateCatalog replays the changelog on data that may have failed the schema (a file without versions).
  return [...new Set((option.versions ?? []).map((v) => v.version))].sort(byVersionDesc);
}

export function emptySnapshot(): CatalogSnapshot {
  return { steps: [], starters: [], presets: [], options: new Map() };
}

/** The tracked facts of `catalog`: step, starter and preset ids and per option its name, step, status and versions. */
export function catalogSnapshot(catalog: Catalog): CatalogSnapshot {
  const options = new Map<OptionId, SnapshotOption>();
  for (const option of catalog.options) {
    options.set(option.id, {
      name: option.name,
      step: option.step,
      status: option.status,
      versions: headlineVersions(option),
      ...(option.status === 'deprecated' && option.deprecatedNote !== undefined ? { note: option.deprecatedNote } : {}),
    });
  }
  return {
    steps: catalog.steps.map((s) => s.id).sort(),
    starters: (catalog.starters ?? []).map((s) => s.id).sort(),
    presets: (catalog.presets ?? []).map((p) => p.id).sort(),
    options,
  };
}

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

function idChanges(from: readonly string[], to: readonly string[]): ChangelogIdChanges | undefined {
  const added = to.filter((id) => !from.includes(id)).sort();
  const removed = from.filter((id) => !to.includes(id)).sort();
  if (added.length === 0 && removed.length === 0) return undefined;
  return { ...(added.length > 0 ? { added } : {}), ...(removed.length > 0 ? { removed } : {}) };
}

/** The tracked changes that turn `from` into `to`; names and notes are taken from the side that has the option. */
export function diffSnapshots(from: CatalogSnapshot, to: CatalogSnapshot): CatalogChanges {
  const changes: CatalogChanges = {};
  const steps = idChanges(from.steps, to.steps);
  const starters = idChanges(from.starters, to.starters);
  const presets = idChanges(from.presets, to.presets);
  if (steps) changes.steps = steps;
  if (starters) changes.starters = starters;
  if (presets) changes.presets = presets;

  const added: ChangelogOptionAdded[] = [];
  const changed: ChangelogOptionChanged[] = [];
  const removed: ChangelogOptionRemoved[] = [];
  const ids = [...new Set([...from.options.keys(), ...to.options.keys()])].sort();
  for (const id of ids) {
    const a = from.options.get(id);
    const b = to.options.get(id);
    if (a === undefined && b !== undefined) {
      added.push({ id, name: b.name, step: b.step, status: b.status, versions: [...b.versions], ...(b.note ? { note: b.note } : {}) });
    } else if (a !== undefined && b === undefined) {
      removed.push({ id, name: a.name, step: a.step });
    } else if (a !== undefined && b !== undefined) {
      const change: ChangelogOptionChanged = { id, name: b.name };
      if (!sameList(a.versions, b.versions)) change.versions = { from: [...a.versions], to: [...b.versions] };
      if (a.status !== b.status) {
        change.status = { from: a.status, to: b.status };
        if (b.status === 'deprecated' && b.note) change.note = b.note;
      }
      if (a.step !== b.step) change.step = { from: a.step, to: b.step };
      if (change.versions || change.status || change.step) changed.push(change);
    }
  }
  if (added.length + changed.length + removed.length > 0) {
    changes.options = {
      ...(added.length > 0 ? { added } : {}),
      ...(changed.length > 0 ? { changed } : {}),
      ...(removed.length > 0 ? { removed } : {}),
    };
  }
  return changes;
}

/** Short descriptions of `changes` (`option x: versions`, `step y added`), for messages. */
export function describeChanges(changes: CatalogChanges): string[] {
  const out: string[] = [];
  for (const kind of ['steps', 'starters', 'presets'] as const) {
    const singular = kind.slice(0, -1);
    for (const id of changes[kind]?.added ?? []) out.push(`${singular} ${id} added`);
    for (const id of changes[kind]?.removed ?? []) out.push(`${singular} ${id} removed`);
  }
  for (const o of changes.options?.added ?? []) out.push(`option ${o.id} added`);
  for (const o of changes.options?.removed ?? []) out.push(`option ${o.id} removed`);
  for (const o of changes.options?.changed ?? []) {
    const what = [o.versions ? 'versions' : '', o.status ? 'status' : '', o.step ? 'step' : '', o.output ? 'output' : '']
      .filter(Boolean)
      .join(', ');
    out.push(`option ${o.id}: ${what}`);
  }
  return out;
}

export function isEmptyChanges(changes: CatalogChanges): boolean {
  return describeChanges(changes).length === 0;
}

function applyIds(list: string[], ids: ChangelogIdChanges | undefined, kind: string, version: string, issues: string[]): string[] {
  const out = [...list];
  for (const id of ids?.added ?? []) {
    if (out.includes(id)) issues.push(`${version}: adds ${kind} '${id}', which already exists`);
    else out.push(id);
  }
  for (const id of ids?.removed ?? []) {
    const i = out.indexOf(id);
    if (i < 0) issues.push(`${version}: removes ${kind} '${id}', which does not exist`);
    else out.splice(i, 1);
  }
  return out.sort();
}

/** Applies one entry's changes to `snapshot` (a new snapshot is returned); inconsistencies go to `issues`. */
export function applyChanges(snapshot: CatalogSnapshot, entry: Pick<ChangelogEntry, 'catalogVersion' | 'changes'>, issues: string[]): CatalogSnapshot {
  const v = entry.catalogVersion;
  const c = entry.changes ?? {};
  const options = new Map(snapshot.options);
  for (const o of c.options?.added ?? []) {
    if (options.has(o.id)) issues.push(`${v}: adds option '${o.id}', which already exists`);
    options.set(o.id, { name: o.name, step: o.step, status: o.status, versions: [...o.versions], ...(o.note ? { note: o.note } : {}) });
  }
  for (const o of c.options?.changed ?? []) {
    const current = options.get(o.id);
    if (current === undefined) {
      issues.push(`${v}: changes option '${o.id}', which does not exist`);
      continue;
    }
    const next: SnapshotOption = { ...current, name: o.name };
    if (o.versions) {
      if (!sameList(current.versions, o.versions.from)) {
        issues.push(`${v}: option '${o.id}' versions from [${o.versions.from.join(', ')}] but they were [${current.versions.join(', ')}]`);
      }
      next.versions = [...o.versions.to];
    }
    if (o.status) {
      if (current.status !== o.status.from) issues.push(`${v}: option '${o.id}' status from ${o.status.from} but it was ${current.status}`);
      next.status = o.status.to;
      if (o.status.to === 'deprecated' && o.note) next.note = o.note;
      if (o.status.to !== 'deprecated') delete next.note;
    }
    if (o.step) {
      if (current.step !== o.step.from) issues.push(`${v}: option '${o.id}' step from ${o.step.from} but it was ${current.step}`);
      next.step = o.step.to;
    }
    options.set(o.id, next);
  }
  for (const o of c.options?.removed ?? []) {
    if (!options.delete(o.id)) issues.push(`${v}: removes option '${o.id}', which does not exist`);
  }
  return {
    steps: applyIds(snapshot.steps, c.steps, 'step', v, issues),
    starters: applyIds(snapshot.starters, c.starters, 'starter', v, issues),
    presets: applyIds(snapshot.presets, c.presets, 'preset', v, issues),
    options,
  };
}

/** Replays `entries` (newest first, as in the file) from an empty catalog, oldest first. */
export function replayChangelog(entries: readonly ChangelogEntry[]): { snapshot: CatalogSnapshot; issues: string[] } {
  const issues: string[] = [];
  let snapshot = emptySnapshot();
  for (const entry of [...entries].reverse()) snapshot = applyChanges(snapshot, entry, issues);
  return { snapshot, issues };
}

/** The changes the catalog has that its changelog does not record yet (replay of every entry → `catalog`). */
export function pendingChanges(catalog: Catalog, entries: readonly ChangelogEntry[] = catalog.changelog?.entries ?? []): CatalogChanges {
  return diffSnapshots(replayChangelog(entries).snapshot, catalogSnapshot(catalog));
}

/**
 * Consistency of `catalog.changelog` with the catalog (R-C3); no issues when the catalog has no changelog. Versions are
 * strictly descending, dates do not increase, the newest entry is `catalogVersion`, the replay is consistent and its
 * result equals the catalog's tracked facts.
 */
export function validateChangelog(catalog: Catalog): string[] {
  const entries = catalog.changelog?.entries;
  if (entries === undefined) return [];
  const issues: string[] = [];
  if (entries.length === 0) return [`catalogVersion ${catalog.catalogVersion} has no changelog entry (run fb changelog add)`];
  entries.forEach((entry, i) => {
    if (!VERSION.test(entry.catalogVersion)) issues.push(`entry ${i + 1}: catalogVersion '${entry.catalogVersion}' is not N.N.N`);
    if (!DATE.test(entry.date)) issues.push(`${entry.catalogVersion}: date must be formatted YYYY-MM-DD`);
    const previous = entries[i - 1];
    if (previous !== undefined) {
      if (compareCatalogVersions(previous.catalogVersion, entry.catalogVersion) <= 0) {
        issues.push(`${entry.catalogVersion} must come after ${previous.catalogVersion}: entries are newest first, one per version`);
      }
      if (previous.date < entry.date) issues.push(`${previous.catalogVersion} is dated before the older ${entry.catalogVersion}`);
    }
  });
  const newest = entries[0]!.catalogVersion;
  if (newest !== catalog.catalogVersion) {
    issues.push(
      compareCatalogVersions(catalog.catalogVersion, newest) > 0
        ? `catalogVersion ${catalog.catalogVersion} has no changelog entry (newest: ${newest}); run fb changelog add`
        : `the newest changelog entry ${newest} is not catalogVersion ${catalog.catalogVersion}`,
    );
  }
  const replay = replayChangelog(entries);
  issues.push(...replay.issues);
  const pending = describeChanges(diffSnapshots(replay.snapshot, catalogSnapshot(catalog)));
  if (pending.length > 0) {
    const shown = pending.slice(0, 5).join('; ') + (pending.length > 5 ? `; … ${pending.length - 5} more` : '');
    issues.push(
      `the catalog differs from its changelog (${pending.length} unrecorded change(s): ${shown}); ` +
        'bump catalogVersion and run fb changelog add (or fb changelog add --amend for the current version)',
    );
  }
  return issues;
}

/** Entries newer than `fromVersion`, newest first (all entries when `fromVersion` is not a catalog version). */
export function changelogSince(changelog: CatalogChangelog | undefined, fromVersion: string): ChangelogEntry[] {
  const entries = changelog?.entries ?? [];
  if (!VERSION.test(fromVersion)) return [...entries];
  return entries.filter((e) => compareCatalogVersions(e.catalogVersion, fromVersion) > 0);
}

/**
 * Options of `optionIds` that releases after `fromVersion` changed or removed, each once with its latest name, in the
 * order of `optionIds`.
 */
export function optionsChangedSince(
  changelog: CatalogChangelog | undefined,
  fromVersion: string,
  optionIds: Iterable<OptionId>,
): { id: OptionId; name: string; removed: boolean }[] {
  const touched = new Map<OptionId, { name: string; removed: boolean }>();
  for (const entry of changelogSince(changelog, fromVersion)) {
    for (const o of entry.changes.options?.removed ?? []) if (!touched.has(o.id)) touched.set(o.id, { name: o.name, removed: true });
    for (const o of entry.changes.options?.changed ?? []) if (!touched.has(o.id)) touched.set(o.id, { name: o.name, removed: false });
  }
  const out: { id: OptionId; name: string; removed: boolean }[] = [];
  for (const id of new Set(optionIds)) {
    const hit = touched.get(id);
    if (hit) out.push({ id, ...hit });
  }
  return out;
}

export interface VersionChange {
  id: OptionId;
  name: string;
  from: string[];
  to: string[];
}

export interface ValueChange {
  id: OptionId;
  name: string;
  from: string;
  to: string;
}

/** An entry's changes in Keep a Changelog groups (Added, Changed, Deprecated, Removed), for the renderers. */
export interface GroupedChanges {
  added: { steps: string[]; starters: string[]; presets: string[]; options: ChangelogOptionAdded[] };
  changed: { versions: VersionChange[]; status: ValueChange[]; steps: ValueChange[]; output: { id: OptionId; name: string }[] };
  deprecated: { id: OptionId; name: string; note?: I18n }[];
  removed: { steps: string[]; starters: string[]; presets: string[]; options: ChangelogOptionRemoved[] };
}

export function groupChanges(changes: CatalogChanges): GroupedChanges {
  const grouped: GroupedChanges = {
    added: {
      steps: changes.steps?.added ?? [],
      starters: changes.starters?.added ?? [],
      presets: changes.presets?.added ?? [],
      options: changes.options?.added ?? [],
    },
    changed: { versions: [], status: [], steps: [], output: [] },
    deprecated: [],
    removed: {
      steps: changes.steps?.removed ?? [],
      starters: changes.starters?.removed ?? [],
      presets: changes.presets?.removed ?? [],
      options: changes.options?.removed ?? [],
    },
  };
  for (const o of changes.options?.changed ?? []) {
    if (o.versions) grouped.changed.versions.push({ id: o.id, name: o.name, from: o.versions.from, to: o.versions.to });
    if (o.status?.to === 'deprecated') grouped.deprecated.push({ id: o.id, name: o.name, ...(o.note ? { note: o.note } : {}) });
    else if (o.status) grouped.changed.status.push({ id: o.id, name: o.name, from: o.status.from, to: o.status.to });
    if (o.step) grouped.changed.steps.push({ id: o.id, name: o.name, from: o.step.from, to: o.step.to });
    if (o.output) grouped.changed.output.push({ id: o.id, name: o.name });
  }
  return grouped;
}
