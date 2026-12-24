import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, resolve as resolvePath } from 'node:path';
import { parseArgs } from 'node:util';
import {
  applyPreset,
  applyRequiredDefaults,
  changelogSince,
  compareCatalogVersions,
  optionsChangedSince,
  parseSelectionDocument,
  parseSelectionValue,
  resolve,
  ResolveError,
} from '@fb/engine';
import type { Catalog, ResolvedProject, Selection } from '@fb/engine';
import {
  generate,
  GENERATOR_VERSION,
  needsAttention,
  planUpgrade,
  renderUpgradeReport,
  REPORT_MARKER,
  REPORT_PATHS,
  SIDE_FILE_SUFFIX,
  STAMP_PATH,
  summarizeUpgrade,
  decodeText,
  upgradeLockfileNotes,
} from '@fb/generator';
import type { FileContent, FileTree } from '@fb/generator';
import { formatIssue } from '../format-issue.ts';
import { loadCatalogFromDir } from '../fs-catalog.ts';
import { fsTemplateSource } from '../fs-templates.ts';
import { rejectUnsupportedLanguage } from '../language-support.ts';
import { UsageError } from '../usage-error.ts';
import { chooseBase, commitsWithCatalogVersion, describeCommit, gitCandidate, isGitRoot, MAX_GIT_CANDIDATES, workingTreeGenerationKey } from './base.ts';
import type { BaseCandidate, BaseResult } from './base.ts';
import { applyActions, ApplyError, gitState, readProjectFile } from './disk.ts';
import { git } from './git-source.ts';

export const UPGRADE_USAGE = `Usage: fb upgrade <dir> [--add <optionId>]... [--remove <optionId>]... [--preset <id>] [--selection <file>]
                  [--dry-run] [--force] [--base-ref <git-ref>] [--catalog <dir>] [--templates <dir>]

  Upgrades a generated project (a folder with framework-builder.json) to the current catalog and templates, and/or to
  a changed selection, keeping your edits: unchanged files are updated, edited files are merged (3-way), conflicts get
  <<<<<<< yours / ======= / >>>>>>> generated markers or a .fb-new file; UPGRADE.md lists every file.
  --add, --remove  options to add or remove (repeatable; on a single-choice step --add replaces the choice)
  --preset         domain preset whose recommended options to add
  --selection      start from this selection file instead of the project's own selection
  --dry-run        print the report, write nothing
  --force          upgrade even though the project's git work tree has uncommitted changes
  --base-ref       git commit of this repository that generated the project (default: found from its catalogVersion)
  Exit codes: 0 done, 3 done but conflicts or .fb-new files need your attention, 1 error, 2 invalid selection.
`;

const EXIT_OK = 0;
const EXIT_ERROR = 1;
const EXIT_INVALID_SELECTION = 2;
const EXIT_ATTENTION = 3;

export interface UpgradeDeps {
  /** Root of this repository: default catalog/templates and the git history the original generation is taken from. */
  repoRoot: string;
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  /** How many old commits may be rebuilt as BASE candidates; MAX_GIT_CANDIDATES by default (tests pass 0). */
  maxGitCandidates?: number;
}

/** The selection keys a generated project records (as `fb generate` keeps), plus `language` when present. */
function knownKeys(selection: Selection): Selection {
  const { project, structure, choices, moduleRenames, preset } = selection;
  const language = (selection as { language?: unknown }).language;
  return {
    project,
    structure,
    choices: Object.fromEntries(Object.entries(choices).map(([step, ids]) => [step, [...ids]])),
    ...(moduleRenames === undefined ? {} : { moduleRenames }),
    ...(preset === undefined ? {} : { preset }),
    ...(language === undefined ? {} : { language }),
  } as Selection;
}

const chosenIds = (selection: Selection) => new Set(Object.values(selection.choices).flat());

interface Edits {
  add: string[];
  remove: string[];
  preset?: string;
}

