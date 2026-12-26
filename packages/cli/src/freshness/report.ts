import { registryText } from '../registry-text.ts';
import type { FreshnessReport, GroupResult, HeldBackRelease } from './check.ts';
import type { ReviewNote } from './apply.ts';
import { renderDotnetCi } from './dotnet-ci.ts';
import type { DotnetCiReport } from './dotnet-ci.ts';
import { renderPythonCi } from './python-ci.ts';
import type { PythonCiReport } from './python-ci.ts';

/** The JSON report (the source of truth) and the input of the Markdown rendering. */
export interface FullReport extends FreshnessReport {
  catalogVersion: string;
  /** The catalog version `--apply` writes (or would write) when there is at least one bump. */
  nextCatalogVersion?: string;
  applied: boolean;
  /** Option files `--apply` changed (or would change), relative to the catalog folder. */
  changedFiles: string[];
  reviewNotes: ReviewNote[];
  /** A Python catalog (plan 9i, N3): the CI actions of the generator and the Python minors, report-only. */
  pythonCi?: PythonCiReport;
  /** A C# catalog (plan 10i): setup-dotnet, the container images and the .NET versions, report-only. */
  dotnetCi?: DotnetCiReport;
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
    engines: count('engines'),
    requiresPython: count('requires-python'),
    targetFrameworks: count('target-frameworks'),
    // Every group with a release the licence rules do not allow, also one on a newer line only (R-C23).
    licence: report.groups.filter((g) => (g.licence ?? []).length > 0).length,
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

/** The npm wording of the report (plan 7i2): only when the catalog has npm packages, so Maven reports do not change. */
function npmIntro(report: FullReport): string {
  const what = report.registries?.includes('maven') ? 'Maven Central versions of every catalog artifact and npm registry' : 'npm registry';
  return (
    `${what} versions of every catalog package (plan 7i2; rules G9/G11: no pre-releases except a pinned pre-release, ` +
    `no deprecated versions, nothing above the \`latest\` dist-tag, releases younger than ${report.minAgeDays} days held back, the catalog's version line kept, ` +
    `\`engines.node\` keeps the Node.js majors of the catalog: ${(report.nodeMajors ?? []).join(', ') || 'none'}). `
  );
}

/** The PyPI wording of the report (plan 9i, N3): only when the catalog has PyPI packages. */
function pypiIntro(report: FullReport): string {
  const what = report.registries?.includes('maven') ? 'Maven Central versions of every catalog artifact and PyPI' : 'PyPI';
  return (
    `${what} versions of every catalog package (plan 9i; rules G9/G11: final releases of 2 to 4 numbers only, no pre-, post-, dev or local releases, ` +
    `no yanked releases, releases younger than ${report.minAgeDays} days held back, the catalog's version line kept, ` +
    `\`Requires-Python\` keeps the Python minors of the catalog: ${(report.pythonMinors ?? []).join(', ') || 'none'}). `
  );
}

/** The NuGet wording of the report (plan 10i): only when the catalog has NuGet packages. */
function nugetIntro(report: FullReport): string {
  const what = report.registries?.includes('maven') ? 'Maven Central versions of every catalog artifact and nuget.org' : 'nuget.org';
  return (
    `${what} versions of every catalog package (plan 10i; rules G9/G11: no pre-releases, no unlisted or deprecated versions, ` +
    `releases younger than ${report.minAgeDays} days held back, the catalog's version line kept, the target frameworks of the catalog kept: ` +
    `${(report.targetFrameworks ?? []).join(', ') || 'none'}; a version whose licence the rules of the harness audit do not allow is never proposed, R-C23). `
  );
}

/** The Markdown report: the pull request body of the weekly run and the output of a dry run. */
export function renderMarkdown(report: FullReport): string {
  const counts = summaryCounts(report);
  const verb = report.applied ? 'Applied' : 'Proposed';
  const packages = report.registries !== undefined;
  const npm = report.registries?.includes('npm') === true;
  const pypi = report.registries?.includes('pypi') === true;
  const nuget = report.registries?.includes('nuget') === true;
  const maven = !packages || report.registries!.includes('maven');
  const label = packages && !maven ? 'Package' : 'Artifact';
  const lines: string[] = [
    `# Catalog freshness check (${report.today})`,
    '',
    `${nuget ? nugetIntro(report) : pypi ? pypiIntro(report) : npm ? npmIntro(report) : `Maven Central versions of every catalog artifact (plan 4, C2; rules G9/G11: no pre-releases, releases younger than ${report.minAgeDays} days held back, the catalog's version line kept). `}` +
      `${report.applied ? 'This run edited the catalog.' : 'Dry run: nothing was written.'}`,
    '',
    `- Catalog version: ${report.catalogVersion}${report.nextCatalogVersion === undefined ? '' : ` → ${report.nextCatalogVersion}`}`,
    `- Bumps: ${counts.bump}; pins to re-check: ${counts.pin}; held (\`versionHold\`): ${counts.held}; held back (too new): ${counts.heldBack}; ` +
      `${npm ? `held for \`engines\`: ${counts.engines}; ` : ''}${pypi ? `held for \`Requires-Python\`: ${counts.requiresPython}; ` : ''}${nuget ? `held for the target frameworks: ${counts.targetFrameworks}; licence not allowed: ${counts.licence}; ` : ''}up to date: ${counts.upToDate}; errors: ${counts.error}`,
    `- New version lines available: ${counts.newLine}; ${maven ? `generator constants with an update: ${counts.generatorUpdates}; ` : ''}options not verified for over 90 days: ${counts.stale}`,
    '',
  ];
  const groups = (status: GroupResult['status']): GroupResult[] => report.groups.filter((g) => g.status === status);

  lines.push(`## ${verb} bumps`, '');
  lines.push(
    ...table(
      [label, 'Catalog', 'New', 'Released', 'Options'],
      groups('bump').map((g) => [coordinates(g), g.version, g.proposed!, g.proposedReleasedAt ?? '', options(g)]),
    ),
  );
  lines.push('## Held back (released too recently, G11)', '');
  lines.push(
    ...table(
      [label, 'Catalog', 'Held back', 'Options'],
      report.groups.filter((g) => g.heldBack.length > 0).map((g) => [coordinates(g), g.version, heldBack(g.heldBack), options(g)]),
    ),
  );
  if (npm) {
    lines.push('## Held: newer releases drop a Node.js major of the catalog (`engines.node`, not applied)', '');
    lines.push(
      ...table(
        [label, 'Catalog', 'Skipped release', 'engines.node', 'Drops Node.js', 'Options'],
        report.groups.flatMap((g) =>
          (g.engines ?? []).map((e) => [coordinates(g), g.version, e.version, e.node ?? '', e.drops.join(', '), options(g)]),
        ),
      ),
    );
  }
  if (pypi) {
    lines.push('## Held: newer releases drop a Python minor of the catalog (`Requires-Python`, not applied)', '');
    lines.push(
      ...table(
        [label, 'Catalog', 'Skipped release', 'Requires-Python', 'Drops Python', 'Options'],
        report.groups.flatMap((g) =>
          (g.requiresPython ?? []).map((e) => [coordinates(g), g.version, e.version, e.requiresPython ?? '', e.drops.join(', '), options(g)]),
        ),
      ),
    );
  }
  if (nuget) {
    lines.push('## Licence not allowed: needs a replacement / потребує заміни (R-C23, never applied)', '');
    lines.push(
      ...table(
        [label, 'Catalog', 'Release', 'Licence', 'Why', 'Options'],
        report.groups.flatMap((g) =>
          (g.licence ?? []).map((l) => [coordinates(g), g.version, `${l.version}${l.newLine === true ? ' (new line)' : ''}`, registryText(l.licence), registryText(l.problem), options(g)]),
        ),
      ),
    );
    lines.push('## Held: newer releases drop a target framework of the catalog (not applied)', '');
    lines.push(
      ...table(
        [label, 'Catalog', 'Skipped release', 'Target frameworks', 'Drops', 'Options'],
        report.groups.flatMap((g) =>
          (g.targetFrameworks ?? []).map((e) => [coordinates(g), g.version, e.version, registryText(e.frameworks.join(', ')), e.drops.join(', '), options(g)]),
        ),
      ),
    );
  }
  if (packages) {
    lines.push('## Packages of one group that differ (bumped together only to a version every package has)', '');
    lines.push(...table([label, 'Catalog', 'Note', 'Options'], report.groups.flatMap((g) => (g.notes ?? []).map((n) => [coordinates(g), g.version, n, options(g)]))));
  }
  lines.push('## Pins to re-check by hand (not applied)', '');
  lines.push(...table([label, 'Pin', 'Latest on the line', 'Options'], groups('pin').map((g) => [coordinates(g), g.version, g.proposed!, options(g)])));
  lines.push('## Held by the catalog (`versionHold`, not applied)', '');
  lines.push(
    ...table(
      [label, 'Catalog', 'Latest on the line', 'Reason'],
      groups('held').map((g) => [coordinates(g), g.version, g.proposed!, g.holds.join(' ')]),
    ),
  );
  lines.push('## New version lines (a G9/G11 ruling, never applied)', '');
  lines.push(
    ...table(
      [label, 'Catalog', 'Newest release', 'Options'],
      report.groups.filter((g) => g.newLine !== undefined).map((g) => [coordinates(g), g.version, g.newLine!, options(g)]),
    ),
  );
  if (maven) lines.push('## Generator constants (`PLUGIN_VERSIONS` in `packages/generator/src/pom.ts`, edit by hand)', '');
  if (maven) lines.push(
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
    ...groups('error').map((g) => [coordinates(g), g.version, registryText(g.errors.join('; '))]),
    ...report.generatorPins.filter((p) => p.status === 'error').map((p) => [p.key, p.version, registryText(p.errors.join('; '))]),
  ];
  lines.push('## Errors (not checked this run)', '');
  lines.push(...table([label, 'Catalog', 'Error'], errors));
  lines.push('## Review notes (mentions of an old version the bot does not rewrite)', '');
  lines.push(
    ...(report.reviewNotes.length === 0
      ? ['None.', '']
      : [...report.reviewNotes.map((n) => `- ${n.optionId}${n.file === undefined ? '' : ` (\`${n.file}\`:${n.line ?? ''})`}: ${n.message}`), '']),
  );
  lines.push(packages ? '## Not checked (no artifact or package behind the version)' : '## Not checked (no Maven artifact behind the version)', '');
  lines.push(
    ...table(
      ['Option', 'Variant', 'Version', 'Why'],
      report.unchecked.map((u) => [
        u.optionId,
        u.variantLabel,
        u.version,
        u.reason === 'no-artifacts' ? (packages ? 'no artifacts or packages' : 'no artifacts') : 'display version without a source',
      ]),
    ),
  );
  lines.push('## Options not verified for over 90 days (C1)', '');
  lines.push(...table(['Option', 'Verified', 'Days'], report.stale.map((s) => [s.optionId, s.verifiedAt, String(s.ageDays)])));
  if (report.pythonCi !== undefined) lines.push(...renderPythonCi(report.pythonCi));
  if (report.dotnetCi !== undefined) lines.push(...renderDotnetCi(report.dotnetCi));
  if (report.changedFiles.length > 0) {
    lines.push(`## ${report.applied ? 'Changed' : 'Would change'} files`, '', ...report.changedFiles.map((f) => `- \`${f}\``), '');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}
