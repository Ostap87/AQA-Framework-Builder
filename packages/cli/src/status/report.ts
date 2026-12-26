import type { ArtifactFinding, ArtifactFindingKind, PackageFinding, PackageFindingKind, RepoFinding, RepoFindingKind, StatusReport } from './check.ts';
import { registryText } from '../registry-text.ts';

const cell = (text: string): string => text.replace(/\|/g, '\\|');

function table(header: string[], rows: string[][]): string[] {
  if (rows.length === 0) return ['None.', ''];
  return [`| ${header.join(' | ')} |`, `|${header.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`), ''];
}

export function statusCounts(report: StatusReport): Record<RepoFindingKind | ArtifactFindingKind | 'repoError' | 'artifactError', number> {
  const repo = (k: RepoFindingKind): number => report.repositories.findings.filter((f) => f.kind === k).length;
  const artifact = (k: ArtifactFindingKind): number => report.artifacts.findings.filter((f) => f.kind === k).length;
  return {
    archived: repo('archived'),
    disabled: repo('disabled'),
    'not-found': repo('not-found'),
    renamed: repo('renamed'),
    inactive: repo('inactive'),
    repoError: repo('error'),
    relocated: artifact('relocated'),
    'relocated-later': artifact('relocated-later'),
    'pom-not-found': artifact('pom-not-found'),
    artifactError: artifact('error'),
    error: repo('error') + artifact('error'),
  };
}

/** Counts of the npm (plan 7i2), PyPI (plan 9i) or NuGet (plan 10i) findings. */
export function packageCounts(report: StatusReport): Record<PackageFindingKind, number> {
  const count = (k: PackageFindingKind): number => (report.packages?.findings ?? []).filter((f) => f.kind === k).length;
  return {
    deprecated: count('deprecated'),
    'deprecated-latest': count('deprecated-latest'),
    yanked: count('yanked'),
    unlisted: count('unlisted'),
    'project-archived': count('project-archived'),
    'project-deprecated': count('project-deprecated'),
    'project-quarantined': count('project-quarantined'),
    'package-not-found': count('package-not-found'),
    'version-not-found': count('version-not-found'),
    error: count('error'),
  };
}

/** One summary line for the console. */
export function statusSummary(report: StatusReport): string {
  const c = statusCounts(report);
  const p = packageCounts(report);
  return (
    `status ${report.today}: ${report.actionable} to review; ${report.repositories.checked} repositories ` +
    `(${c.archived} archived, ${c.disabled} disabled, ${c['not-found']} not found, ${c.renamed} renamed, ${c.inactive} inactive, ${c.repoError} error(s)); ` +
    `${report.artifacts.checked} artifact versions (${c.relocated} relocated, ${c['relocated-later']} relocated in a newer release, ` +
    `${c['pom-not-found']} POM not found, ${c.artifactError} error(s))` +
    (report.packages === undefined
      ? ''
      : report.packages.registry === 'nuget'
        ? `; ${report.packages.checked} NuGet package versions (${p.deprecated} deprecated, ${p['deprecated-latest']} with a deprecated newest release, ` +
          `${p.unlisted} unlisted, ${p['package-not-found']} package not found, ${p['version-not-found']} version not found, ${p.error} error(s))`
      : report.packages.registry === 'pypi'
        ? `; ${report.packages.checked} PyPI project versions (${p.yanked} yanked, ${p['project-archived']} archived, ${p['project-deprecated']} deprecated, ` +
          `${p['project-quarantined']} quarantined, ${p['package-not-found']} project not found, ${p['version-not-found']} version not found, ${p.error} error(s))`
        : `; ${report.packages.checked} npm package versions (${p.deprecated} deprecated, ${p['deprecated-latest']} with a deprecated latest release, ` +
        `${p['package-not-found']} package not found, ${p['version-not-found']} version not found, ${p.error} error(s))`)
  );
}

const link = (repo: string): string => `[${repo}](https://github.com/${repo})`;
const options = (f: { options: string[] }): string => f.options.join(', ');

