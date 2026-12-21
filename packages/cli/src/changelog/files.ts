import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Document, isScalar, visit } from 'yaml';
import { catalogSnapshot, compareCatalogVersions, groupChanges, pendingChanges } from '@fb/engine';
import type { Catalog, CatalogChangelog, CatalogChanges, ChangelogEntry, ChangelogIdChanges, I18n, OptionId } from '@fb/engine';

export const CHANGELOG_YAML = 'changelog.yaml';
export const CHANGELOG_MD = 'CHANGELOG.md';

const YAML_HEADER = [
  ' Catalog changelog (plan 5b, C4): one entry per catalogVersion, newest first.',
  ' `changes` is computed by `fb changelog add` (or `--amend`) from the catalog: do not edit it by hand.',
  ' `summary` and `notes` (en, uk) are written by hand; then run `npm run catalog:changelog`, which normalises this',
  ' file and regenerates CHANGELOG.md. `npm test` fails when the catalog and this file disagree.',
].join('\n');

const i18n = (v: I18n): I18n => ({ en: v.en, uk: v.uk });

function ids(c: ChangelogIdChanges | undefined): ChangelogIdChanges | undefined {
  if (c === undefined) return undefined;
  return { ...(c.added ? { added: [...c.added] } : {}), ...(c.removed ? { removed: [...c.removed] } : {}) };
}

/** `changes` with keys in the canonical order and nothing else. */
function canonicalChanges(c: CatalogChanges): CatalogChanges {
  const out: CatalogChanges = {};
  for (const kind of ['steps', 'starters', 'presets'] as const) {
    const v = ids(c[kind]);
    if (v !== undefined) out[kind] = v;
  }
  if (c.options !== undefined) {
    const o = c.options;
    out.options = {
      ...(o.added
        ? {
            added: o.added.map((a) => ({
              id: a.id,
              name: a.name,
              step: a.step,
              status: a.status,
              versions: [...a.versions],
              ...(a.note ? { note: i18n(a.note) } : {}),
            })),
          }
        : {}),
      ...(o.changed
        ? {
            changed: o.changed.map((x) => ({
              id: x.id,
              name: x.name,
              ...(x.versions ? { versions: { from: [...x.versions.from], to: [...x.versions.to] } } : {}),
              ...(x.status ? { status: { from: x.status.from, to: x.status.to } } : {}),
              ...(x.note ? { note: i18n(x.note) } : {}),
              ...(x.step ? { step: { from: x.step.from, to: x.step.to } } : {}),
              ...(x.output ? { output: true as const } : {}),
            })),
          }
        : {}),
      ...(o.removed ? { removed: o.removed.map((r) => ({ id: r.id, name: r.name, step: r.step })) } : {}),
    };
  }
  return out;
}

function canonicalEntry(e: ChangelogEntry): ChangelogEntry {
  return {
    catalogVersion: e.catalogVersion,
    date: e.date,
    source: e.source,
    summary: i18n(e.summary),
    ...(e.notes && e.notes.length > 0 ? { notes: e.notes.map(i18n) } : {}),
    changes: canonicalChanges(e.changes ?? {}),
  };
}

/** The canonical text of `changelog.yaml`: fixed key order, lists of scalars and `{from, to}` pairs on one line. */
export function serializeChangelog(changelog: CatalogChangelog): string {
  const doc = new Document({ entries: changelog.entries.map(canonicalEntry) });
  visit(doc, {
    Seq(_, node) {
      if (node.items.length > 0 && node.items.every((item) => isScalar(item))) node.flow = true;
    },
    Map(_, node) {
      const keys = node.items.map((pair) => (isScalar(pair.key) ? pair.key.value : undefined));
      if (keys.length === 2 && keys[0] === 'from' && keys[1] === 'to') node.flow = true;
    },
  });
  doc.commentBefore = YAML_HEADER;
  return doc.toString({ lineWidth: 0 });
}

