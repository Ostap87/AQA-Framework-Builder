import { staleness } from '@fb/engine';
import type { MavenClient, PomClient } from '../freshness/maven.ts';
import { parseRelocation, relocationTarget } from '../freshness/maven.ts';
import { githubRepoOf, NpmNotFoundError } from '../freshness/npm.ts';
import type { NpmClient, NpmManifestClient } from '../freshness/npm.ts';
import { compareNpmVersions } from '../freshness/semver.ts';
import { comparePep440 } from '../freshness/pep440.ts';
import { PypiNotFoundError } from '../freshness/pypi.ts';
import type { PypiClient, PypiStatusClient } from '../freshness/pypi.ts';
import { compareNugetVersions, isNugetPreRelease, normalizeNugetVersion } from '../freshness/nuget-version.ts';
import { NugetNotFoundError, nuspecGithubRepo } from '../freshness/nuget.ts';
import type { NugetClient } from '../freshness/nuget.ts';
import { collectTargets } from '../freshness/targets.ts';
import type { CatalogFile, PackageRegistry } from '../freshness/targets.ts';
import { compareVersions, isPreRelease } from '../freshness/version.ts';
import { GithubNotFoundError } from '../metrics/github.ts';
import type { GithubClient } from '../metrics/github.ts';

export type RepoFindingKind = 'archived' | 'disabled' | 'not-found' | 'renamed' | 'inactive' | 'error';
export type ArtifactFindingKind = 'relocated' | 'relocated-later' | 'pom-not-found' | 'error';
/**
 * npm (plan 7i2): the catalog version or the `latest` release deprecated, the package or the version gone. PyPI (plan 9i):
 * the catalog version yanked (PEP 592), the project archived, deprecated or quarantined (PEP 792), the project or the
 * version gone. NuGet (plan 10i): the catalog version deprecated or unlisted, the package or the version gone.
 */
export type PackageFindingKind =
  | 'deprecated'
  | 'deprecated-latest'
  | 'yanked'
  | 'unlisted'
  | 'project-archived'
  | 'project-deprecated'
  | 'project-quarantined'
  | 'package-not-found'
  | 'version-not-found'
  | 'error';

export interface PackageFinding {
  kind: PackageFindingKind;
  /** The npm package or PyPI project name, or the NuGet package id. */
  name: string;
  /** The catalog version (`deprecated-latest`: the package's highest catalog version). */
  version: string;
  options: string[];
  /** `deprecated-latest`: the `latest` release that is deprecated. */
  release?: string;
  /** The deprecation message (often names the successor of a renamed package); PyPI: the yank or status reason. */
  message?: string;
  error?: string;
}

export interface RepoFinding {
  kind: RepoFindingKind;
  /** `owner/name` as the catalog's `githubRepo` writes it. */
  repo: string;
  options: string[];
  /** `renamed`: the name GitHub answers with. */
  renamedTo?: string;
  /** `inactive`: the last push and its age on the run date. */
  pushedAt?: string;
  ageDays?: number;
  error?: string;
}

export interface ArtifactFinding {
  kind: ArtifactFindingKind;
  /** `groupId:artifactId`. */
  coordinate: string;
  /** The catalog version (`relocated-later`: the coordinate's highest catalog version). */
  version: string;
  options: string[];
  /** `relocated-later`: the newest release whose POM relocates. */
  release?: string;
  /** `groupId:artifactId:version` the relocation points to. */
  target?: string;
  message?: string;
  error?: string;
}

export interface StatusReport {
  today: string;
  inactiveDays: number;
  repositories: { checked: number; findings: RepoFinding[] };
  /** `checked`: distinct coordinate and version pairs; `coordinates`: distinct coordinates. */
  artifacts: { checked: number; coordinates: number; findings: ArtifactFinding[] };
  /** npm packages (plan 7i2), only for a catalog with packages: `checked` name and version pairs, `names` packages. */
  packages?: { checked: number; names: number; findings: PackageFinding[]; registry?: 'pypi' | 'nuget' };
  /** Findings that need a G9 review (R-P5): neither `inactive` nor `error`. */
  actionable: number;
}