/** The Markdown report: the job summary and the body of the status issue (plan 4b). */
export function renderStatusMarkdown(report: StatusReport): string {
  const c = statusCounts(report);
  const repos = (kind: RepoFindingKind): RepoFinding[] => report.repositories.findings.filter((f) => f.kind === kind);
  const artifacts = (kind: ArtifactFindingKind): ArtifactFinding[] => report.artifacts.findings.filter((f) => f.kind === kind);
  const p = packageCounts(report);
  const lines: string[] = [
    `# Catalog status check (${report.today})`,
    '',
    (report.packages === undefined
      ? "Upstream status of every catalog library (plan 4b): the GitHub repository of each option's `githubRepo` and the Maven Central POM of each catalog artifact version. "
      : report.packages.registry === 'nuget'
        ? "Upstream status of every catalog library (plans 4b and 10i): the GitHub repository of each option's `githubRepo` and of each NuGet package " +
          "(the nuspec's `repository` or project URL, the option's `sourceUrls`) and the nuget.org metadata of each catalog package version (deprecated, unlisted, missing). "
      : report.packages.registry === 'pypi'
        ? "Upstream status of every catalog library (plans 4b and 9i): the GitHub repository of each option's `githubRepo` and of each PyPI project " +
          "(the project's source URL, the option's `sourceUrls`) and the PyPI metadata of each catalog package version (yanked releases, PEP 792 project status). "
        : "Upstream status of every catalog library (plans 4b and 7i2): the GitHub repository of each option's `githubRepo` and of each npm package " +
        "(the package's `repository`, the option's `sourceUrls`), the Maven Central POM of each catalog artifact version and the npm registry metadata of each catalog package version. ") +
      'Report only: the catalog is not changed; replacing or deprecating an option is a G9 review.',
    '',
    `- To review: ${report.actionable}`,
    `- GitHub repositories: ${report.repositories.checked} checked; archived: ${c.archived}; disabled: ${c.disabled}; not found: ${c['not-found']}; renamed: ${c.renamed}; inactive (no push for ${report.inactiveDays} days or more): ${c.inactive}; errors: ${c.repoError}`,
    `- Maven artifacts: ${report.artifacts.checked} versions of ${report.artifacts.coordinates} artifacts checked; relocated: ${c.relocated}; relocated in a newer release: ${c['relocated-later']}; POM not found: ${c['pom-not-found']}; errors: ${c.artifactError}`,
    ...(report.packages === undefined
      ? []
      : report.packages.registry === 'nuget'
        ? [
            `- NuGet packages: ${report.packages.checked} versions of ${report.packages.names} packages checked; deprecated: ${p.deprecated}; deprecated newest release: ${p['deprecated-latest']}; unlisted: ${p.unlisted}; package not found: ${p['package-not-found']}; version not found: ${p['version-not-found']}; errors: ${p.error}`,
          ]
      : report.packages.registry === 'pypi'
        ? [
            `- PyPI projects: ${report.packages.checked} versions of ${report.packages.names} projects checked; yanked: ${p.yanked}; archived: ${p['project-archived']}; deprecated: ${p['project-deprecated']}; quarantined: ${p['project-quarantined']}; project not found: ${p['package-not-found']}; version not found: ${p['version-not-found']}; errors: ${p.error}`,
          ]
        : [
          `- npm packages: ${report.packages.checked} versions of ${report.packages.names} packages checked; deprecated: ${p.deprecated}; deprecated latest release: ${p['deprecated-latest']}; package not found: ${p['package-not-found']}; version not found: ${p['version-not-found']}; errors: ${p.error}`,
        ]),
    '',
    '## Archived or disabled repositories (no longer maintained)',
    '',
    ...table(
      ['Repository', 'Status', 'Options'],
      [...repos('archived'), ...repos('disabled')].map((f) => [link(f.repo), f.kind, options(f)]),
    ),
    '## Repositories not found (deleted, private or a wrong `githubRepo`)',
    '',
    ...table(['Repository', 'Options'], repos('not-found').map((f) => [`\`${f.repo}\``, options(f)])),
    report.packages === undefined ? '## Renamed repositories (update `githubRepo`)' : '## Renamed repositories (update `githubRepo` or `sourceUrls`)',
    '',
    ...table(['Catalog', 'GitHub now', 'Options'], repos('renamed').map((f) => [`\`${f.repo}\``, link(f.renamedTo!), options(f)])),
    '## Relocated artifacts (the POM of the catalog version points elsewhere)',
    '',
    ...table(
      ['Artifact', 'Version', 'Relocated to', 'Message', 'Options'],
      artifacts('relocated').map((f) => [`\`${f.coordinate}\``, f.version, `\`${f.target!}\``, registryText(f.message), options(f)]),
    ),
    '## Artifacts relocated in a newer release',
    '',
    ...table(
      ['Artifact', 'Catalog', 'Release', 'Relocated to', 'Message', 'Options'],
      artifacts('relocated-later').map((f) => [`\`${f.coordinate}\``, f.version, f.release!, `\`${f.target!}\``, registryText(f.message), options(f)]),
    ),
    '## POM not found on Maven Central',
    '',
    ...table(['Artifact', 'Version', 'Options'], artifacts('pom-not-found').map((f) => [`\`${f.coordinate}\``, f.version, options(f)])),
    `## Inactive repositories (no push for ${report.inactiveDays} days or more; information only)`,
    '',
    ...table(['Repository', 'Last push', 'Days', 'Options'], repos('inactive').map((f) => [link(f.repo), f.pushedAt!, String(f.ageDays!), options(f)])),
    ...(report.packages === undefined ? [] : report.packages.registry === 'nuget' ? nugetSections(report) : report.packages.registry === 'pypi' ? pypiSections(report) : npmSections(report)),
    '## Errors (not checked this run)',
    '',
    ...table(
      [report.packages === undefined ? 'Repository or artifact' : 'Repository, artifact or package', 'Error'],
      [
        ...repos('error').map((f) => [`\`${f.repo}\``, registryText(f.error)]),
        ...artifacts('error').map((f) => [`\`${f.coordinate}:${f.version}\``, registryText(f.error)]),
        ...(report.packages?.findings ?? []).filter((f) => f.kind === 'error').map((f) => [`\`${f.name}@${f.version}\``, registryText(f.error)]),
      ],
    ),
  ];
  return `${lines.join('\n').trimEnd()}\n`;
}

