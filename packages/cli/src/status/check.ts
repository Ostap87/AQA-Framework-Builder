import { staleness } from '@fb/engine';
import type { MavenClient, PomClient } from '../freshness/maven.ts';
import { parseRelocation, relocationTarget } from '../freshness/maven.ts';
import { collectTargets } from '../freshness/targets.ts';
import type { CatalogFile } from '../freshness/targets.ts';
import { compareVersions, isPreRelease } from '../freshness/version.ts';
import { GithubNotFoundError } from '../metrics/github.ts';
import type { GithubClient } from '../metrics/github.ts';

export type RepoFindingKind = 'archived' | 'disabled' | 'not-found' | 'renamed' | 'inactive' | 'error';
export type ArtifactFindingKind = 'relocated' | 'relocated-later' | 'pom-not-found' | 'error';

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
  /** Findings that need a G9 review (R-P5): neither `inactive` nor `error`. */
  actionable: number;
}

export interface StatusClients {
  github: GithubClient;
  maven: MavenClient;
  pom: PomClient;
}

export interface StatusOptions {
  today: string;
  /** A repository without a push for at least this many days is `inactive` (information only). */
  inactiveDays: number;
}

export const DEFAULT_INACTIVE_DAYS = 365;

const REPO_ORDER: RepoFindingKind[] = ['archived', 'disabled', 'not-found', 'renamed', 'inactive', 'error'];
const ARTIFACT_ORDER: ArtifactFindingKind[] = ['relocated', 'relocated-later', 'pom-not-found', 'error'];

const text = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));

function add(map: Map<string, Set<string>>, key: string, value: string): void {
  map.set(key, (map.get(key) ?? new Set()).add(value));
}

async function checkRepositories(files: CatalogFile[], github: GithubClient, options: StatusOptions): Promise<RepoFinding[]> {
  const byRepo = new Map<string, Set<string>>();
  for (const f of files) if (f.option.githubRepo !== undefined) add(byRepo, f.option.githubRepo, f.option.id);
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

async function checkArtifacts(files: CatalogFile[], clients: StatusClients): Promise<StatusReport['artifacts']> {
  // Artifacts with an own or inherited version; `bomManaged` ones take theirs from a BOM whose POM is checked itself.
  const byVersion = new Map<string, Set<string>>();
  const byCoordinate = new Map<string, Set<string>>();
  for (const t of collectTargets(files).targets) {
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

/** The upstream status of every catalog library (plan 4b); a report only, the catalog is never changed. */
export async function checkStatus(files: CatalogFile[], clients: StatusClients, options: StatusOptions): Promise<StatusReport> {
  const [repoFindings, artifacts] = await Promise.all([checkRepositories(files, clients.github, options), checkArtifacts(files, clients)]);
  const repos = new Set(files.flatMap((f) => (f.option.githubRepo === undefined ? [] : [f.option.githubRepo])));
  const actionable =
    repoFindings.filter((f) => f.kind !== 'inactive' && f.kind !== 'error').length + artifacts.findings.filter((f) => f.kind !== 'error').length;
  return {
    today: options.today,
    inactiveDays: options.inactiveDays,
    repositories: { checked: repos.size, findings: repoFindings },
    artifacts,
    actionable,
  };
}
