import { appendFile, readdir, readFile, stat } from 'node:fs/promises';
import { basename, join, relative, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { applyRequiredDefaults, findStalePhrases, resolve, selectionLanguage, validateCatalog, validateChangelog, validateSelection } from '@fb/engine';
import type { Catalog, CatalogEntity, CatalogIssue, Selection } from '@fb/engine';
import { checkChangelogFiles } from '../changelog/command.ts';
import { formatIssue } from '../format-issue.ts';
import { loadCatalogFromDir, loadSchemas } from '../fs-catalog.ts';
import { UsageError } from '../usage-error.ts';
import { locate, parseFile } from './locate.ts';
import type { ParsedFile } from './locate.ts';
import { githubAnnotation, summaryMarkdown, textLine, verdict } from './report.ts';
import type { EntityDiff, Problem, ValidateResult } from './report.ts';

export const VALIDATE_USAGE = `Usage: fb validate [options]

  Checks the catalog as the pull-request workflow does (plan 5c, C3; npm run catalog:validate): YAML/JSON syntax, the
  file layout, the JSON Schemas and cross-references, template folders, the changelog files, the harness combos of the
  catalog's language and that every selectable option is in one of them. Exit 0 when there is no problem, 1 otherwise.
  Without --catalog every language catalog is checked (each catalog/<language> folder with a catalog.json).
  --catalog       one catalog directory (default: every catalog/<language> in the repository)
  --templates     template directory (default: templates/<language> in the repository)
  --combos        harness combo directory (default: harness/combos in the repository)
  --base          the target branch's catalog directory: an added option, or one whose versions changed, needs a
                  verifiedAt at most --max-age-days (default 30) days old; the summary lists the changes. Without
                  --catalog it applies to the catalog folder of the same name (e.g. .../catalog/java)
  --today         YYYY-MM-DD (default: today, UTC)
  --format        text (default) or github (workflow-command annotations on the files and lines)
  --summary       append a Markdown summary to this file (e.g. "$GITHUB_STEP_SUMMARY")
`;

export interface ValidateDeps {
  /** The folder of the language catalogs (`catalog/`); each subfolder with a `catalog.json` is one catalog (plan 7a). */
  catalogsRoot: string;
  /** The folder of the language template trees (`templates/`): `templates/<language>` belongs to `catalog/<language>`. */
  templatesRoot: string;
  defaultCombosDir: string;
  cwd?: string;
  now?: () => Date;
  stdout: (text: string) => void;
}

type Kind = 'catalog' | 'changelog' | 'changelog-md' | 'metrics' | 'build-time' | 'schema' | 'step' | 'option' | 'starter' | 'preset';

interface CatalogFile {
  path: string;
  kind: Kind;
  /** The id the file name gives (steps, options, starters, presets) and, for options, the step its folder gives. */
  id?: string;
  step?: string;
  parsed?: ParsedFile;
}

const LAYOUT: [RegExp, Kind][] = [
  [/^catalog\.json$/, 'catalog'],
  [/^changelog\.yaml$/, 'changelog'],
  [/^CHANGELOG\.md$/, 'changelog-md'],
  [/^metrics\.json$/, 'metrics'],
  [/^build-time\.json$/, 'build-time'],
  [/^schema\/[^/]+\.schema\.json$/, 'schema'],
  [/^steps\/(?<id>[^/]+)\.yaml$/, 'step'],
  [/^options\/(?<step>[^/]+)\/(?<id>[^/]+)\.yaml$/, 'option'],
  [/^starters\/(?<id>[^/]+)\.json$/, 'starter'],
  [/^presets\/(?<id>[^/]+)\.yaml$/, 'preset'],
];

const EXPECTED_LAYOUT =
  'catalog.json, changelog.yaml, CHANGELOG.md, metrics.json, build-time.json, schema/<name>.schema.json, ' +
  'steps/<id>.yaml, options/<step>/<id>.yaml, starters/<id>.json, presets/<id>.yaml';

const SINGLE_FILE: Partial<Record<CatalogEntity, Kind>> = {
  catalog: 'catalog',
  changelog: 'changelog',
  metrics: 'metrics',
  'build-time': 'build-time',
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

async function listFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((e) => e.isFile())
    .map((e) => relative(dir, join(e.parentPath, e.name)).split(sep).join('/'))
    .sort();
}

async function isDir(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

function at(file: CatalogFile | undefined, abs: string | undefined, pointer: string, message: string): Problem {
  if (file?.parsed === undefined || abs === undefined) return abs === undefined ? { message } : { file: abs, message };
  return { file: abs, ...locate(file.parsed, pointer), message };
}

function diffById<T extends { id: string }>(base: T[], head: T[]): EntityDiff {
  const before = new Map(base.map((x) => [x.id, JSON.stringify(x)]));
  const after = new Map(head.map((x) => [x.id, JSON.stringify(x)]));
  return {
    added: [...after.keys()].filter((id) => !before.has(id)).sort(),
    changed: [...after.keys()].filter((id) => before.has(id) && before.get(id) !== after.get(id)).sort(),
    removed: [...before.keys()].filter((id) => !after.has(id)).sort(),
  };
}

interface ValidateOptions {
  dir: string;
  templatesDir: string;
  combosDir: string;
  baseDir: string | undefined;
  maxAgeDays: number;
  today: string;
}

/** Runs every check of `fb validate` on the catalog in `dir`. */
export async function validateCatalogDir(o: ValidateOptions): Promise<ValidateResult> {
  const problems: Problem[] = [];
  const result: ValidateResult = { problems, counts: undefined, diff: undefined, skipped: undefined };
  const abs = (path: string) => join(o.dir, ...path.split('/'));

  // Syntax and layout: the loaders silently skip files they do not expect, so a misplaced file would vanish.
  const files: CatalogFile[] = [];
  let blocking = false;
  for (const path of await listFiles(o.dir)) {
    const match = LAYOUT.find(([re]) => re.test(path));
    // The option loader reads options/ recursively, so a nested option file is loaded but in the wrong folder.
    const nestedOption = match === undefined && /^options\/.+\.yaml$/.test(path);
    if (match === undefined) {
      problems.push({
        file: abs(path),
        message: nestedOption
          ? 'Misplaced option file: options are options/<step>/<id>.yaml.'
          : `Unexpected file: the catalog loaders ignore it. Expected: ${EXPECTED_LAYOUT}.`,
      });
      if (!nestedOption) continue;
    }
    const groups = match?.[0].exec(path)!.groups ?? {};
    const file: CatalogFile = { path, kind: match?.[1] ?? 'option' };
    if (groups['id'] !== undefined) file.id = groups['id'];
    if (groups['step'] !== undefined) file.step = groups['step'];
    if (file.kind !== 'changelog-md') {
      file.parsed = parseFile(await readFile(abs(path), 'utf8'), path.endsWith('.json'));
      const error = file.parsed.error;
      if (error) {
        problems.push({ file: abs(path), line: error.line, col: error.col, message: `Syntax error: ${error.message}` });
        blocking = true;
      }
    }
    files.push(file);
  }
  if (!files.some((f) => f.kind === 'catalog')) {
    problems.push({ file: abs('catalog.json'), message: 'catalog.json is missing.' });
    blocking = true;
  }
  if (blocking) {
    result.skipped = 'fix these first; the remaining checks were skipped';
    return result;
  }

  for (const file of files) {
    const data = file.parsed?.data as { id?: unknown; step?: unknown } | undefined;
    if (file.id !== undefined && data?.id !== file.id) {
      problems.push(at(file, abs(file.path), '/id', `id must equal the file name '${file.id}' (got ${JSON.stringify(data?.id)}).`));
    }
    if (file.step !== undefined && data?.step !== file.step) {
      problems.push(at(file, abs(file.path), '/step', `step must equal the folder name '${file.step}' (got ${JSON.stringify(data?.step)}).`));
    }
  }

  const catalog = await loadCatalogFromDir(o.dir);
  const fileOf = (entity: CatalogEntity | undefined, id: string | undefined): CatalogFile | undefined => {
    if (entity === undefined) return undefined;
    const single = SINGLE_FILE[entity];
    if (single !== undefined) return files.find((f) => f.kind === single);
    // A duplicate id is reported on its later occurrence, so the last file with the id is the better guess.
    return files.filter((f) => f.kind === entity && (f.parsed?.data as { id?: unknown } | undefined)?.id === id).at(-1);
  };
  const issueProblem = (issue: CatalogIssue): Problem => {
    const file = fileOf(issue.entity, issue.entityId);
    return at(file, file && abs(file.path), issue.pointer ?? '', issue.message);
  };
  for (const issue of validateCatalog(catalog, await loadSchemas(o.dir))) problems.push(issueProblem(issue));

  for (const option of catalog.options) {
    for (const [k, name] of (option.templates ?? []).entries()) {
      if (!(await isDir(join(o.templatesDir, name)))) {
        const file = fileOf('option', option.id);
        problems.push(at(file, file && abs(file.path), `/templates/${k}`, `template folder '${name}' does not exist in the templates directory.`));
      }
    }
  }

  // Audit P1-6: the generated files describe the project as it is, like the catalog texts. Third-party files are
  // copied verbatim and keep their own wording.
  if (await isDir(o.templatesDir)) {
    for (const path of await listFiles(o.templatesDir)) {
      if (/(?:^|\/)vendor\//.test(path) || /(?:^|\/)LICEN[CS]E[^/]*$/i.test(path)) continue;
      const bytes = await readFile(join(o.templatesDir, ...path.split('/')));
      if (bytes.includes(0)) continue; // binary
      // The whole file at once, so a promise wrapped across lines is found; the line and column come from the offset.
      const text = bytes.toString('utf8');
      for (const { phrase, index } of findStalePhrases(text)) {
        const lineStart = text.lastIndexOf('\n', index - 1) + 1;
        const line = text.slice(0, index).split('\n').length;
        problems.push({ file: join(o.templatesDir, ...path.split('/')), line, col: index - lineStart + 1, message: `roadmap promise in a template ("${phrase}"): describe what exists today.` });
      }
    }
  }

  // validateCatalog already reports the changelog's own issues; these are the generated-file checks.
  const known = new Set(validateChangelog(catalog));
  for (const problem of await checkChangelogFiles(o.dir, catalog)) {
    if (known.has(problem)) continue;
    const target = problem.startsWith('CHANGELOG.md') ? 'CHANGELOG.md' : 'changelog.yaml';
    problems.push({ file: abs(target), line: 1, col: 1, message: `${problem} (run npm run catalog:changelog).` });
  }

  const combos = await checkCombos(catalog, o.combosDir, problems, (id) => {
    const file = fileOf('option', id);
    return file && { file: abs(file.path), line: 1, col: 1 };
  });

  if (o.baseDir !== undefined) {
    const base = await loadCatalogFromDir(o.baseDir);
    result.diff = {
      options: diffById(base.options, catalog.options),
      steps: diffById(base.steps, catalog.steps),
      starters: diffById(base.starters ?? [], catalog.starters ?? []),
      presets: diffById(base.presets ?? [], catalog.presets ?? []),
    };
    const baseVersions = new Map(base.options.map((x) => [x.id, JSON.stringify(x.versions)]));
    const today = Date.parse(`${o.today}T00:00:00Z`);
    for (const option of catalog.options) {
      const before = baseVersions.get(option.id);
      if (before === JSON.stringify(option.versions)) continue;
      const verified = DATE.test(option.verifiedAt) ? Date.parse(`${option.verifiedAt}T00:00:00Z`) : Number.NaN;
      if (Number.isNaN(verified)) continue; // validateCatalog reports the format
      const age = Math.round((today - verified) / DAY_MS);
      const what = before === undefined ? 'a new option' : 'its versions changed';
      const file = fileOf('option', option.id);
      if (age < 0) {
        problems.push(at(file, file && abs(file.path), '/verifiedAt', `verifiedAt ${option.verifiedAt} is in the future (today is ${o.today}).`));
      } else if (age > o.maxAgeDays) {
        problems.push(
          at(file, file && abs(file.path), '/verifiedAt',
            `${what}, but verifiedAt ${option.verifiedAt} is ${age} days old: check the versions, licence and pricing against the sourceUrls and set verifiedAt to that date (at most ${o.maxAgeDays} days ago).`),
        );
      }
    }
  }

  result.counts = {
    options: catalog.options.length,
    steps: catalog.steps.length,
    starters: (catalog.starters ?? []).length,
    presets: (catalog.presets ?? []).length,
    combos,
  };
  return result;
}

/**
 * Every harness combo resolves as `fb generate` resolves it, and every selectable option is in the project of one
 * (chosen or auto-included); returns the number of combos.
 */
async function checkCombos(
  catalog: Catalog,
  dir: string,
  problems: Problem[],
  optionFile: (id: string) => Omit<Problem, 'message'> | undefined,
): Promise<number> {
  const names = (await readdir(dir)).filter((n) => n.endsWith('.json')).sort();
  const covered = new Set<string>();
  let count = 0;
  for (const name of names) {
    const path = join(dir, name);
    const parsed = parseFile(await readFile(path, 'utf8'), true);
    if (parsed.error) {
      problems.push({ file: path, line: parsed.error.line, col: parsed.error.col, message: `Syntax error: ${parsed.error.message}` });
      continue;
    }
    const { expect: _expect, ...selection } = parsed.data as Selection & { expect?: unknown };
    // Plan 7a: a combo belongs to the catalog of its language (absent = java); the other catalogs skip it.
    if (selectionLanguage(selection) !== catalog.language) continue;
    count += 1;
    const effective = applyRequiredDefaults(catalog, selection);
    const issues = validateSelection(catalog, effective);
    // The options the project gets, auto-included ones too (e.g. a JSON library an API client brings).
    if (issues.length === 0) for (const r of resolve(catalog, effective).options) covered.add(r.option.id);
    for (const issue of issues) {
      const chosen = issue.stepId === undefined ? undefined : selection.choices?.[issue.stepId];
      const k = issue.optionId === undefined ? -1 : (chosen?.indexOf(issue.optionId) ?? -1);
      const pointer = chosen === undefined ? '' : k < 0 ? `/choices/${issue.stepId}` : `/choices/${issue.stepId}/${k}`;
      problems.push({ file: path, ...locate(parsed, pointer), message: `combo ${name}: ${formatIssue(issue)}` });
    }
  }
  for (const option of catalog.options) {
    if (option.status === 'hidden' || covered.has(option.id)) continue;
    problems.push({
      ...optionFile(option.id),
      message: `option '${option.id}' is in no harness combo: add it to one in harness/combos (or add a combo) so the harness builds it.`,
    });
  }
  return count;
}

export async function validateCommand(argv: string[], deps: ValidateDeps): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        catalog: { type: 'string' },
        templates: { type: 'string' },
        combos: { type: 'string' },
        base: { type: 'string' },
        'max-age-days': { type: 'string' },
        today: { type: 'string' },
        format: { type: 'string', default: 'text' },
        summary: { type: 'string' },
      },
      strict: true,
    }));
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
  if (values.format !== 'text' && values.format !== 'github') throw new UsageError(`--format must be text or github, got "${values.format}".`);
  const maxAge = values['max-age-days'] === undefined ? 30 : Number(values['max-age-days']);
  if (!Number.isInteger(maxAge) || maxAge < 0) throw new UsageError(`--max-age-days must be a whole number, got "${values['max-age-days']}".`);
  const today = values.today ?? (deps.now ?? (() => new Date()))().toISOString().slice(0, 10);
  if (!DATE.test(today)) throw new UsageError(`--today must be YYYY-MM-DD, got "${today}".`);

  // Plan 7a: one catalog with --catalog, else every language catalog of the repository.
  const dirs = values.catalog !== undefined ? [values.catalog] : await catalogDirs(deps.catalogsRoot);
  if (dirs.length === 0) throw new Error(`No catalog found: no ${join(deps.catalogsRoot, '<language>', 'catalog.json')}.`);
  if (dirs.length > 1 && values.templates !== undefined) throw new UsageError('--templates needs --catalog when the repository has several catalogs.');
  const cwd = deps.cwd ?? process.cwd();
  let failed = false;
  for (const dir of dirs) {
    const language = await catalogLanguage(dir);
    const baseDir = values.base === undefined || dirs.length === 1 || basename(values.base) === basename(dir) ? values.base : undefined;
    const result = await validateCatalogDir({
      dir,
      templatesDir: values.templates ?? join(deps.templatesRoot, language),
      combosDir: values.combos ?? deps.defaultCombosDir,
      baseDir,
      maxAgeDays: maxAge,
      today,
    });
    for (const problem of result.problems) {
      deps.stdout(`${values.format === 'github' ? githubAnnotation(problem, cwd) : textLine(problem, cwd)}\n`);
    }
    // With several catalogs each verdict names its language; a single catalog prints as before plan 7a.
    const label = dirs.length > 1 ? `${language}: ` : '';
    deps.stdout(`${label}${verdict(result)}\n`);
    if (values.summary !== undefined) await appendFile(values.summary, summaryMarkdown(result, cwd, dirs.length > 1 ? language : undefined));
    if (result.problems.length > 0) failed = true;
  }
  return failed ? 1 : 0;
}

/** The language catalogs under `root`: every subfolder with a `catalog.json`, sorted by name. */
async function catalogDirs(root: string): Promise<string[]> {
  const entries = await readdir(root, { withFileTypes: true });
  const dirs: string[] = [];
  for (const e of entries.filter((x) => x.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    try {
      if ((await stat(join(root, e.name, 'catalog.json'))).isFile()) dirs.push(join(root, e.name));
    } catch {
      // Not a catalog.
    }
  }
  return dirs;
}

/** The `language` of `<dir>/catalog.json`, or the folder name when it cannot be read (validation reports why). */
async function catalogLanguage(dir: string): Promise<string> {
  try {
    const { language } = JSON.parse(await readFile(join(dir, 'catalog.json'), 'utf8')) as { language?: unknown };
    if (typeof language === 'string' && /^[a-z]+$/.test(language)) return language;
  } catch {
    // Reported by validateCatalogDir.
  }
  return basename(dir);
}
