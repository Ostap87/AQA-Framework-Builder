import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { stringify } from 'yaml';
import { catalogSnapshot, diffSnapshots, emptySnapshot, pendingChanges, validateCatalog, validateChangelog } from '@fb/engine';
import type { Catalog, I18n } from '@fb/engine';
import { loadCatalogFromDir, loadSchemas } from '../fs-catalog.ts';
import { UsageError } from '../usage-error.ts';
import {
  addEntry,
  CHANGELOG_MD,
  CHANGELOG_YAML,
  renderChangelogMarkdown,
  serializeChangelog,
  writeChangelogFiles,
} from './files.ts';

export const CHANGELOG_USAGE = `Usage: fb changelog <draft|add|render|diff> [options]

  The catalog changelog (plan 5b, C4): catalog/<language>/changelog.yaml (source) and CHANGELOG.md (generated).
  draft   print the changes the catalog has that the changelog does not record yet
  add     record them as the entry of the current catalogVersion (bump it in catalog.json first) and regenerate
          CHANGELOG.md: --source <text> --summary-en <text> --summary-uk <text> [--note-en <text> --note-uk <text>]...
          [--today YYYY-MM-DD] [--output-changed <option id>]...; --amend recomputes the newest entry instead (texts
          kept unless given, earlier --output-changed marks kept); --output-changed records that the release changed
          an option's generated output (templates), which the catalog data cannot show
  render  normalise changelog.yaml and regenerate CHANGELOG.md (npm run catalog:changelog); --check only reports
          whether both are up to date and the changelog matches the catalog (exit 1 if not)
  diff    print the changes between two catalog folders: --from <dir|none> --to <dir>
  --catalog  catalog directory (default: catalog/java in the repository)
`;

export interface ChangelogDeps {
  defaultCatalogDir: string;
  now?: () => Date;
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

async function readOptional(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

/** Problems of the changelog files of `dir`: validation issues and files that are not what `render` writes. */
export async function checkChangelogFiles(dir: string, catalog: Catalog): Promise<string[]> {
  if (catalog.changelog === undefined) return [`${CHANGELOG_YAML} is missing`];
  const problems = validateChangelog(catalog);
  const yaml = await readOptional(join(dir, CHANGELOG_YAML));
  const markdown = await readOptional(join(dir, CHANGELOG_MD));
  const normalise = (s: string | undefined) => s?.replace(/\r\n/g, '\n');
  if (normalise(yaml) !== serializeChangelog(catalog.changelog)) problems.push(`${CHANGELOG_YAML} is not normalised`);
  if (normalise(markdown) !== renderChangelogMarkdown(catalog.changelog, catalog.language, catalog.title?.en)) {
    problems.push(`${CHANGELOG_MD} is out of date`);
  }
  return problems;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function notesFrom(en: string[] | undefined, uk: string[] | undefined): I18n[] | undefined {
  const e = en ?? [];
  const u = uk ?? [];
  if (e.length !== u.length) throw new UsageError('Give as many --note-uk as --note-en.');
  return e.length === 0 ? undefined : e.map((text, i) => ({ en: text, uk: u[i]! }));
}

export async function changelogCommand(argv: string[], deps: ChangelogDeps): Promise<number> {
  let values;
  let positionals;
  try {
    ({ values, positionals } = parseArgs({
      args: argv,
      options: {
        catalog: { type: 'string' },
        source: { type: 'string' },
        'summary-en': { type: 'string' },
        'summary-uk': { type: 'string' },
        'note-en': { type: 'string', multiple: true },
        'note-uk': { type: 'string', multiple: true },
        today: { type: 'string' },
        amend: { type: 'boolean', default: false },
        'output-changed': { type: 'string', multiple: true },
        check: { type: 'boolean', default: false },
        from: { type: 'string' },
        to: { type: 'string' },
      },
      allowPositionals: true,
      strict: true,
    }));
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
  const [sub, ...extra] = positionals;
  if (extra.length > 0) throw new UsageError(`Unexpected argument "${extra[0]}".`);
  const dir = values.catalog ?? deps.defaultCatalogDir;

  if (sub === 'diff') {
    if (values.from === undefined || values.to === undefined) throw new UsageError('fb changelog diff needs --from and --to.');
    const from = values.from === 'none' ? emptySnapshot() : catalogSnapshot(await loadCatalogFromDir(values.from));
    const to = catalogSnapshot(await loadCatalogFromDir(values.to));
    deps.stdout(stringify(diffSnapshots(from, to), { lineWidth: 0 }));
    return 0;
  }

  const catalog = await loadCatalogFromDir(dir);
  if (sub === 'draft') {
    const pending = pendingChanges(catalog);
    const newest = catalog.changelog?.entries[0]?.catalogVersion ?? 'none';
    deps.stdout(`# catalogVersion ${catalog.catalogVersion}, newest changelog entry ${newest}\n`);
    deps.stdout(Object.keys(pending).length === 0 ? '# no unrecorded changes\n' : stringify(pending, { lineWidth: 0 }));
    return 0;
  }
  if (sub === 'render') {
    if (values.check) {
      const problems = await checkChangelogFiles(dir, catalog);
      for (const p of problems) deps.stderr(`${p}\n`);
      if (problems.length === 0) deps.stdout(`${CHANGELOG_YAML} and ${CHANGELOG_MD} are up to date.\n`);
      return problems.length === 0 ? 0 : 1;
    }
    if (catalog.changelog === undefined) throw new Error(`${join(dir, CHANGELOG_YAML)} does not exist.`);
    await writeChangelogFiles(dir, catalog.changelog, catalog.language, catalog.title?.en);
    deps.stdout(`${join(dir, CHANGELOG_MD)}\n`);
    return 0;
  }
  if (sub === 'add') {
    const today = values.today ?? (deps.now ?? (() => new Date()))().toISOString().slice(0, 10);
    if (!DATE.test(today)) throw new UsageError(`--today must be YYYY-MM-DD, got "${today}".`);
    const en = values['summary-en'];
    const uk = values['summary-uk'];
    if ((en === undefined) !== (uk === undefined)) throw new UsageError('Give both --summary-en and --summary-uk.');
    if (!values.amend && (en === undefined || values.source === undefined)) {
      throw new UsageError('fb changelog add needs --source, --summary-en and --summary-uk.');
    }
    const notes = notesFrom(values['note-en'], values['note-uk']);
    const changelog = addEntry(catalog, {
      amend: values.amend,
      ...(values.amend && values.today === undefined ? {} : { date: today }),
      ...(values.source === undefined ? {} : { source: values.source }),
      ...(en === undefined || uk === undefined ? {} : { summary: { en, uk } }),
      ...(notes === undefined ? {} : { notes }),
      ...(values['output-changed'] === undefined ? {} : { outputChanged: values['output-changed'] }),
    });
    const issues = validateCatalog({ ...catalog, changelog }, await loadSchemas(dir));
    if (issues.length > 0) {
      throw new Error(`The catalog does not validate with the new entry; nothing was written:\n${issues.map((i) => `  ${i.message}`).join('\n')}`);
    }
    await writeChangelogFiles(dir, changelog, catalog.language, catalog.title?.en);
    deps.stdout(`${changelog.entries[0]!.catalogVersion}: ${join(dir, CHANGELOG_YAML)}, ${join(dir, CHANGELOG_MD)}\n`);
    return 0;
  }
  throw new UsageError(sub === undefined ? 'Missing fb changelog subcommand.' : `Unknown fb changelog subcommand "${sub}".`);
}