/** Applies --remove, --add and --preset; returns the messages, or an error message for an unknown id. */
function editSelection(catalog: Catalog, start: Selection, edits: Edits): { selection: Selection; messages: string[] } | { error: string } {
  const selection = knownKeys(start);
  const messages: string[] = [];
  const byId = new Map(catalog.options.map((o) => [o.id, o]));
  for (const id of [...edits.remove, ...edits.add]) {
    if (!byId.has(id)) return { error: `Unknown option "${id}".` };
  }
  for (const id of edits.remove) {
    const step = byId.get(id)!.step;
    const ids = selection.choices[step] ?? [];
    if (!ids.includes(id)) messages.push(`--remove ${id}: not chosen, nothing to remove.`);
    else selection.choices[step] = ids.filter((x) => x !== id);
  }
  for (const id of edits.add) {
    const option = byId.get(id)!;
    const ids = selection.choices[option.step] ?? [];
    if (ids.includes(id)) {
      messages.push(`--add ${id}: already chosen.`);
      continue;
    }
    const single = catalog.steps.find((s) => s.id === option.step)?.select === 'single';
    if (single && ids.length) messages.push(`--add ${id}: replaces ${ids.join(', ')} (step "${option.step}" takes one option).`);
    selection.choices[option.step] = single ? [id] : [...ids, id];
  }
  if (edits.preset !== undefined) {
    if (!catalog.presets?.some((p) => p.id === edits.preset)) {
      return { error: `Unknown domain preset "${edits.preset}". Known: ${(catalog.presets ?? []).map((p) => p.id).join(', ')}.` };
    }
    return { selection: knownKeys(applyPreset(catalog, applyRequiredDefaults(catalog, selection), edits.preset).selection), messages };
  }
  return { selection, messages };
}