export interface StatusClients {
  github: GithubClient;
  maven: MavenClient;
  pom: PomClient;
  /** The npm registry (plan 7i2); needed when the catalog has npm packages. */
  npm?: NpmClient & NpmManifestClient;
  /** PyPI (plan 9i, N3); needed when the catalog's packages are PyPI projects. */
  pypi?: PypiClient & PypiStatusClient;
  /** nuget.org (plan 10i); needed when the catalog's packages are NuGet packages. */
  nuget?: NugetClient;
}

export interface StatusOptions {
  today: string;
  /** A repository without a push for at least this many days is `inactive` (information only). */
  inactiveDays: number;
  /** The registry of the catalog's packages (plan 9i: from catalog.json `language`); default npm. */
  packageRegistry?: PackageRegistry;
}

export const DEFAULT_INACTIVE_DAYS = 365;

const REPO_ORDER: RepoFindingKind[] = ['archived', 'disabled', 'not-found', 'renamed', 'inactive', 'error'];
const ARTIFACT_ORDER: ArtifactFindingKind[] = ['relocated', 'relocated-later', 'pom-not-found', 'error'];
const PACKAGE_ORDER: PackageFindingKind[] = [
  'package-not-found',
  'version-not-found',
  'project-archived',
  'project-quarantined',
  'project-deprecated',
  'yanked',
  'unlisted',
  'deprecated',
  'deprecated-latest',
  'error',
];
/** Paths of github.com that are not `owner/name` of a repository. */
const NOT_OWNERS = new Set(['orgs', 'sponsors', 'features', 'topics', 'marketplace', 'advisories', 'apps', 'settings', 'collections']);

const text = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));

function add(map: Map<string, Set<string>>, key: string, value: string): void {
  map.set(key, (map.get(key) ?? new Set()).add(value));
}

async function checkRepositories(
  files: CatalogFile[],
  github: GithubClient,
  options: StatusOptions,
  derived: Map<string, Set<string>> = new Map(),
): Promise<RepoFinding[]> {
  const byRepo = new Map<string, Set<string>>();
  for (const f of files) if (f.option.githubRepo !== undefined) add(byRepo, f.option.githubRepo, f.option.id);
  // npm (plan 7i2): repositories behind the packages, under the spelling the catalog already uses (names are case-insensitive).
  for (const [repo, ids] of derived) {
    const known = [...byRepo.keys()].find((r) => r.toLowerCase() === repo.toLowerCase()) ?? repo;
    for (const id of ids) add(byRepo, known, id);
  }
  const findings: RepoFinding[] = [];
  await Promise.all(
    [...byRepo].map(async ([repo, ids]) => {
      const base = { repo, options: [...ids].sort() };
      try {
        const answer = await github.repository(repo);
        if (answer.archived) findings.push({ kind: 'archived', ...base });
        if (answer.disabled === true) findings.push({ kind: 'disabled', ...base });
        // GitHub names are case-insensitive, so only another name is a rename.
        if (answer.fullName.toLowerCase() !== repo.toLowerCase()) findings.push({ kind: 'renamed', ...base, renamedTo: answer.fullName });
        const { ageDays } = staleness(answer.pushedAt, options.today);
        if (!answer.archived && ageDays >= options.inactiveDays) findings.push({ kind: 'inactive', ...base, pushedAt: answer.pushedAt, ageDays });
      } catch (error) {
        findings.push(error instanceof GithubNotFoundError ? { kind: 'not-found', ...base } : { kind: 'error', ...base, error: errorText(error) });
      }
    }),
  );
  return findings.sort((a, b) => REPO_ORDER.indexOf(a.kind) - REPO_ORDER.indexOf(b.kind) || text(a.repo, b.repo));
}

function splitKey(key: string): [string, string] {
  const at = key.lastIndexOf('@');
  return [key.slice(0, at), key.slice(at + 1)];
}