const code = (s: string) => `\`${s}\``;
const optionRef = (name: string, id: string) => `**${name}** (${code(id)})`;
const versions = (list: readonly string[]) => list.join(', ');

function entryMarkdown(entry: ChangelogEntry): string {
  const g = groupChanges(entry.changes ?? {});
  const out: string[] = [`## ${entry.catalogVersion} - ${entry.date}`, '', `${entry.summary.en} _(${entry.source})_`, ''];
  if (entry.notes && entry.notes.length > 0) {
    for (const note of entry.notes) out.push(`- ${note.en}`);
    out.push('');
  }
  const section = (title: string, lines: string[]) => {
    if (lines.length === 0) return;
    out.push(`### ${title}`, '', ...lines.map((l) => `- ${l}`), '');
  };
  section('Added', [
    ...g.added.steps.map((id) => `Wizard step ${code(id)}.`),
    ...g.added.starters.map((id) => `Starter ${code(id)}.`),
    ...g.added.presets.map((id) => `Domain preset ${code(id)}.`),
    ...g.added.options.map((o) => {
      const flag = o.status === 'hidden' ? ' (hidden companion option)' : o.status === 'deprecated' ? ' (deprecated)' : '';
      return `${optionRef(o.name, o.id)}, step ${code(o.step)}: ${versions(o.versions)}${flag}.`;
    }),
  ]);
  section('Changed', [
    ...g.changed.versions.map((c) => `${optionRef(c.name, c.id)}: ${versions(c.from)} → ${versions(c.to)}.`),
    ...g.changed.status.map((c) =>
      c.from === 'deprecated'
        ? `${optionRef(c.name, c.id)} is no longer deprecated (now ${c.to}).`
        : `${optionRef(c.name, c.id)}: ${c.from} → ${c.to}.`,
    ),
    ...g.changed.steps.map((c) => `${optionRef(c.name, c.id)} moved from step ${code(c.from)} to ${code(c.to)}.`),
    ...g.changed.output.map((c) => `${optionRef(c.name, c.id)}: generated output changed (see the notes).`),
  ]);
  section('Deprecated', g.deprecated.map((d) => `${optionRef(d.name, d.id)}${d.note ? `: ${d.note.en}` : '.'}`));
  section('Removed', [
    ...g.removed.steps.map((id) => `Wizard step ${code(id)}.`),
    ...g.removed.starters.map((id) => `Starter ${code(id)}.`),
    ...g.removed.presets.map((id) => `Domain preset ${code(id)}.`),
    ...g.removed.options.map((o) => `${optionRef(o.name, o.id)}, step ${code(o.step)}.`),
  ]);
  return out.join('\n');
}

/**
 * `CHANGELOG.md` of a language catalog, generated from its `changelog.yaml` (Keep a Changelog layout, English). The
 * heading names the catalog by its English `title` from `catalog.json` (plan 7a), else by the capitalised language.
 */
export function renderChangelogMarkdown(changelog: CatalogChangelog, language: string, catalogTitle?: string): string {
  const title = catalogTitle ?? language.charAt(0).toUpperCase() + language.slice(1);
  const head = [
    `# Changelog: ${title} catalog`,
    '',
    `All notable changes to the ${title} catalog of AQA Framework Builder (\`catalog/${language}\`), newest first. The`,
    'format follows [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/). Catalog versions are calendar',
    'versions `YYYY.MM.N` (the last number counts catalog releases), not Semantic Versioning; a generated project records',
    'its catalog version in `framework-builder.json`.',
    '',
    'Tracked for every release: wizard steps, starters, domain presets and options (added, removed, deprecated, status',
    'and step changes, headline versions). Artifact-level version pins, texts, constraints, licences and templates are',
    'described by the summaries and notes only.',
    '',
    `Generated from \`${CHANGELOG_YAML}\` (which also has the Ukrainian texts) by \`npm run catalog:changelog\`; do not`,
    'edit this file by hand.',
    '',
  ];
  return `${[...head, ...changelog.entries.map(entryMarkdown)].join('\n').trimEnd()}\n`;
}