export async function upgradeCommand(argv: string[], deps: UpgradeDeps): Promise<number> {
  let values;
  let positionals: string[];
  try {
    ({ values, positionals } = parseArgs({
      args: argv,
      options: {
        selection: { type: 'string' },
        add: { type: 'string', multiple: true, default: [] },
        remove: { type: 'string', multiple: true, default: [] },
        preset: { type: 'string' },
        'dry-run': { type: 'boolean', default: false },
        force: { type: 'boolean', default: false },
        'base-ref': { type: 'string' },
        catalog: { type: 'string' },
        templates: { type: 'string' },
      },
      allowPositionals: true,
      strict: true,
    }));
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
  if (positionals.length !== 1) throw new UsageError('fb upgrade takes exactly one project directory.');
  const dir = resolvePath(positionals[0]!);
  const dryRun = values['dry-run'];

  const stampBytes = await readProjectFile(dir, STAMP_PATH);
  if (stampBytes === undefined) throw new Error(`"${dir}" has no ${STAMP_PATH}: not a project generated by AQA Framework Builder.`);
  let raw: unknown;
  try {
    raw = JSON.parse((decodeText(stampBytes) ?? '').replace(/^\uFEFF/, ''));
  } catch {
    throw new Error(`${STAMP_PATH} of "${dir}" is not valid JSON.`);
  }
  const stamp = parseSelectionValue(raw);
  if (!stamp.ok || stamp.kind !== 'stamp') throw new Error(`${STAMP_PATH} of "${dir}" is not a generator stamp.`);
  const stampSelection = (raw as { selection: Record<string, unknown> }).selection;
  const language = typeof stampSelection.language === 'string' ? stampSelection.language : 'java';
  rejectUnsupportedLanguage(
    'upgrade',
    language,
    'projects',
    `generate the project again (fb generate --selection ${join(dir, STAMP_PATH)}) and carry your changes over by hand.`,
  );
  const fromVersion = stamp.catalogVersion;

  const catalogDir = values.catalog ?? join(deps.repoRoot, 'catalog', language);
  const templatesDir = values.templates ?? join(deps.repoRoot, 'templates', language);
  const catalog = await loadCatalogFromDir(catalogDir);
  const templates = fsTemplateSource(templatesDir);

  let start: Selection = stamp.selection;
  if (values.selection !== undefined) {
    const parsed = parseSelectionDocument(await readFile(values.selection, 'utf8'));
    if (!parsed.ok) throw new Error(`${values.selection}: ${parsed.error.en}`);
    start = parsed.selection;
  }
  const edited = editSelection(catalog, start, {
    add: values.add,
    remove: values.remove,
    ...(values.preset === undefined ? {} : { preset: values.preset }),
  });
  if ('error' in edited) {
    deps.stderr(`${edited.error}\n`);
    return EXIT_INVALID_SELECTION;
  }
  for (const message of edited.messages) deps.stdout(`${message}\n`);

  let resolved: ResolvedProject;
  let theirs: FileTree;
  try {
    resolved = resolve(catalog, applyRequiredDefaults(catalog, edited.selection));
    theirs = generate(resolved, templates, { generatorVersion: GENERATOR_VERSION });
  } catch (error) {
    if (error instanceof ResolveError) {
      for (const issue of error.issues) deps.stderr(`${formatIssue(issue)}\n`);
      return EXIT_INVALID_SELECTION;
    }
    throw error;
  }

  const notes: string[] = [];
  const state = await gitState(dir);
  if (state.kind === 'dirty' && !values.force && !dryRun) {
    deps.stderr(
      `"${dir}" has uncommitted changes (${state.files.length} file(s)). Commit or stash them first, so the upgrade ` +
        'can be reviewed and undone with git, or pass --force.\n',
    );
    return EXIT_ERROR;
  }
  if (state.kind === 'none') notes.push('The project is not in a git repository: keep a copy to compare with or undo the upgrade.');
  if (state.kind === 'dirty') notes.push('The project had uncommitted changes (--force).');

  const cache = new Map<string, Promise<FileContent | undefined>>();
  const ours = (path: string) => {
    let hit = cache.get(path);
    if (hit === undefined) {
      hit = readProjectFile(dir, path);
      cache.set(path, hit);
    }
    return hit;
  };

  const base = await findBase({
    repoRoot: deps.repoRoot,
    language,
    stampSelection,
    fromVersion,
    currentVersion: catalog.catalogVersion,
    baseRef: values['base-ref'],
    maxGitCandidates: deps.maxGitCandidates ?? MAX_GIT_CANDIDATES,
    inProcessIsRepo: values.catalog === undefined && values.templates === undefined,
    inProcess: () => generate(resolve(catalog, applyRequiredDefaults(catalog, stamp.selection)), templates, { generatorVersion: GENERATOR_VERSION }),
    ours,
    theirs,
  });
  notes.push(...base.notes);

  const oursMap = new Map<string, FileContent>();
  const sideFiles = new Set<string>();
  for (const path of new Set([...theirs.keys(), ...(base.tree?.keys() ?? [])])) {
    const content = await ours(path);
    if (content !== undefined) oursMap.set(path, content);
    if ((await readProjectFile(dir, `${path}${SIDE_FILE_SUFFIX}`)) !== undefined) sideFiles.add(path);
  }
  const plan = planUpgrade({ base: base.tree, theirs, ours: oursMap, sideFiles });
  // Python: the lockfile is not generated, so the upgrade leaves it alone and says how to refresh it.
  const previous = resolvedOrUndefined(catalog, stamp.selection);
  const lockfileNotes = upgradeLockfileNotes(resolved, plan, {
    ...(previous === undefined ? {} : { before: previous }),
    hasFile: (path) => existsSync(join(dir, path)),
  });
  notes.push(...lockfileNotes);

  const before = chosenIds(stamp.selection);
  const after = chosenIds(edited.selection);
  const name = (id: string) => {
    const option = catalog.options.find((o) => o.id === id);
    return option ? `${option.name} (${id})` : id;
  };
  const changelog: string[] = [];
  if (fromVersion !== undefined && compareCatalogVersions(catalog.catalogVersion, fromVersion) > 0) {
    for (const entry of changelogSince(catalog.changelog, fromVersion)) {
      changelog.push(`- ${entry.catalogVersion} (${entry.date}, ${entry.source}): ${entry.summary.en}`);
    }
    const touched = optionsChangedSince(catalog.changelog, fromVersion, after);
    if (touched.length) {
      changelog.push('', 'Your options changed in these releases:', '');
      for (const t of touched) changelog.push(`- ${t.name} (${t.id})${t.removed ? ': removed from the catalog' : ''}`);
    }
  }
  const report = renderUpgradeReport(plan, {
    ...(fromVersion === undefined ? {} : { fromCatalogVersion: fromVersion }),
    toCatalogVersion: catalog.catalogVersion,
    baseSource: base.source,
    ...(base.reason === undefined ? {} : { noBaseReason: base.reason }),
    addedOptions: [...after].filter((id) => !before.has(id)).map(name),
    removedOptions: [...before].filter((id) => !after.has(id)).map(name),
    changelog,
    notes,
    dryRun,
  });

  const attention = needsAttention(plan);
  if (dryRun) {
    deps.stdout(report);
    return attention ? EXIT_ATTENTION : EXIT_OK;
  }
  const reportPath = await chooseReportPath(theirs, ours);
  try {
    await applyActions(
      dir,
      [...plan.actions, ...(reportPath === undefined ? [] : [{ kind: 'write' as const, path: reportPath, content: report }])],
      plan.stamp,
    );
  } catch (error) {
    if (!(error instanceof ApplyError)) throw error;
    const force = state.kind === 'none' || values.force ? '' : ' with --force (the git work tree now has uncommitted changes)';
    throw new Error(
      `${error.message}\nThe upgrade stopped half-way: other files may already be changed, but ${STAMP_PATH} was not updated. ` +
        `Fix the cause, check that "${error.path}" was not cut short, and run the same command again${force}.`,
      { cause: error },
    );
  }
  deps.stdout(`Upgraded ${dir}: ${summarizeUpgrade(plan)}.\n`);
  if (reportPath !== undefined) deps.stdout(`Report: ${join(dir, reportPath)}\n`);
  if (attention) deps.stdout('Some files need your attention: see the Conflicts sections of the report.\n');
  for (const note of lockfileNotes) deps.stdout(`${note}\n`);
  return attention ? EXIT_ATTENTION : EXIT_OK;
}

/** The project of `selection` in the current catalog, or undefined when it no longer resolves. */
function resolvedOrUndefined(catalog: Catalog, selection: Selection): ResolvedProject | undefined {
  try {
    return resolve(catalog, applyRequiredDefaults(catalog, selection));
  } catch {
    return undefined;
  }
}

/** UPGRADE.md, or UPGRADE.fb.md when the generation or one of your files has UPGRADE.md; an earlier report is replaced. */
async function chooseReportPath(
  theirs: FileTree,
  ours: (path: string) => Promise<FileContent | undefined>,
): Promise<string | undefined> {
  for (const path of REPORT_PATHS) {
    if (theirs.has(path)) continue;
    const existing = await ours(path);
    if (existing === undefined || (decodeText(existing) ?? '').startsWith(REPORT_MARKER)) return path;
  }
  return undefined;
}

interface FindBaseOptions {
  repoRoot: string;
  language: string;
  stampSelection: unknown;
  fromVersion: string | undefined;
  currentVersion: string;
  baseRef: string | undefined;
  maxGitCandidates: number;
  /** The in-process generator uses this repository's catalog and templates (no --catalog/--templates). */
  inProcessIsRepo: boolean;
  inProcess: () => FileTree;
  ours: (path: string) => Promise<FileContent | undefined>;
  /** The new generation, see chooseBase. */
  theirs: FileTree;
}

async function findBase(options: FindBaseOptions): Promise<BaseResult> {
  const gitOptions = { repoRoot: options.repoRoot, language: options.language, stampSelection: options.stampSelection };
  const notes: string[] = [];
  let enumerated = 0;
  // Old commits are only looked up and rebuilt when the current generator does not reproduce the project.
  async function* candidates(): AsyncGenerator<BaseCandidate> {
    if (options.baseRef !== undefined) {
      let commit: string;
      try {
        commit = await git(options.repoRoot, ['rev-parse', '--verify', `${options.baseRef}^{commit}`]);
      } catch {
        throw new Error(`--base-ref "${options.baseRef}" is not a commit of ${options.repoRoot}.`);
      }
      enumerated++;
      yield gitCandidate(gitOptions, commit, await describeCommit(options.repoRoot, commit));
      return;
    }
    if (options.fromVersion === options.currentVersion) {
      enumerated++;
      yield { label: 'the current generator (same catalog version)', generate: async () => options.inProcess() };
    }
    if (options.fromVersion === undefined) return;
    if (!(await isGitRoot(options.repoRoot))) {
      if (options.fromVersion !== options.currentVersion) {
        notes.push(
          `${options.repoRoot} is not a git clone with history, so the generator of catalog version ${options.fromVersion} could not be rebuilt.`,
        );
      }
      return;
    }
    if (options.maxGitCandidates <= 0) return;
    const exclude = new Set<string>();
    if (options.fromVersion === options.currentVersion && options.inProcessIsRepo) {
      const key = await workingTreeGenerationKey(options.repoRoot, options.language);
      if (key !== undefined) exclude.add(key);
    }
    for (const commit of await commitsWithCatalogVersion(
      options.repoRoot,
      options.language,
      options.fromVersion,
      options.maxGitCandidates,
      exclude,
    )) {
      enumerated++;
      yield gitCandidate(gitOptions, commit, await describeCommit(options.repoRoot, commit));
    }
  }
  const result = await chooseBase(candidates(), options.ours, options.theirs);
  if (result.tree === null && enumerated === 0) {
    result.reason = notes.shift() ?? `no commit of this repository has catalog version ${options.fromVersion ?? 'unknown'}`;
  }
  return { ...result, notes: [...notes, ...(result.tree === null ? result.notes : [])] };
}
