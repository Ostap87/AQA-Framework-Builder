import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { validateCatalog } from '@fb/engine';
import { loadCatalogFromDir, loadOptionFiles, loadSchemas } from '../fs-catalog.ts';
import { UsageError } from '../usage-error.ts';
import { applyReport, nextCatalogVersion, plannedEdits, reviewNotes, setCatalogVersion } from './apply.ts';
import { checkFreshness } from './check.ts';
import { generatorPins } from './generator-pins.ts';
import { httpMavenClient } from './maven.ts';
import type { MavenClient } from './maven.ts';
import { renderMarkdown, summaryCounts } from './report.ts';
import type { FullReport } from './report.ts';

export const FRESHNESS_USAGE = `Usage: fb freshness [--apply] [--catalog <dir>] [--today YYYY-MM-DD] [--min-age-days <n>] [--json <file>] [--markdown <file>]

  Checks every catalog version against Maven Central (plan 4, C2) and reports newer releases on the same line.
  --apply         write the bumps into the catalog (option YAML versions, verifiedAt, catalogVersion)
  --catalog       catalog directory (default: catalog/java in the repository)
  --today         the run date (default: today, UTC)
  --min-age-days  hold back releases younger than this many days (default: 3, G11)
  --json          write the JSON report to <file>
  --markdown      write the Markdown report to <file> (default: print it)
`;

export interface FreshnessDeps {
  defaultCatalogDir: string;
  client?: MavenClient;
  /** The clock, read only when `--today` is missing. */
  now?: () => Date;
  stdout: (text: string) => void;
}

export async function freshnessCommand(argv: string[], deps: FreshnessDeps): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        apply: { type: 'boolean', default: false },
        catalog: { type: 'string' },
        today: { type: 'string' },
        'min-age-days': { type: 'string', default: '3' },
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
  const minAgeDays = Number(values['min-age-days']);
  if (!Number.isInteger(minAgeDays) || minAgeDays < 0) throw new UsageError('--min-age-days must be a whole number of days.');

  const dir = values.catalog ?? deps.defaultCatalogDir;
  const files = await loadOptionFiles(dir);
  const catalogJsonPath = join(dir, 'catalog.json');
  const catalogJson = await readFile(catalogJsonPath, 'utf8');
  const catalogVersion = (JSON.parse(catalogJson) as { catalogVersion: string }).catalogVersion;

  const checked = await checkFreshness(files, deps.client ?? httpMavenClient(), { today, minAgeDays, generatorPins: generatorPins() });
  const changedOptions = [...plannedEdits(checked).keys()].sort();
  const report: FullReport = {
    ...checked,
    catalogVersion,
    ...(changedOptions.length === 0 ? {} : { nextCatalogVersion: nextCatalogVersion(catalogVersion) }),
    applied: false,
    changedFiles: changedOptions.length === 0 ? [] : ['catalog.json', ...changedOptions],
    reviewNotes: reviewNotes(files, checked),
  };

  if (values.apply && report.nextCatalogVersion !== undefined) {
    const applied = applyReport(files, checked);
    const catalog = await loadCatalogFromDir(dir);
    const byId = new Map(applied.map((f) => [f.option.id, f.option]));
    const edited = { ...catalog, catalogVersion: report.nextCatalogVersion, options: catalog.options.map((o) => byId.get(o.id) ?? o) };
    const issues = validateCatalog(edited, await loadSchemas(dir));
    if (issues.length > 0) {
      throw new Error(`The bumped catalog does not validate; nothing was written:\n${issues.map((i) => `  ${i.optionId ?? ''}: ${i.message}`).join('\n')}`);
    }
    for (const file of applied) await writeFile(join(dir, ...file.path.split('/')), file.text);
    await writeFile(catalogJsonPath, setCatalogVersion(catalogJson, report.nextCatalogVersion));
    report.applied = true;
  }

  const markdown = renderMarkdown(report);
  if (values.json !== undefined) await writeFile(values.json, `${JSON.stringify(report, null, 2)}\n`);
  if (values.markdown !== undefined) await writeFile(values.markdown, markdown);
  if (values.markdown === undefined) deps.stdout(markdown);
  else {
    const counts = summaryCounts(report);
    deps.stdout(
      `freshness ${today}: ${counts.bump} bump(s)${report.applied ? ' applied' : ''}, ${counts.pin} pin(s), ${counts.held} held, ` +
        `${counts.heldBack} held back, ${counts.error} error(s), ${counts.newLine} new line(s)\n`,
    );
  }
  return 0;
}