/** Writes `changelog.yaml` and `CHANGELOG.md` of the catalog folder `dir` for `changelog`. */
export async function writeChangelogFiles(dir: string, changelog: CatalogChangelog, language: string, catalogTitle?: string): Promise<void> {
  await writeFile(join(dir, CHANGELOG_YAML), serializeChangelog(changelog));
  await writeFile(join(dir, CHANGELOG_MD), renderChangelogMarkdown(changelog, language, catalogTitle));
}

export interface EntryInput {
  date?: string;
  source?: string;
  summary?: I18n;
  notes?: I18n[];
  /** Recompute the newest entry (same catalogVersion) instead of adding one. */
  amend?: boolean;
  /** Options whose generated output the release changed (`--output-changed`, R-P644); `amend` keeps the earlier ones. */
  outputChanged?: OptionId[];
}

/** `changes` with `output: true` on the options `ids` (an entry under `options.changed` is added where needed). */
function withOutputChanged(catalog: Catalog, changes: CatalogChanges, ids: readonly OptionId[]): CatalogChanges {
  if (ids.length === 0) return changes;
  const options = catalogSnapshot(catalog).options;
  const changed = [...(changes.options?.changed ?? [])];
  for (const id of new Set(ids)) {
    const option = options.get(id);
    if (option === undefined) throw new Error(`--output-changed: option '${id}' is not in the catalog.`);
    const i = changed.findIndex((c) => c.id === id);
    if (i >= 0) changed[i] = { ...changed[i]!, output: true };
    else changed.push({ id, name: option.name, output: true });
  }
  changed.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { ...changes, options: { ...changes.options, changed } };
}

/**
 * The catalog's changelog with an entry for its `catalogVersion` that records the pending changes (R-C1): a new entry
 * when `catalogVersion` is newer than the newest one; with `amend`, the newest entry recomputed (its texts kept unless
 * given).
 */
export function addEntry(catalog: Catalog, input: EntryInput): CatalogChangelog {
  const entries = catalog.changelog?.entries ?? [];
  const newest = entries[0];
  if (input.amend) {
    if (newest === undefined || newest.catalogVersion !== catalog.catalogVersion) {
      throw new Error(`--amend needs a newest changelog entry for catalogVersion ${catalog.catalogVersion}.`);
    }
    const rest = entries.slice(1);
    const notes = input.notes ?? newest.notes;
    const entry: ChangelogEntry = {
      catalogVersion: newest.catalogVersion,
      date: input.date ?? newest.date,
      source: input.source ?? newest.source,
      summary: input.summary ?? newest.summary,
      ...(notes && notes.length > 0 ? { notes } : {}),
      changes: withOutputChanged(catalog, pendingChanges(catalog, rest), [
        ...(newest.changes.options?.changed ?? []).filter((c) => c.output).map((c) => c.id),
        ...(input.outputChanged ?? []),
      ]),
    };
    return { entries: [entry, ...rest] };
  }
  if (newest !== undefined && compareCatalogVersions(catalog.catalogVersion, newest.catalogVersion) <= 0) {
    throw new Error(
      `catalogVersion ${catalog.catalogVersion} already has a changelog entry (newest: ${newest.catalogVersion}); ` +
        'bump catalogVersion in catalog.json, or use --amend to recompute the newest entry.',
    );
  }
  if (input.summary === undefined || input.source === undefined || input.date === undefined) {
    throw new Error('A new changelog entry needs a date, a source and a summary in English and Ukrainian.');
  }
  const entry: ChangelogEntry = {
    catalogVersion: catalog.catalogVersion,
    date: input.date,
    source: input.source,
    summary: input.summary,
    ...(input.notes && input.notes.length > 0 ? { notes: input.notes } : {}),
    changes: withOutputChanged(catalog, pendingChanges(catalog, entries), input.outputChanged ?? []),
  };
  return { entries: [entry, ...entries] };
}
