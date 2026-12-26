import type { ResolvedProject } from '@fb/engine';
import type { DomainNotes } from './render.ts';

/** The README "Domain notes" of the selection's domain preset (plan 3l; TypeScript since plan 7i1b); `null` for Generic. */
export function domainNotes(resolved: ResolvedProject): DomainNotes | null {
  const id = resolved.selection.preset;
  if (id === undefined) return null;
  const preset = resolved.catalog.presets?.find((p) => p.id === id);
  if (!preset) throw new Error(`Unknown domain preset "${id}".`);
  // `<` escaped: Markdown drops an unknown element such as <IgnoreDefaultArgs>.
  const flat = (s: string): string => s.replace(/\s+/g, ' ').trim().replace(/</g, '&lt;');
  const selected = new Set(resolved.options.map((o) => o.option.id));
  const names = new Map(resolved.catalog.options.map((o) => [o.id, o.name]));
  return {
    title: flat(preset.title.en),
    summary: flat(preset.summary.en),
    notes: preset.notes.map((n) => flat(n.en)),
    recommendations: preset.recommends.map((r) => ({
      name: names.get(r.option) ?? r.option,
      reason: flat(r.reason.en),
      selected: selected.has(r.option),
    })),
  };
}
