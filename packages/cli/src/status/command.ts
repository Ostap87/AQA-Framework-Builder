import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { loadOptionFiles } from '../fs-catalog.ts';
import { catalogLanguageOf, rejectUnsupportedLanguage } from '../language-support.ts';
import { UsageError } from '../usage-error.ts';
import { httpMavenClient } from '../freshness/maven.ts';
import { httpNpmClient } from '../freshness/npm.ts';
import type { NpmClient, NpmManifestClient } from '../freshness/npm.ts';
import type { MavenClient, PomClient } from '../freshness/maven.ts';
import { httpGithubClient } from '../metrics/github.ts';
import type { GithubClient } from '../metrics/github.ts';
import { checkStatus, DEFAULT_INACTIVE_DAYS } from './check.ts';
import { renderStatusMarkdown, statusSummary } from './report.ts';

export const STATUS_USAGE = `Usage: fb status [--catalog <dir>] [--today YYYY-MM-DD] [--inactive-days <n>] [--json <file>] [--markdown <file>]

  Reports the upstream status of every catalog library (plan 4b): archived, disabled, missing, renamed or inactive
  GitHub repositories (githubRepo) and Maven Central relocations of the catalog versions and of the newest releases.
  npm packages (plan 7i2): deprecated catalog versions or latest releases, missing packages or versions, and the GitHub
  repositories behind them (the npm repository field, the option's sourceUrls).
  Report only: the catalog is never changed and the exit code is 0 whatever is found.
  Set GITHUB_TOKEN or GH_TOKEN to raise the API rate limit (unauthenticated: 60 requests per hour).
  --catalog        catalog directory (default: catalog/java in the repository)
  --today          the check date (default: today, UTC)
  --inactive-days  a repository without a push for at least this many days is reported as inactive (default: ${DEFAULT_INACTIVE_DAYS})
  --json           write the report as JSON
  --markdown       write the report as Markdown (default: print it)
`;

export interface StatusDeps {
  defaultCatalogDir: string;
  github?: GithubClient;
  maven?: MavenClient;
  pom?: PomClient;
  /** The npm registry (plan 7i2); default: registry.npmjs.org. */
  npm?: NpmClient & NpmManifestClient;
  now?: () => Date;
  env?: Record<string, string | undefined>;
  stdout: (text: string) => void;
}

export async function statusCommand(argv: string[], deps: StatusDeps): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        catalog: { type: 'string' },
        today: { type: 'string' },
        'inactive-days': { type: 'string' },
        json: { type: 'string' },
        markdown: { type: 'string' },
      },
      strict: true,
    }));
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
  const today = values.today ?? (deps.now ?? (() => new Date()))().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new UsageError(`--today must be YYYY-MM-DD, got "${today}".`);
  const inactiveText = values['inactive-days'] ?? String(DEFAULT_INACTIVE_DAYS);
  if (!/^\d+$/.test(inactiveText) || Number(inactiveText) < 1) {
    throw new UsageError(`--inactive-days must be a positive whole number, got "${inactiveText}".`);
  }

  const dir = values.catalog ?? deps.defaultCatalogDir;
  rejectUnsupportedLanguage('status', await catalogLanguageOf(dir), 'catalogs', `review the PyPI packages and GitHub repositories of ${dir} by hand.`);
  const files = await loadOptionFiles(dir);
  const env = deps.env ?? process.env;
  const token = env['GITHUB_TOKEN'] || env['GH_TOKEN'] || undefined;
  const http = deps.maven === undefined || deps.pom === undefined ? httpMavenClient() : undefined;
  const report = await checkStatus(
    files,
    {
      github: deps.github ?? httpGithubClient(token === undefined ? {} : { token }),
      maven: deps.maven ?? http!,
      pom: deps.pom ?? http!,
      npm: deps.npm ?? httpNpmClient(),
    },
    { today, inactiveDays: Number(inactiveText) },
  );

  const markdown = renderStatusMarkdown(report);
  if (values.json !== undefined) await writeFile(values.json, `${JSON.stringify(report, null, 2)}\n`);
  if (values.markdown !== undefined) {
    await writeFile(values.markdown, markdown);
    deps.stdout(`${statusSummary(report)}\n`);
  } else {
    deps.stdout(markdown);
  }
  return 0;
}
