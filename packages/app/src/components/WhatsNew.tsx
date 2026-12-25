import { useContext } from 'react';
import { groupChanges } from '@fb/engine';
import type { Catalog, ChangelogOptionAdded, I18n, Option } from '@fb/engine';
import { LangContext, useT } from '../i18n/useT.ts';

/** "Name 1.2.3" (headline versions, if the option has any). */
function withVersions(name: string, versions: string[]): string {
  const known = versions.filter((v) => v !== 'n/a');
  return known.length > 0 ? `${name} ${known.join(', ')}` : name;
}

function addedOption(o: ChangelogOptionAdded): string {
  return withVersions(o.name, o.versions);
}

/**
 * What the newest catalog release changed (plan 5b R-C7): its summary, notes and the computed changes grouped as in
 * Keep a Changelog. Collapsed by default; nothing when the catalog has no changelog entry for its own version.
 */
export function WhatsNew({ catalog }: { catalog: Catalog }) {
  const t = useT();
  const lang = useContext(LangContext);
  const latest = catalog.changelog?.entries[0];
  if (latest === undefined || latest.catalogVersion !== catalog.catalogVersion) return null;
  const g = groupChanges(latest.changes);
  const { steps, starters = [], presets = [] } = catalog;
  /** The titles of `ids`; ids the catalog no longer has say nothing to a user, so they are only counted (plan w1, R-U211). */
  const titles = (ids: string[], known: readonly { id: string; title: I18n }[]): string[] => {
    const found = ids.flatMap((id) => known.find((k) => k.id === id)?.title[lang] ?? []);
    const rest = ids.length - found.length;
    return rest === 0 ? found : [...found, found.length === 0 ? String(rest) : t('notice.more', { count: rest })];
  };
  const stepTitle = (id: string) => steps.find((s) => s.id === id)?.title[lang] ?? t('catalog.changes.removedStep');
  const rows: [Parameters<typeof t>[0], string[]][] = [
    ['catalog.changes.addedOptions', g.added.options.map(addedOption)],
    ['catalog.changes.addedSteps', titles(g.added.steps, steps)],
    ['catalog.changes.addedStarters', titles(g.added.starters, starters)],
    ['catalog.changes.addedPresets', titles(g.added.presets, presets)],
    ['catalog.changes.versions', g.changed.versions.map((c) => `${c.name} ${c.from.join(', ')} → ${c.to.join(', ')}`)],
    ['catalog.changes.status', g.changed.status.map((c) => `${c.name}: ${t(`status.${c.from as Option['status']}`)} → ${t(`status.${c.to as Option['status']}`)}`)],
    ['catalog.changes.moved', g.changed.steps.map((c) => `${c.name}: ${stepTitle(c.from)} → ${stepTitle(c.to)}`)],
    ['catalog.changes.output', g.changed.output.map((c) => c.name)],
    ['catalog.changes.deprecated', g.deprecated.map((c) => c.name)],
    ['catalog.changes.removedOptions', g.removed.options.map((o) => o.name)],
    ['catalog.changes.removedSteps', titles(g.removed.steps, steps)],
    ['catalog.changes.removedStarters', titles(g.removed.starters, starters)],
    ['catalog.changes.removedPresets', titles(g.removed.presets, presets)],
  ];
  const shown = rows.filter(([, items]) => items.length > 0);

  return (
    <details className="whats-new">
      <summary>{t('catalog.whatsNew', { version: latest.catalogVersion, date: latest.date })}</summary>
      <p>{latest.summary[lang]}</p>
      {latest.notes !== undefined && latest.notes.length > 0 && (
        <ul>
          {latest.notes.map((note, i) => (
            <li key={i}>{note[lang]}</li>
          ))}
        </ul>
      )}
      {shown.length > 0 ? (
        <dl className="whats-new-changes">
          {shown.map(([key, items]) => (
            <div key={key}>
              <dt>{t(key)}</dt>
              <dd>{items.join('; ')}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="field-hint">{t('catalog.changes.none')}</p>
      )}
    </details>
  );
}