async function checkArtifacts(files: CatalogFile[], clients: StatusClients, registry: PackageRegistry): Promise<StatusReport['artifacts']> {
  // Artifacts with an own or inherited version; `bomManaged` ones take theirs from a BOM whose POM is checked itself.
  const byVersion = new Map<string, Set<string>>();
  const byCoordinate = new Map<string, Set<string>>();
  for (const t of collectTargets(files, registry).targets) {
    if (t.registry !== undefined) continue; // npm, PyPI and NuGet packages: checkPackages (plans 7i2, 9i, 10i)
    for (const c of t.coordinates) {
      add(byVersion, `${c}@${t.version}`, t.optionId);
      add(byCoordinate, c, t.optionId);
    }
  }
  const findings: ArtifactFinding[] = [];
  const relocated = new Set<string>();
  await Promise.all(
    [...byVersion].map(async ([key, ids]) => {
      const [coordinate, version] = splitKey(key);
      const [g, a] = coordinate.split(':') as [string, string];
      const base = { coordinate, version, options: [...ids].sort() };
      try {
        const pom = await clients.pom.pom(g, a, version);
        if (pom === undefined) {
          findings.push({ kind: 'pom-not-found', ...base });
          return;
        }
        const relocation = parseRelocation(pom);
        if (relocation === undefined) return;
        relocated.add(coordinate);
        findings.push({
          kind: 'relocated',
          ...base,
          target: relocationTarget(g, a, version, relocation),
          ...(relocation.message === undefined ? {} : { message: relocation.message }),
        });
      } catch (error) {
        findings.push({ kind: 'error', ...base, error: errorText(error) });
      }
    }),
  );

  const highest = new Map<string, string>();
  for (const key of byVersion.keys()) {
    const [coordinate, version] = splitKey(key);
    const known = highest.get(coordinate);
    if (known === undefined || compareVersions(version, known) > 0) highest.set(coordinate, version);
  }
  await Promise.all(
    [...byCoordinate].map(async ([coordinate, ids]) => {
      if (relocated.has(coordinate)) return;
      const [g, a] = coordinate.split(':') as [string, string];
      const version = highest.get(coordinate)!;
      const base = { coordinate, version, options: [...ids].sort() };
      try {
        const releases = (await clients.maven.versions(g, a)).filter((v) => !isPreRelease(v));
        const newest = releases.reduce<string | undefined>((best, v) => (best === undefined || compareVersions(v, best) > 0 ? v : best), undefined);
        if (newest === undefined || compareVersions(newest, version) <= 0) return;
        const pom = await clients.pom.pom(g, a, newest);
        const relocation = pom === undefined ? undefined : parseRelocation(pom);
        if (relocation === undefined) return;
        findings.push({
          kind: 'relocated-later',
          ...base,
          release: newest,
          target: relocationTarget(g, a, newest, relocation),
          ...(relocation.message === undefined ? {} : { message: relocation.message }),
        });
      } catch (error) {
        findings.push({ kind: 'error', ...base, error: errorText(error) });
      }
    }),
  );
  findings.sort(
    (x, y) =>
      ARTIFACT_ORDER.indexOf(x.kind) - ARTIFACT_ORDER.indexOf(y.kind) || text(x.coordinate, y.coordinate) || compareVersions(x.version, y.version),
  );
  return { checked: byVersion.size, coordinates: byCoordinate.size, findings };
}

/**
 * The npm packages of the catalog (plan 7i2, R-T607): the manifest of every catalog version (deprecated, gone) and the
 * `latest` release of every package (deprecated), plus the GitHub repositories behind them: the manifest's
 * `repository` and the option's `sourceUrls` on github.com.
 */
