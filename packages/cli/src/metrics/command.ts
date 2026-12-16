import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { staleness, validateCatalog } from '@fb/engine';
import type { CatalogMetrics, RepoMetrics } from '@fb/engine';
import { loadCatalogFromDir, loadSchemas } from '../fs-catalog.ts';
import { catalogLanguageOf, rejectUnsupportedLanguage } from '../language-support.ts';
import { UsageError } from '../usage-error.ts';
import { httpGithubClient } from './github.ts';
import type { GithubClient } from './github.ts';

export const METRICS_USAGE = `Usage: fb metrics [--write] [--older-than-days <n>] [--catalog <dir>] [--today YYYY-MM-DD]

  Collects GitHub metrics (stars, archived, last push, latest release) of every option's githubRepo (plan 3f2, A3 tier 2).
  Set GITHUB_TOKEN or GH_TOKEN to raise the API rate limit (unauthenticated: 60 requests per hour).
  --write            write <catalog>/metrics.json (default: print a summary only)
  --older-than-days  with --write: keep metrics.json without any request while it is younger than <n> days
                     and has an entry for every githubRepo (the weekly bot's schedule, plan 4b)
  --catalog          catalog directory (default: catalog/java in the repository)
  --today            the collection date (default: today, UTC)
`;

export const METRICS_SOURCE = 'https://docs.github.com/en/rest/repos/repos#get-a-repository';

export interface MetricsDeps {
  defaultCatalogDir: string;
  client?: GithubClient;
  /** The clock, read only when `--today` is missing. */
  now?: () => Date;
  /** The environment the token is read from (default: `process.env`). */
  env?: Record<string, string | undefined>;
  stdout: (text: string) => void;
}

/** `metrics.json` text: repositories sorted by name, two-space indent, final newline (stable diffs for the bot, plan 4b). */
export function renderMetrics(metrics: CatalogMetrics): string {
  const repositories = Object.fromEntries(Object.keys(metrics.repositories).sort().map((k) => [k, metrics.repositories[k]]));
  return `${JSON.stringify({ collectedAt: metrics.collectedAt, source: metrics.source, repositories }, null, 2)}\n`;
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
  const repos = [...new Set(catalog.options.flatMap((o) => (o.githubRepo === undefined ? [] : [o.githubRepo])))].sort();
  if (olderThan !== undefined && catalog.metrics !== undefined) {
    const current = catalog.metrics;
    const { ageDays } = staleness(current.collectedAt, today);
    if (ageDays < Number(olderThan) && repos.every((r) => current.repositories[r] !== undefined)) {
      deps.stdout(`metrics ${today}: kept metrics.json collected ${current.collectedAt} (${ageDays} days old, refreshed from ${olderThan} days)\n`);
      return 0;
    }
  }
  const env = deps.env ?? process.env;
  const token = env['GITHUB_TOKEN'] || env['GH_TOKEN'] || undefined;
  const client = deps.client ?? httpGithubClient(token === undefined ? {} : { token });

  const failures: string[] = [];
  const renamed: string[] = [];
  const entries = await Promise.all(
    repos.map(async (name): Promise<[string, RepoMetrics] | undefined> => {
      try {
        const [repo, latestRelease] = await Promise.all([client.repository(name), client.latestRelease(name)]);
        if (repo.fullName !== name) renamed.push(`${name} -> ${repo.fullName}`);
        return [name, { url: repo.url, stars: repo.stars, archived: repo.archived, pushedAt: repo.pushedAt, latestRelease }];
      } catch (error) {
        failures.push(`${name}: ${(error as Error).message}`);
        return undefined;
      }
    }),
  );
  if (failures.length > 0) {
    throw new Error(`GitHub metrics failed; nothing was written:\n${failures.sort().map((f) => `  ${f}`).join('\n')}`);
  }

  const metrics: CatalogMetrics = {
    collectedAt: today,
    source: METRICS_SOURCE,
    repositories: Object.fromEntries(entries.filter((e) => e !== undefined)),
  };
  const archived = repos.filter((name) => metrics.repositories[name]?.archived === true);
  const lines = [`metrics ${today}: ${repos.length} repositories`];
  for (const r of renamed.sort()) lines.push(`  renamed (update githubRepo): ${r}`);
  for (const a of archived) lines.push(`  archived: ${a}`);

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
