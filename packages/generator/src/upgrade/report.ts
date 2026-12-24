/** The `UPGRADE.md` report of an upgrade. Pure: no Node.js APIs. */
import type { UpgradePlan, UpgradeStatus } from './plan.ts';

/** First line of every report, so a later upgrade recognises (and may overwrite) its own report. */
export const REPORT_MARKER = '<!-- fb upgrade report -->';
export const REPORT_PATHS = ['UPGRADE.md', 'UPGRADE.fb.md'] as const;

export interface UpgradeReportMeta {
  fromCatalogVersion?: string;
  toCatalogVersion: string;
  /** How the original generation (BASE) was obtained, e.g. "the current generator" or "git commit 0bd43e5". */
  baseSource: string | null;
  /** Why there is no BASE (two-way mode). */
  noBaseReason?: string;
  addedOptions: readonly string[];
  removedOptions: readonly string[];
  /** Catalog changelog lines since the old catalog version, already formatted. */
  changelog: readonly string[];
  notes: readonly string[];
  dryRun: boolean;
}

const SIDE_FILES = 'A `.fb-new` file is the generator\'s and is written again by every run, so edit your own file, not the `.fb-new` file.';

const SECTIONS: { status: UpgradeStatus; title: string; help: string }[] = [
  { status: 'conflict', title: 'Conflicts', help: 'Resolve the `<<<<<<< yours` / `=======` / `>>>>>>> generated` blocks and remove every marker line (a file that still has one is not merged). Where a `.fb-new` file is listed, take what you need from it by hand and delete the `.fb-new` file when you are done. ' + SIDE_FILES },
  { status: 'side-file', title: 'Kept, new version next to it', help: 'Your file differs and was not merged, because there was no original generation to merge with, the `.fb-new` file of an earlier upgrade is still there, or (where it says so) the file was changed after the upgrade was interrupted: compare it with the `.fb-new` file, take what you need, delete the `.fb-new` file when you are done. `fb upgrade` lists the file until then. ' + SIDE_FILES },
  { status: 'merged', title: 'Merged', help: 'Your changes and the generator\'s changes were combined without conflicts; review the diff.' },
  { status: 'updated', title: 'Updated', help: 'You had not changed these files; they now hold the new generation.' },
  { status: 'added', title: 'Added', help: 'New files of the generation.' },
  { status: 'removed', title: 'Removed', help: 'No longer generated and unchanged by you.' },
  { status: 'no-longer-generated', title: 'No longer generated, kept', help: 'The generator no longer produces these, but you changed them, so they stay; delete them if no longer needed.' },
  { status: 'kept', title: 'Kept (your changes)', help: 'Changed by you; the generator has nothing new for them.' },
  { status: 'deleted-by-you', title: 'Deleted by you, stays deleted', help: 'Generated files you had deleted; they are not restored.' },
];

/** Counts of entries per status. */
export function countStatuses(plan: UpgradePlan): Partial<Record<UpgradeStatus, number>> {
  const counts: Partial<Record<UpgradeStatus, number>> = {};
  for (const entry of plan.entries) counts[entry.status] = (counts[entry.status] ?? 0) + 1;
  return counts;
}

/** One line for the terminal, e.g. "12 updated, 3 added, 1 merged, 1 conflict". */
export function summarizeUpgrade(plan: UpgradePlan): string {
  const counts = countStatuses(plan);
  const parts = SECTIONS.filter((s) => counts[s.status]).map((s) => `${counts[s.status]} ${s.status}`);
  parts.push(`${counts.current ?? 0} current`);
  return parts.join(', ');
}

export function renderUpgradeReport(plan: UpgradePlan, meta: UpgradeReportMeta): string {
  const out: string[] = [REPORT_MARKER, '# Upgrade report', ''];
  if (meta.dryRun) out.push('**Dry run:** nothing was written.', '');
  out.push(`- Catalog version: ${meta.fromCatalogVersion ?? 'unknown'} → ${meta.toCatalogVersion}`);
  if (plan.mode === 'three-way') out.push(`- Original generation (merge base): ${meta.baseSource}`);
  else {
    out.push(
      `- Original generation (merge base): not available${meta.noBaseReason ? ` (${meta.noBaseReason})` : ''}.`,
      '  Two-way mode: files that differ from the new generation were kept and the new version was written next to',
      '  them as `.fb-new`; nothing was deleted.',
    );
  }
  out.push(`- Options added: ${meta.addedOptions.length ? meta.addedOptions.join(', ') : 'none'}`);
  out.push(`- Options removed: ${meta.removedOptions.length ? meta.removedOptions.join(', ') : 'none'}`);
  out.push(`- Files: ${summarizeUpgrade(plan)}`);
  for (const note of meta.notes) out.push(`- ${note}`);
  if (plan.residue.length) {
    out.push(`- Left over from an earlier upgrade and no longer needed, delete: ${plan.residue.map((p) => `\`${p}\``).join(', ')}`);
  }
  out.push('');
  for (const section of SECTIONS) {
    const entries = plan.entries.filter((e) => e.status === section.status);
    if (entries.length === 0) continue;
    out.push(`## ${section.title} (${entries.length})`, '', section.help, '');
    for (const entry of entries) {
      const extra = [
        entry.conflicts ? `${entry.conflicts} conflict${entry.conflicts === 1 ? '' : 's'}` : '',
        entry.sideFile ? `new version: \`${entry.sideFile}\`` : '',
        entry.changedSince ? 'changed after the upgrade was interrupted, so not merged again' : '',
      ].filter(Boolean);
      out.push(`- \`${entry.path}\`${extra.length ? ` (${extra.join('; ')})` : ''}`);
    }
    out.push('');
  }
  if (meta.changelog.length) out.push('## Catalog changes since your version', '', ...meta.changelog, '');
  return `${out.join('\n').trimEnd()}\n`;
}