async function checkPackages(
  files: CatalogFile[],
  npm: (NpmClient & NpmManifestClient) | undefined,
): Promise<{ packages: NonNullable<StatusReport['packages']>; repos: Map<string, Set<string>> } | undefined> {
  const byVersion = new Map<string, Set<string>>();
  const byName = new Map<string, Set<string>>();
  for (const t of collectTargets(files).targets) {
    if (t.registry !== 'npm') continue;
    add(byVersion, `${t.coordinates[0]!}@${t.version}`, t.optionId);
    add(byName, t.coordinates[0]!, t.optionId);
  }
  if (byName.size === 0) return undefined;
  const repos = sourceUrlRepos(files);
  const findings: PackageFinding[] = [];
  const notFound = new Set<string>();
  const split = (key: string): [string, string] => {
    const at = key.lastIndexOf('@');
    return [key.slice(0, at), key.slice(at + 1)];
  };
  await Promise.all(
    [...byVersion].map(async ([key, ids]) => {
      const [name, version] = split(key);
      const base = { name, version, options: [...ids].sort() };
      try {
        if (npm === undefined) throw new Error('no npm registry client');
        const manifest = await npm.manifest(name, version);
        if (manifest === undefined) {
          try {
            await npm.packument(name);
            findings.push({ kind: 'version-not-found', ...base });
          } catch (error) {
            if (!(error instanceof NpmNotFoundError)) throw error;
            notFound.add(name);
            findings.push({ kind: 'package-not-found', ...base });
          }
          return;
        }
        if (manifest.githubRepo !== undefined) for (const id of ids) add(repos, manifest.githubRepo, id);
        if (manifest.deprecated !== undefined) findings.push({ kind: 'deprecated', ...base, message: manifest.deprecated });
      } catch (error) {
        findings.push({ kind: 'error', ...base, error: errorText(error) });
      }
    }),
  );
  const deprecatedVersions = new Set(findings.filter((f) => f.kind === 'deprecated').map((f) => `${f.name}@${f.version}`));
  await Promise.all(
    [...byName].map(async ([name, ids]) => {
      if (notFound.has(name) || npm === undefined) return;
      const versions = [...byVersion.keys()].map(split).filter(([n]) => n === name).map(([, v]) => v);
      const highest = versions.reduce((a, b) => (compareNpmVersions(a, b) >= 0 ? a : b));
      if (deprecatedVersions.has(`${name}@${highest}`)) return;
      try {
        const packument = await npm.packument(name);
        const latest = packument.distTags['latest'];
        const release = packument.versions.find((v) => v.version === latest);
        if (latest === undefined || release?.deprecated === undefined) return;
        findings.push({ kind: 'deprecated-latest', name, version: highest, options: [...ids].sort(), release: latest, message: release.deprecated });
      } catch (error) {
        findings.push({ kind: 'error', name, version: highest, options: [...ids].sort(), error: errorText(error) });
      }
    }),
  );
  findings.sort(
    (x, y) => PACKAGE_ORDER.indexOf(x.kind) - PACKAGE_ORDER.indexOf(y.kind) || text(x.name, y.name) || compareNpmVersions(x.version, y.version),
  );
  return { packages: { checked: byVersion.size, names: byName.size, findings }, repos };
}

