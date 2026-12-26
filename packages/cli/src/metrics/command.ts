import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { staleness, validateCatalog } from '@fb/engine';
import type { Catalog, CatalogMetrics, PackageMetrics, RepoMetrics } from '@fb/engine';
import { httpNpmClient, NPM_DOWNLOADS_API, PACKAGE_MANAGER_PACKAGES } from '../freshness/npm.ts';
import type { NpmDownloadsClient, NpmManifestClient } from '../freshness/npm.ts';
import { compareNugetVersions } from '../freshness/nuget-version.ts';
import { httpNugetClient, NUGET_DOWNLOADS_SOURCE, nugetKey, nuspecGithubRepo } from '../freshness/nuget.ts';
import type { NugetClient, NugetDownloadsClient } from '../freshness/nuget.ts';
import { comparePep440 } from '../freshness/pep440.ts';
import { httpPypiClient, PYPI_PACKAGE_MANAGER_PACKAGES, PYPISTATS_API } from '../freshness/pypi.ts';
import type { PypiClient, PypiDownloadsClient } from '../freshness/pypi.ts';
import { compareNpmVersions } from '../freshness/semver.ts';
import { packageRegistryOf } from '../freshness/targets.ts';
import type { PackageRegistry } from '../freshness/targets.ts';
import { loadCatalogFromDir, loadSchemas } from '../fs-catalog.ts';
import { catalogLanguageOf } from '../language-support.ts';
import { UsageError } from '../usage-error.ts';
import { GithubNotFoundError, httpGithubClient } from './github.ts';
import type { GithubClient } from './github.ts';

export const METRICS_USAGE = `Usage: fb metrics [--write] [--older-than-days <n>] [--catalog <dir>] [--today YYYY-MM-DD]

  Collects GitHub metrics (stars, archived, last push, latest release) of every option's githubRepo (plan 3f2, A3 tier 2).
  For a catalog with npm packages (plan 7i2) also the weekly downloads of every package (npm downloads API) and the
  GitHub metrics of the repository each package names. A Python catalog's PyPI projects (plan 9i) get their weekly
  downloads from pypistats.org; a project without a pypistats.org count (none, or one failing request) keeps its stale
  weekly downloads from the existing metrics.json or is left out. When pypistats.org is down (3 failures in a row or
  more than half failed) every project falls back that way and collectedAt keeps that file's date. A C# catalog's NuGet
  packages (plan 10i) get their total downloads, of all versions since the package was published, from nuget.org's
  search service, which gives no weekly number.
  Set GITHUB_TOKEN or GH_TOKEN to raise the API rate limit (unauthenticated: 60 requests per hour).
  --write            write <catalog>/metrics.json (default: print a summary only)
  --older-than-days  with --write: keep metrics.json without any request while it is younger than <n> days
                     and has an entry for every githubRepo (the weekly bot's schedule, plan 4b)
  --catalog          catalog directory (default: catalog/java in the repository)
  --today            the collection date (default: today, UTC)
`;

export const METRICS_SOURCE = 'https://docs.github.com/en/rest/repos/repos#get-a-repository';
/** Where the weekly downloads come from (plan 7i2). */
export const DOWNLOADS_SOURCE = `${NPM_DOWNLOADS_API}/downloads/point/last-week/`;
/** Where the weekly downloads of PyPI projects come from (plan 9i, N3). */
export const PYPI_DOWNLOADS_SOURCE = `${PYPISTATS_API}/packages/`;

export interface MetricsDeps {
  defaultCatalogDir: string;
  client?: GithubClient;
  /** The npm registry and downloads API (plan 7i2); default: registry.npmjs.org and api.npmjs.org. */
  npm?: NpmManifestClient & NpmDownloadsClient;
  /** PyPI and pypistats.org (plan 9i, N3) for a Python catalog; default: pypi.org and pypistats.org. */
  pypi?: PypiClient & PypiDownloadsClient;
  /** nuget.org (plan 10i) for a C# catalog; default: api.nuget.org and its search service. */
  nuget?: NugetClient & NugetDownloadsClient;
  /** The clock, read only when `--today` is missing. */
  now?: () => Date;
  /** The environment the token is read from (default: `process.env`). */
  env?: Record<string, string | undefined>;
  stdout: (text: string) => void;
}

