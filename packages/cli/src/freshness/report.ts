import type { FreshnessReport, GroupResult, HeldBackRelease } from './check.ts';
import type { ReviewNote } from './apply.ts';

/** The JSON report (the source of truth) and the input of the Markdown rendering. */
export interface FullReport extends FreshnessReport {
  catalogVersion: string;
  /** The catalog version `--apply` writes (or would write) when there is at least one bump. */
  nextCatalogVersion?: string;
  applied: boolean;
  /** Option files `--apply` changed (or would change), relative to the catalog folder. */
  changedFiles: string[];
  reviewNotes: ReviewNote[];
}

export function summaryCounts(report: FreshnessReport): Record<string, number> {
  const count = (status: GroupResult['status']): number => report.groups.filter((g) => g.status === status).length;
  return {
    bump: count('bump'),
    pin: count('pin'),
    held: count('held'),
    heldBack: count('held-back'),
    upToDate: count('up-to-date'),
    error: count('error'),
    newLine: report.groups.filter((g) => g.newLine !== undefined).length,
    generatorUpdates: report.generatorPins.filter((p) => p.status === 'bump').length,
    stale: report.stale.length,
  };
}

const cell = (text: string): string => text.replace(/\|/g, '\\|');

function coordinates(group: GroupResult): string {
  const [first, ...rest] = group.coordinates;
  return `\`${first ?? '—'}\`${rest.length > 0 ? ` (+${rest.length})` : ''}`;
}

function options(group: GroupResult): string {
  return [...new Set(group.targets.map((t) => (t.variantLabel === 'current' ? t.optionId : `${t.optionId} (${t.variantLabel})`)))].join(', ');
}

function heldBack(list: HeldBackRelease[]): string {
  return list.map((h) => `${h.version} (${h.releasedAt ?? 'date unknown'})`).join(', ');
}

function table(header: string[], rows: string[][]): string[] {
  if (rows.length === 0) return ['None.', ''];
  return [`| ${header.join(' | ')} |`, `|${header.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`), ''];
}

/** The Markdown report: the pull request body of the weekly run and the output of a dry run. */
export function renderMarkdown(report: FullReport): string {
  const counts = summaryCounts(report);
  const verb = report.applied ? 'Applied' : 'Proposed';
  const lines: string[] = [
    `# Catalog freshness check (${report.today})`,
    '',
    `Maven Central versions of every catalog artifact (plan 4, C2; rules G9/G11: no pre-releases, releases younger than ${report.minAgeDays} days held back, the catalog's version line kept). ` +
      `${report.applied ? 'This run edited the catalog.' : 'Dry run: nothing was written.'}`,
    '',
    `- Catalog version: ${report.catalogVersion}${report.nextCatalogVersion === undefined ? '' : ` → ${report.nextCatalogVersion}`}`,
    `- Bumps: ${counts.bump}; pins to re-check: ${counts.pin}; held (\`versionHold\`): ${counts.held}; held back (too new): ${counts.heldBack}; up to date: ${counts.upToDate}; errors: ${counts.error}`,
    `- New version lines available: ${counts.newLine}; generator constants with an update: ${counts.generatorUpdates}; options not verified for over 90 days: ${counts.stale}`,
    '',
  ];
  const groups = (status: GroupResult['status']): GroupResult[] => report.groups.filter((g) => g.status === status);

  lines.push(`## ${verb} bumps`, '');
  lines.push(
    ...table(
      ['Artifact', 'Catalog', 'New', 'Released', 'Options'],
      groups('bump').map((g) => [coordinates(g), g.version, g.proposed!, g.proposedReleasedAt ?? '', options(g)]),
    ),
  );
  lines.push('## Held back (released too recently, G11)', '');
  lines.push(
    ...table(
      ['Artifact', 'Catalog', 'Held back', 'Options'],
      report.groups.filter((g) => g.heldBack.length > 0).map((g) => [coordinates(g), g.version, heldBack(g.heldBack), options(g)]),
    ),
  );
  lines.push('## Pins to re-check by hand (not applied)', '');
  lines.push(...table(['Artifact', 'Pin', 'Latest on the line', 'Options'], groups('pin').map((g) => [coordinates(g), g.version, g.proposed!, options(g)])));
  lines.push('## Held by the catalog (`versionHold`, not applied)', '');
  lines.push(
    ...table(
      ['Artifact', 'Catalog', 'Latest on the line', 'Reason'],
      groups('held').map((g) => [coordinates(g), g.version, g.proposed!, g.holds.join(' ')]),
    ),
  );
  lines.push('## New version lines (a G9/G11 ruling, never applied)', '');
  lines.push(
    ...table(
      ['Artifact', 'Catalog', 'Newest release', 'Options'],
      report.groups.filter((g) => g.newLine !== undefined).map((g) => [coordinates(g), g.version, g.newLine!, options(g)]),
    ),
  );
  lines.push('## Generator constants (`PLUGIN_VERSIONS` in `packages/generator/src/pom.ts`, edit by hand)', '');
  lines.push(
    ...table(
      ['Constant', 'Artifact', 'Version', 'Status', 'New', 'New line'],
      report.generatorPins.map((p) => [
        p.key,
        p.coordinate === undefined ? (p.note ?? '') : `\`${p.coordinate}\``,
        p.version,
        p.status,
        p.proposed ?? (p.heldBack.length > 0 ? `held back: ${heldBack(p.heldBack)}` : ''),
        p.newLine ?? '',
      ]),
    ),
  );
  const errors = [
    ...groups('error').map((g) => [coordinates(g), g.version, g.errors.join('; ')]),
    ...report.generatorPins.filter((p) => p.status === 'error').map((p) => [p.key, p.version, p.errors.join('; ')]),
  ];
  lines.push('## Errors (not checked this run)', '');
  lines.push(...table(['Artifact', 'Catalog', 'Error'], errors));
  lines.push('## Review notes (mentions of an old version the bot does not rewrite)', '');
  lines.push(
    ...(report.reviewNotes.length === 0
      ? ['None.', '']
      : [...report.reviewNotes.map((n) => `- ${n.optionId}${n.file === undefined ? '' : ` (\`${n.file}\`:${n.line ?? ''})`}: ${n.message}`), '']),
  );
  lines.push('## Not checked (no Maven artifact behind the version)', '');
  lines.push(
    ...table(
      ['Option', 'Variant', 'Version', 'Why'],
      report.unchecked.map((u) => [u.optionId, u.variantLabel, u.version, u.reason === 'no-artifacts' ? 'no artifacts' : 'display version without a source']),
    ),
  );
  lines.push('## Options not verified for over 90 days (C1)', '');
  lines.push(...table(['Option', 'Verified', 'Days'], report.stale.map((s) => [s.optionId, s.verifiedAt, String(s.ageDays)])));
  if (report.changedFiles.length > 0) {
    lines.push(`## ${report.applied ? 'Changed' : 'Would change'} files`, '', ...report.changedFiles.map((f) => `- \`${f}\``), '');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}