/** The GitHub repositories of the `sourceUrls` of every option with packages or a package manager (plans 7i2, 9i, 10i). */
function sourceUrlRepos(files: CatalogFile[]): Map<string, Set<string>> {
  const repos = new Map<string, Set<string>>();
  for (const f of files) {
    if (!(f.option.versions ?? []).some((v) => (v.packages ?? []).length > 0 || v.packageManager !== undefined || (v.nuget ?? []).length > 0)) continue;
    for (const url of f.option.sourceUrls ?? []) {
      if (!/^https:\/\/github\.com\//.test(url)) continue;
      const repo = githubRepoOf(url);
      if (repo !== undefined && !NOT_OWNERS.has(repo.split('/')[0]!.toLowerCase())) add(repos, repo, f.option.id);
    }
  }
  return repos;
}

/** PEP 440 order where both parse, else text order (a finding's version is a catalog version, which always parses). */
const pep440Order = (a: string, b: string): number => {
  try {
    return comparePep440(a, b);
  } catch {
    return text(a, b);
  }
};

/**
 * The PyPI projects of a Python catalog (plan 9i, N3): every catalog version must be a release with files that is not
 * yanked (PEP 592), and the project's PEP 792 status (Index API) must be active; plus the GitHub repositories behind
 * them: the source URL among the project URLs and the option's `sourceUrls` on github.com.
 */
async function checkPypiPackages(
  files: CatalogFile[],
  pypi: (PypiClient & PypiStatusClient) | undefined,
): Promise<{ packages: NonNullable<StatusReport['packages']>; repos: Map<string, Set<string>> } | undefined> {
  const byVersion = new Map<string, Set<string>>();
  const byName = new Map<string, Set<string>>();
  for (const t of collectTargets(files, 'pypi').targets) {
    if (t.registry !== 'pypi') continue;
    add(byVersion, `${t.coordinates[0]!}@${t.version}`, t.optionId);
    add(byName, t.coordinates[0]!, t.optionId);
  }
  if (byName.size === 0) return undefined;
  const repos = sourceUrlRepos(files);
  const findings: PackageFinding[] = [];
  await Promise.all(
    [...byName].map(async ([name, ids]) => {
      const versions = [...byVersion.keys()].map(splitKey).filter(([n]) => n === name).map(([, v]) => v);
      const highest = versions.reduce((a, b) => (pep440Order(a, b) >= 0 ? a : b));
      try {
        if (pypi === undefined) throw new Error('no PyPI client');
        let project;
        try {
          project = await pypi.project(name);
        } catch (error) {
          if (!(error instanceof PypiNotFoundError)) throw error;
          for (const version of versions) findings.push({ kind: 'package-not-found', name, version, options: [...byVersion.get(`${name}@${version}`)!].sort() });
          return;
        }
        for (const version of versions) {
          const versionIds = [...byVersion.get(`${name}@${version}`)!];
          const base = { name, version, options: versionIds.sort() };
          const release = project.releases.find((r) => r.version === version) ?? project.releases.find((r) => pep440Order(r.version, version) === 0);
          if (release === undefined || !release.hasFiles) findings.push({ kind: 'version-not-found', ...base });
          else if (release.yanked) findings.push({ kind: 'yanked', ...base, ...(release.yankedReason === undefined ? {} : { message: release.yankedReason }) });
          if (project.githubRepo !== undefined) for (const id of versionIds) add(repos, project.githubRepo, id);
        }
        const status = await pypi.projectStatus(name);
        if (status === undefined || status.status === 'active') return;
        const kind: PackageFindingKind | undefined =
          status.status === 'archived' ? 'project-archived' : status.status === 'deprecated' ? 'project-deprecated' : status.status === 'quarantined' ? 'project-quarantined' : undefined;
        const base = { name, version: highest, options: [...ids].sort() };
        if (kind === undefined) findings.push({ kind: 'error', ...base, error: `unknown PyPI project status "${status.status}"` });
        else findings.push({ kind, ...base, ...(status.reason === undefined ? {} : { message: status.reason }) });
      } catch (error) {
        findings.push({ kind: 'error', name, version: highest, options: [...ids].sort(), error: errorText(error) });
      }
    }),
  );
  findings.sort((x, y) => PACKAGE_ORDER.indexOf(x.kind) - PACKAGE_ORDER.indexOf(y.kind) || text(x.name, y.name) || pep440Order(x.version, y.version));
  return { packages: { checked: byVersion.size, names: byName.size, findings, registry: 'pypi' }, repos };
}

/** Why nuget.org shows a version as deprecated: the reasons, the owner's message and the package to use instead. */
function deprecationText(d: { reasons: string[]; message?: string; alternate?: string }): string {
  return [d.reasons.join(', '), d.message, d.alternate === undefined ? undefined : `use ${d.alternate}`].filter((t) => t !== undefined && t !== '').join('; ');
}

/**
 * The NuGet packages of a C# catalog (plan 10i): every catalog version must be a listed release that is not deprecated;
 * a deprecated newest stable release is reported too. Plus the GitHub repositories behind them: the nuspec's
 * `repository` or `projectUrl` and the option's `sourceUrls` on github.com.
 */
async function checkNugetPackages(
  files: CatalogFile[],
  nuget: NugetClient | undefined,
): Promise<{ packages: NonNullable<StatusReport['packages']>; repos: Map<string, Set<string>> } | undefined> {
  const byId = new Map<string, Map<string, Set<string>>>();
  for (const t of collectTargets(files, 'nuget').targets) {
    if (t.registry !== 'nuget') continue;
    const versions = byId.get(t.coordinates[0]!) ?? new Map<string, Set<string>>();
    byId.set(t.coordinates[0]!, versions);
    add(versions, t.version, t.optionId);
  }
  if (byId.size === 0) return undefined;
  const repos = sourceUrlRepos(files);
  const findings: PackageFinding[] = [];
  await Promise.all(
    [...byId].map(async ([name, versions]) => {
      const optionsOf = (version: string): string[] => [...versions.get(version)!].sort();
      const highest = [...versions.keys()].reduce((a, b) => (compareNugetVersions(a, b) >= 0 ? a : b));
      const all = [...new Set([...versions.values()].flatMap((ids) => [...ids]))].sort();
      try {
        if (nuget === undefined) throw new Error('no NuGet client');
        let info;
        try {
          info = await nuget.package(name);
        } catch (error) {
          if (!(error instanceof NugetNotFoundError)) throw error;
          for (const version of versions.keys()) findings.push({ kind: 'package-not-found', name, version, options: optionsOf(version) });
          return;
        }
        let deprecated = false;
        for (const version of versions.keys()) {
          const base = { name, version, options: optionsOf(version) };
          const release = info.releases.find((r) => r.version === normalizeNugetVersion(version));
          if (release === undefined) {
            findings.push({ kind: 'version-not-found', ...base });
            continue;
          }
          if (!release.listed) findings.push({ kind: 'unlisted', ...base });
          if (release.deprecation !== undefined) {
            deprecated ||= version === highest;
            findings.push({ kind: 'deprecated', ...base, message: deprecationText(release.deprecation) });
          }
        }
        const newest = info.releases.filter((r) => r.listed && !isNugetPreRelease(r.version)).at(-1);
        if (!deprecated && newest?.deprecation !== undefined) {
          findings.push({ kind: 'deprecated-latest', name, version: highest, options: all, release: newest.version, message: deprecationText(newest.deprecation) });
        }
        const nuspec = await nuget.nuspec(name, highest);
        const repo = nuspec === undefined ? undefined : nuspecGithubRepo(nuspec);
        if (repo !== undefined) for (const id of all) add(repos, repo, id);
      } catch (error) {
        findings.push({ kind: 'error', name, version: highest, options: all, error: errorText(error) });
      }
    }),
  );
  findings.sort((x, y) => PACKAGE_ORDER.indexOf(x.kind) - PACKAGE_ORDER.indexOf(y.kind) || text(x.name, y.name) || compareNugetVersions(x.version, y.version));
  const checked = [...byId.values()].reduce((sum, versions) => sum + versions.size, 0);
  return { packages: { checked, names: byId.size, findings, registry: 'nuget' }, repos };
}

/** The upstream status of every catalog library (plan 4b); a report only, the catalog is never changed. */
export async function checkStatus(files: CatalogFile[], clients: StatusClients, options: StatusOptions): Promise<StatusReport> {
  const registry = options.packageRegistry ?? 'npm';
  const npm = registry === 'nuget' ? await checkNugetPackages(files, clients.nuget) : registry === 'pypi' ? await checkPypiPackages(files, clients.pypi) : await checkPackages(files, clients.npm);
  const [repoFindings, artifacts] = await Promise.all([
    checkRepositories(files, clients.github, options, npm?.repos),
    checkArtifacts(files, clients, registry),
  ]);
  const repos = new Set(files.flatMap((f) => (f.option.githubRepo === undefined ? [] : [f.option.githubRepo])));
  for (const repo of npm?.repos.keys() ?? []) if (![...repos].some((r) => r.toLowerCase() === repo.toLowerCase())) repos.add(repo);
  const actionable =
    repoFindings.filter((f) => f.kind !== 'inactive' && f.kind !== 'error').length +
    artifacts.findings.filter((f) => f.kind !== 'error').length +
    (npm?.packages.findings.filter((f) => f.kind !== 'error').length ?? 0);
  return {
    today: options.today,
    inactiveDays: options.inactiveDays,
    repositories: { checked: repos.size, findings: repoFindings },
    artifacts,
    ...(npm === undefined ? {} : { packages: npm.packages }),
    actionable,
  };
}