/** The npm sections (plan 7i2), only for a catalog with packages. */
function npmSections(report: StatusReport): string[] {
  const packages = (kind: PackageFindingKind): PackageFinding[] => (report.packages?.findings ?? []).filter((f) => f.kind === kind);
  return [
    '## npm packages or versions not found (unpublished or a wrong name)',
    '',
    ...table(
      ['Package', 'Version', 'Status', 'Options'],
      [...packages('package-not-found'), ...packages('version-not-found')].map((f) => [`\`${f.name}\``, f.version, f.kind, options(f)]),
    ),
    '## Deprecated npm versions (the catalog version)',
    '',
    ...table(['Package', 'Version', 'Message', 'Options'], packages('deprecated').map((f) => [`\`${f.name}\``, f.version, registryText(f.message), options(f)])),
    '## npm packages whose latest release is deprecated',
    '',
    ...table(
      ['Package', 'Catalog', 'Latest', 'Message', 'Options'],
      packages('deprecated-latest').map((f) => [`\`${f.name}\``, f.version, f.release ?? '', registryText(f.message), options(f)]),
    ),
  ];
}

/** The NuGet sections (plan 10i), only for a C# catalog with packages. */
function nugetSections(report: StatusReport): string[] {
  const packages = (kind: PackageFindingKind): PackageFinding[] => (report.packages?.findings ?? []).filter((f) => f.kind === kind);
  return [
    '## NuGet packages or versions not found or unlisted',
    '',
    ...table(
      ['Package', 'Version', 'Status', 'Options'],
      [...packages('package-not-found'), ...packages('version-not-found'), ...packages('unlisted')].map((f) => [`\`${f.name}\``, f.version, f.kind, options(f)]),
    ),
    '## Deprecated NuGet versions (the catalog version)',
    '',
    ...table(['Package', 'Version', 'Reason', 'Options'], packages('deprecated').map((f) => [`\`${f.name}\``, f.version, registryText(f.message), options(f)])),
    '## NuGet packages whose newest release is deprecated',
    '',
    ...table(
      ['Package', 'Catalog', 'Newest', 'Reason', 'Options'],
      packages('deprecated-latest').map((f) => [`\`${f.name}\``, f.version, f.release ?? '', registryText(f.message), options(f)]),
    ),
  ];
}

/** The PyPI sections (plan 9i, N3), only for a Python catalog with packages. */
function pypiSections(report: StatusReport): string[] {
  const packages = (kind: PackageFindingKind): PackageFinding[] => (report.packages?.findings ?? []).filter((f) => f.kind === kind);
  return [
    '## PyPI projects or versions not found (removed or a wrong name)',
    '',
    ...table(
      ['Project', 'Version', 'Status', 'Options'],
      [...packages('package-not-found'), ...packages('version-not-found')].map((f) => [`\`${f.name}\``, f.version, f.kind, options(f)]),
    ),
    '## Yanked PyPI releases (the catalog version, PEP 592)',
    '',
    ...table(['Project', 'Version', 'Reason', 'Options'], packages('yanked').map((f) => [`\`${f.name}\``, f.version, registryText(f.message), options(f)])),
    '## Archived, deprecated or quarantined PyPI projects (PEP 792)',
    '',
    ...table(
      ['Project', 'Catalog', 'Status', 'Reason', 'Options'],
      [...packages('project-archived'), ...packages('project-quarantined'), ...packages('project-deprecated')].map((f) => [
        `\`${f.name}\``,
        f.version,
        f.kind.replace('project-', ''),
        registryText(f.message),
        options(f),
      ]),
    ),
  ];
}