/** `metrics.json` text: repositories sorted by name, two-space indent, final newline (stable diffs for the bot, plan 4b). */
export function renderMetrics(metrics: CatalogMetrics): string {
  const repositories = Object.fromEntries(Object.keys(metrics.repositories).sort().map((k) => [k, metrics.repositories[k]]));
  const packages = metrics.packages === undefined ? undefined : Object.fromEntries(Object.keys(metrics.packages).sort().map((k) => [k, metrics.packages![k]]));
  const npm = packages === undefined ? {} : { downloadsSource: metrics.downloadsSource, packages };
  return `${JSON.stringify({ collectedAt: metrics.collectedAt, source: metrics.source, repositories, ...npm }, null, 2)}\n`;
}

/**
 * The npm packages of a catalog (plan 7i2), or its PyPI projects (plan 9i), with their highest catalog version:
 * `packages` and `packageManager`; or its NuGet packages (plan 10i), `nuget`, under the first spelling of each id.
 */
export function catalogPackages(catalog: Catalog, registry: PackageRegistry = 'npm'): Map<string, string> {
  const compare = registry === 'nuget' ? compareNugetVersions : registry === 'pypi' ? comparePep440 : compareNpmVersions;
  const managers = registry === 'pypi' ? PYPI_PACKAGE_MANAGER_PACKAGES : PACKAGE_MANAGER_PACKAGES;
  const versions = new Map<string, string>();
  const note = (name: string, version: string): void => {
    const known = versions.get(name);
    if (known === undefined || compare(version, known) > 0) versions.set(name, version);
  };
  const ids = new Map<string, string>();
  for (const option of catalog.options) {
    for (const variant of option.versions ?? []) {
      if (registry === 'nuget') {
        for (const p of variant.nuget ?? []) {
          if (!ids.has(nugetKey(p.id))) ids.set(nugetKey(p.id), p.id);
          note(ids.get(nugetKey(p.id))!, p.version);
        }
        continue;
      }
      for (const p of variant.packages ?? []) note(p.name, p.version);
      const manager = variant.packageManager === undefined ? null : /^([a-z]+)@(.+)$/.exec(variant.packageManager);
      const name = manager === null ? undefined : managers[manager[1]!];
      if (name !== undefined) note(name, manager![2]!);
    }
  }
  return new Map([...versions].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

export async function metricsCommand(argv: string[], deps: MetricsDeps): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        write: { type: 'boolean', default: false },
        catalog: { type: 'string' },
        today: { type: 'string' },
        'older-than-days': { type: 'string' },
      },
      strict: true,
    }));
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
  const today = values.today ?? (deps.now ?? (() => new Date()))().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new UsageError(`--today must be YYYY-MM-DD, got "${today}".`);

  const olderThan = values['older-than-days'];
  if (olderThan !== undefined) {
    if (!values.write) throw new UsageError('--older-than-days needs --write.');
    if (!/^\d+$/.test(olderThan)) throw new UsageError(`--older-than-days must be a whole number, got "${olderThan}".`);
  }

  const dir = values.catalog ?? deps.defaultCatalogDir;
  const language = await catalogLanguageOf(dir);
  const registry = packageRegistryOf(language);
  const catalog = await loadCatalogFromDir(dir);
  const optionRepos = [...new Set(catalog.options.flatMap((o) => (o.githubRepo === undefined ? [] : [o.githubRepo])))].sort();
  const packageVersions = catalogPackages(catalog, registry);
  if (olderThan !== undefined && catalog.metrics !== undefined) {
    const current = catalog.metrics;
    const { ageDays } = staleness(current.collectedAt, today);
    if (
      ageDays < Number(olderThan) &&
      optionRepos.every((r) => current.repositories[r] !== undefined) &&
      // PyPI: a project pypistats.org has no count for stays out of metrics.json, so only a file without any downloads
      // (pypistats.org was unavailable) is refreshed early; a new project waits for the next refresh.
      // NuGet: the same for a package the search service does not list.
      ((registry !== 'npm' && current.packages !== undefined) || [...packageVersions.keys()].every((p) => current.packages?.[p] !== undefined))
    ) {
      deps.stdout(`metrics ${today}: kept metrics.json collected ${current.collectedAt} (${ageDays} days old, refreshed from ${olderThan} days)\n`);
      return 0;
    }
  }
  const env = deps.env ?? process.env;
  const token = env['GITHUB_TOKEN'] || env['GH_TOKEN'] || undefined;
  const client = deps.client ?? httpGithubClient(token === undefined ? {} : { token });

  const failures: string[] = [];
  // npm (plan 7i2): weekly downloads and the repository of each package's highest catalog version. PyPI (plan 9i): the
  // same from pypistats.org and the project's URLs. A project pypistats.org has no count for (404, no `last_week`, or
  // its request failing after the retries while the service answers the others: security review RN3-7) keeps
  // its weekly downloads from the existing metrics.json (the cache) or, without a previous value, is left out (with its
  // repository); the other projects keep their fresh counts and `collectedAt` is today. pypistats.org down as a whole
  // (`DOWNLOADS_OUTAGE_IN_A_ROW` failures in a row, or most requests failing) is no failure either: every project falls
  // back the same way and `collectedAt` keeps
  // the previous date, so the file never looks fresher than its downloads and the next `--older-than-days` run tries
  // pypistats.org again.
  const npm = registry !== 'npm' || packageVersions.size === 0 ? undefined : (deps.npm ?? httpNpmClient());
  const pypi = registry !== 'pypi' || packageVersions.size === 0 ? undefined : (deps.pypi ?? httpPypiClient());
  const nuget = registry !== 'nuget' || packageVersions.size === 0 ? undefined : (deps.nuget ?? httpNugetClient());
  let downloadCounts = new Map<string, number>();
  let downloadsFallback: string | undefined;
  const previous = registry === 'npm' ? undefined : catalog.metrics;
  // NuGet (plan 10i): total downloads; a failing nuget.org fails the run like npm, and a package its search service does
  // not list keeps the number of the existing metrics.json or is left out.
  if (nuget !== undefined) {
    try {
      downloadCounts = await nuget.totalDownloads([...packageVersions.keys()]);
    } catch (error) {
      failures.push(`NuGet downloads: ${(error as Error).message}`);
    }
  }
  if (npm !== undefined) {
    try {
      downloadCounts = await npm.weeklyDownloads([...packageVersions.keys()]);
    } catch (error) {
      failures.push(`npm downloads: ${(error as Error).message}`);
    }
  }
  if (pypi !== undefined) {
    try {
      downloadCounts = await pypi.weeklyDownloads([...packageVersions.keys()]);
    } catch (error) {
      downloadsFallback = (error as Error).message;
    }
  }
  const stale: string[] = [];
  const dropped: string[] = [];
  // GitHub names are case-insensitive: keep the spelling an option's githubRepo already uses.
  const spelled = (repo: string | undefined): string | null =>
    repo === undefined ? null : (optionRepos.find((r) => r.toLowerCase() === repo.toLowerCase()) ?? repo);
  const packageEntries = await Promise.all(
    [...packageVersions].map(async ([name, version]): Promise<[string, PackageMetrics] | undefined> => {
      try {
        if (nuget !== undefined) {
          const totalDownloads = downloadCounts.get(name) ?? previous?.packages?.[name]?.totalDownloads;
          if (!downloadCounts.has(name) && failures.length === 0) (totalDownloads === undefined ? dropped : stale).push(name);
          if (totalDownloads === undefined) return undefined;
          const nuspec = await nuget.nuspec(name, version);
          if (nuspec === undefined) throw new Error(`${name} ${version} is not on nuget.org`);
          return [name, { totalDownloads, repository: spelled(nuspecGithubRepo(nuspec)) }];
        }
        let weeklyDownloads = downloadCounts.get(name);
        if (weeklyDownloads === undefined && pypi !== undefined) {
          weeklyDownloads = previous?.packages?.[name]?.weeklyDownloads;
          (weeklyDownloads === undefined ? dropped : stale).push(name);
        }
        if (weeklyDownloads === undefined) return undefined;
        let repo: string | undefined;
        if (pypi !== undefined) repo = (await pypi.project(name)).githubRepo;
        else {
          const manifest = await npm!.manifest(name, version);
          if (manifest === undefined) throw new Error(`${name}@${version} is not on the npm registry`);
          repo = manifest.githubRepo;
        }
        return [name, { weeklyDownloads, repository: spelled(repo) }];
      } catch (error) {
        failures.push(`${name}: ${(error as Error).message}`);
        return undefined;
      }
    }),
  );
  if (failures.length > 0) {
    throw new Error(`${registry === 'nuget' ? 'NuGet' : registry === 'pypi' ? 'PyPI' : 'npm'} metrics failed; nothing was written:\n${failures.sort().map((f) => `  ${f}`).join('\n')}`);
  }
  const packageRepos = packageEntries.flatMap((e) => (e === undefined || e[1].repository === null ? [] : [e[1].repository]));
  // Every option's githubRepo as written; a package's repository only when no option names it (in any letter case).
  const known = new Map<string, string>();
  for (const r of [...optionRepos, ...packageRepos]) if (!known.has(r.toLowerCase())) known.set(r.toLowerCase(), r);
  for (const e of packageEntries) if (e !== undefined && e[1].repository !== null) e[1].repository = known.get(e[1].repository.toLowerCase())!;
  const repos = [...new Set([...optionRepos, ...known.values()])].sort();
  const renamed: string[] = [];
  // A repository only a package manifest names (third-party data) that GitHub does not know is dropped, not fatal.
  const optionRepoKeys = new Set(optionRepos.map((r) => r.toLowerCase()));
  const missing: string[] = [];
  const entries = await Promise.all(
    repos.map(async (name): Promise<[string, RepoMetrics] | undefined> => {
      try {
        const [repo, latestRelease] = await Promise.all([client.repository(name), client.latestRelease(name)]);
        if (repo.fullName !== name) renamed.push(`${name} -> ${repo.fullName}`);
        return [name, { url: repo.url, stars: repo.stars, archived: repo.archived, pushedAt: repo.pushedAt, latestRelease }];
      } catch (error) {
        if (error instanceof GithubNotFoundError && !optionRepoKeys.has(name.toLowerCase())) missing.push(name);
        else failures.push(`${name}: ${(error as Error).message}`);
        return undefined;
      }
    }),
  );
  for (const e of packageEntries) if (e !== undefined && e[1].repository !== null && missing.includes(e[1].repository)) e[1].repository = null;
  if (failures.length > 0) {
    throw new Error(`GitHub metrics failed; nothing was written:\n${failures.sort().map((f) => `  ${f}`).join('\n')}`);
  }

  stale.sort();
  dropped.sort();
  const packages = packageEntries.filter((e) => e !== undefined);
  const metrics: CatalogMetrics = {
    collectedAt: downloadsFallback !== undefined && stale.length > 0 ? previous!.collectedAt : today,
    source: METRICS_SOURCE,
    repositories: Object.fromEntries(entries.filter((e) => e !== undefined)),
    ...(packageVersions.size === 0 || packages.length === 0
      ? {}
      : { downloadsSource: registry === 'nuget' ? NUGET_DOWNLOADS_SOURCE : registry === 'pypi' ? PYPI_DOWNLOADS_SOURCE : DOWNLOADS_SOURCE, packages: Object.fromEntries(packages) }),
  };
  const archived = repos.filter((name) => metrics.repositories[name]?.archived === true);
  const lines = [`metrics ${today}: ${repos.length - missing.length} repositories${packageVersions.size === 0 ? '' : `, ${packageVersions.size} ${registry === 'nuget' ? 'NuGet packages' : registry === 'pypi' ? 'PyPI projects' : 'npm packages'}`}`];
  if (downloadsFallback !== undefined && stale.length === 0) {
    lines.push(`  pypistats.org unavailable, GitHub metrics only (no weekly downloads): ${downloadsFallback}`);
  } else if (downloadsFallback !== undefined) {
    lines.push(
      `  pypistats.org unavailable, kept the stale weekly downloads of ${stale.length} PyPI projects from metrics.json collected ${previous!.collectedAt} (collectedAt stays ${previous!.collectedAt}): ${downloadsFallback}`,
    );
    if (dropped.length > 0) lines.push(`  no previous weekly downloads, left out: ${dropped.join(', ')}`);
  } else if (nuget !== undefined) {
    if (stale.length > 0) lines.push(`  not in the nuget.org search, kept the stale total downloads from metrics.json collected ${previous!.collectedAt}: ${stale.join(', ')}`);
    if (dropped.length > 0) lines.push(`  not in the nuget.org search and no previous total downloads, left out: ${dropped.join(', ')}`);
  } else {
    if (stale.length > 0) lines.push(`  no pypistats.org count, kept the stale weekly downloads from metrics.json collected ${previous!.collectedAt}: ${stale.join(', ')}`);
    if (dropped.length > 0) lines.push(`  no pypistats.org count and no previous weekly downloads, left out: ${dropped.join(', ')}`);
  }
  for (const r of renamed.sort()) lines.push(`  renamed (update githubRepo): ${r}`);
  for (const a of archived) lines.push(`  archived: ${a}`);
  for (const m of missing.sort()) lines.push(`  not found on GitHub (a package's repository, left out): ${m}`);

  if (values.write) {
    const issues = validateCatalog({ ...catalog, metrics }, await loadSchemas(dir));
    if (issues.length > 0) {
      throw new Error(`The catalog with these metrics does not validate; nothing was written:\n${issues.map((i) => `  ${i.message}`).join('\n')}`);
    }
    await writeFile(join(dir, 'metrics.json'), renderMetrics(metrics));
    lines.push(`  wrote ${join(dir, 'metrics.json')}`);
  } else {
    lines.push('  dry run: nothing was written (use --write)');
  }
  deps.stdout(`${lines.join('\n')}\n`);
  return 0;
}
