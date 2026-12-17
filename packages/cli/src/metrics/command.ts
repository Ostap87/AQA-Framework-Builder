import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { staleness, validateCatalog } from '@fb/engine';
import type { Catalog, CatalogMetrics, PackageMetrics, RepoMetrics } from '@fb/engine';
import { httpNpmClient, NPM_DOWNLOADS_API, PACKAGE_MANAGER_PACKAGES } from '../freshness/npm.ts';
import type { NpmDownloadsClient, NpmManifestClient } from '../freshness/npm.ts';
import { compareNpmVersions } from '../freshness/semver.ts';
import { loadCatalogFromDir, loadSchemas } from '../fs-catalog.ts';
import { catalogLanguageOf, rejectUnsupportedLanguage } from '../language-support.ts';
import { UsageError } from '../usage-error.ts';
import { GithubNotFoundError, httpGithubClient } from './github.ts';
import type { GithubClient } from './github.ts';

export const METRICS_USAGE = `Usage: fb metrics [--write] [--older-than-days <n>] [--catalog <dir>] [--today YYYY-MM-DD]

  Collects GitHub metrics (stars, archived, last push, latest release) of every option's githubRepo (plan 3f2, A3 tier 2).
  For a catalog with npm packages (plan 7i2) also the weekly downloads of every package (npm downloads API) and the
  GitHub metrics of the repository each package names.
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

export interface MetricsDeps {
  defaultCatalogDir: string;
  client?: GithubClient;
  /** The npm registry and downloads API (plan 7i2); default: registry.npmjs.org and api.npmjs.org. */
  npm?: NpmManifestClient & NpmDownloadsClient;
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

/** The npm packages of a catalog (plan 7i2) with their highest catalog version: `packages` and `packageManager`. */
export function catalogPackages(catalog: Catalog): Map<string, string> {
  const versions = new Map<string, string>();
  const note = (name: string, version: string): void => {
    const known = versions.get(name);
    if (known === undefined || compareNpmVersions(version, known) > 0) versions.set(name, version);
  };
  for (const option of catalog.options) {
    for (const variant of option.versions ?? []) {
      for (const p of variant.packages ?? []) note(p.name, p.version);
      const manager = variant.packageManager === undefined ? null : /^([a-z]+)@(.+)$/.exec(variant.packageManager);
      const name = manager === null ? undefined : PACKAGE_MANAGER_PACKAGES[manager[1]!];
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
  rejectUnsupportedLanguage('metrics', await catalogLanguageOf(dir), 'catalogs', `the wizard shows no GitHub metrics for ${dir}.`);
  const catalog = await loadCatalogFromDir(dir);
  const optionRepos = [...new Set(catalog.options.flatMap((o) => (o.githubRepo === undefined ? [] : [o.githubRepo])))].sort();
  const packageVersions = catalogPackages(catalog);
  if (olderThan !== undefined && catalog.metrics !== undefined) {
    const current = catalog.metrics;
    const { ageDays } = staleness(current.collectedAt, today);
    if (
      ageDays < Number(olderThan) &&
      optionRepos.every((r) => current.repositories[r] !== undefined) &&
      [...packageVersions.keys()].every((p) => current.packages?.[p] !== undefined)
    ) {
      deps.stdout(`metrics ${today}: kept metrics.json collected ${current.collectedAt} (${ageDays} days old, refreshed from ${olderThan} days)\n`);
      return 0;
    }
  }
  const env = deps.env ?? process.env;
  const token = env['GITHUB_TOKEN'] || env['GH_TOKEN'] || undefined;
  const client = deps.client ?? httpGithubClient(token === undefined ? {} : { token });

  const failures: string[] = [];
  // npm (plan 7i2): weekly downloads and the repository of each package's highest catalog version.
  const npm = packageVersions.size === 0 ? undefined : (deps.npm ?? httpNpmClient());
  let downloadCounts = new Map<string, number>();
  if (npm !== undefined) {
    try {
      downloadCounts = await npm.weeklyDownloads([...packageVersions.keys()]);
    } catch (error) {
      failures.push(`npm downloads: ${(error as Error).message}`);
    }
  }
  const packageEntries = await Promise.all(
    [...packageVersions].map(async ([name, version]): Promise<[string, PackageMetrics] | undefined> => {
      try {
        const weeklyDownloads = downloadCounts.get(name);
        if (weeklyDownloads === undefined) return undefined;
        const manifest = await npm!.manifest(name, version);
        if (manifest === undefined) throw new Error(`${name}@${version} is not on the npm registry`);
        const repo = manifest.githubRepo;
        // GitHub names are case-insensitive: keep the spelling an option's githubRepo already uses.
        const repository = repo === undefined ? null : (optionRepos.find((r) => r.toLowerCase() === repo.toLowerCase()) ?? repo);
        return [name, { weeklyDownloads, repository }];
      } catch (error) {
        failures.push(`${name}: ${(error as Error).message}`);
        return undefined;
      }
    }),
  );
  if (failures.length > 0) {
    throw new Error(`npm metrics failed; nothing was written:\n${failures.sort().map((f) => `  ${f}`).join('\n')}`);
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

  const metrics: CatalogMetrics = {
    collectedAt: today,
    source: METRICS_SOURCE,
    repositories: Object.fromEntries(entries.filter((e) => e !== undefined)),
    ...(packageVersions.size === 0
      ? {}
      : { downloadsSource: DOWNLOADS_SOURCE, packages: Object.fromEntries(packageEntries.filter((e) => e !== undefined)) }),
  };
  const archived = repos.filter((name) => metrics.repositories[name]?.archived === true);
  const lines = [`metrics ${today}: ${repos.length - missing.length} repositories${packageVersions.size === 0 ? '' : `, ${packageVersions.size} npm packages`}`];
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
