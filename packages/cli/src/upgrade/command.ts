import { existsSync } from 'node:fs';
import { join, resolve as resolvePath } from 'node:path';
import { parseArgs } from 'node:util';
import {
  applyPreset,
  applyRequiredDefaults,
  changelogSince,
  compareCatalogVersions,
  explainUnknownOption,
  optionsChangedSince,
  parseSelectionValue,
  resolve,
  ResolveError,
} from '@fb/engine';
import type { Catalog, ResolvedProject, Selection } from '@fb/engine';
import {
  generate,
  ATTENTION_STATUSES,
  GENERATOR_VERSION,
  JOURNAL_PATH,
  needsAttention,
  planUpgrade,
  renderUpgradeReport,
  REPORT_MARKER,
  REPORT_PATHS,
  SIDE_FILE_SUFFIX,
  STAMP_PATH,
  stampWrite,
  summarizeUpgrade,
  decodeText,
  upgradeLockfileNotes,
} from '@fb/generator';
import type { FileContent, FileTree, UpgradeEntry } from '@fb/generator';
import { formatIssue } from '../format-issue.ts';
import { loadCatalogFromDir } from '../fs-catalog.ts';
import { fsTemplateSource } from '../fs-templates.ts';
import { rejectUnsupportedLanguage } from '../language-support.ts';
import { checkSelectionShape, readSelectionFile } from '../selection-input.ts';
import { UsageError } from '../usage-error.ts';
import {
  chooseBase,
  commitsWithCatalogVersion,
  describeCommit,
  gitCandidate,
  isGitRoot,
  isSearchable,
  MAX_GIT_CANDIDATES,
  noBase,
  workingTreeGenerationKey,
} from './base.ts';
import type { BaseCandidate, BaseResult } from './base.ts';
import { applyActions, ApplyError, gitState, readProjectFile, removeJournal, removeTemporaries } from './disk.ts';
import { git } from './git-source.ts';
import {
  contentHash,
  escaped,
  everythingApplied,
  hashTree,
  isOptions,
  journalOptions,
  journalProgress,
  MAX_OPTION_LENGTH,
  MAX_OPTIONS,
  newRunId,
  printable,
  readJournal,
  renderJournal,
  stillUnresolved,
  unsafePath,
  writtenPaths,
} from './journal.ts';
import type { Journal, JournalChange } from './journal.ts';

export const UPGRADE_USAGE = `Usage: fb upgrade <dir> [--add <optionId>]... [--remove <optionId>]... [--preset <id>] [--selection <file>]
                  [--dry-run] [--force] [--base-ref <git-ref>] [--catalog <dir>] [--templates <dir>]

  Upgrades a generated project (a folder with framework-builder.json) to the current catalog and templates, and/or to
  a changed selection, keeping your edits: unchanged files are updated, edited files are merged (3-way), conflicts get
  <<<<<<< yours / ======= / >>>>>>> generated markers or a .fb-new file; UPGRADE.md lists every file.
  An interrupted upgrade (.fb-upgrade.json is still there) goes on when the same command is run again.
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

const CURRENT_GENERATOR = 'the current generator (same catalog version)';
const ATTENTION_TEXT = 'Some files need your attention: see "Conflicts" and "Kept, new version next to it" in the report.\n';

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
    choices: Object.fromEntries(Object.entries(choices).map(([step, ids]) => [step, [...(ids ?? [])]])),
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

/** What to pass instead of the unknown option `id`; the default build tool is chosen by removing the other one. */
function unknownOptionAdvice(catalog: Catalog, selection: Selection, id: string, edits: Edits): string {
  const { reason, implicitDefaultOf } = explainUnknownOption(catalog, id);
  if (implicitDefaultOf === undefined) return reason.en;
  const chosen = selection.choices[implicitDefaultOf] ?? [];
  const removal = chosen.map((x) => `--remove ${x}`).join(' ');
  const others = catalog.options.filter((o) => o.step === implicitDefaultOf && o.status !== 'hidden');
  const added = others.find((o) => edits.add.includes(o.id));
  let next: string;
  if (edits.remove.includes(id)) {
    if (chosen.length > 0) next = `The project does not use it: drop --remove ${id}.`;
    else if (added !== undefined) next = `To leave it, --add ${added.id} is enough: drop --remove ${id}.`;
    else next = `To leave it, add another choice instead: ${others.map((o) => `--add ${o.id}`).join(' or ')}.`;
  } else if (chosen.length === 0) {
    next = `The project already uses it: drop --add ${id}.`;
  } else {
    next = chosen.every((x) => edits.remove.includes(x)) ? `To switch to it, ${removal} is enough: drop --add ${id}.` : `To switch to it, use ${removal}.`;
  }
  return `${reason.en} ${next}`;
}

/** Applies --remove, --add and --preset; returns the messages, or an error message for an unknown id. */
function editSelection(catalog: Catalog, start: Selection, edits: Edits): { selection: Selection; messages: string[] } | { error: string } {
  const selection = knownKeys(start);
  const messages: string[] = [];
  const byId = new Map(catalog.options.map((o) => [o.id, o]));
  for (const id of [...edits.remove, ...edits.add]) {
    if (!byId.has(id)) return { error: `Unknown option "${id}". ${unknownOptionAdvice(catalog, selection, id, edits)}` };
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

const OPTIONS = {
  selection: { type: 'string' },
  add: { type: 'string', multiple: true, default: [] as string[] },
  remove: { type: 'string', multiple: true, default: [] as string[] },
  preset: { type: 'string' },
  'dry-run': { type: 'boolean', default: false },
  force: { type: 'boolean', default: false },
  'base-ref': { type: 'string' },
  catalog: { type: 'string' },
  templates: { type: 'string' },
} as const;

/** What the arguments ask for, however they are written: without the options that do not change the new generation. */
function requested(argv: string[]): string | undefined {
  try {
    const { values } = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true });
    const { selection, add, remove, preset, catalog, templates } = values;
    return JSON.stringify([selection, add, remove, preset, catalog, templates]);
  } catch {
    return undefined;
  }
}

export async function upgradeCommand(argv: string[], deps: UpgradeDeps): Promise<number> {
  let values;
  let positionals: string[];
  let tokens;
  try {
    ({ values, positionals, tokens } = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true, tokens: true }));
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
  if (positionals.length !== 1) throw new UsageError('fb upgrade takes exactly one project directory.');
  const options = argv.filter((_, index) => !tokens.some((token) => token.kind === 'positional' && token.index === index));
  if (!isOptions(options)) {
    throw new UsageError(
      `fb upgrade takes at most ${MAX_OPTIONS} arguments of at most ${MAX_OPTION_LENGTH} characters: put a larger change into a --selection file.`,
    );
  }
  const dir = resolvePath(positionals[0]!);
  const dryRun = values['dry-run'];

  const stampBytes = await readProjectFile(dir, STAMP_PATH);
  if (stampBytes === undefined) throw new Error(`"${dir}" has no ${STAMP_PATH}: not a project generated by AQA Framework Builder.`);
  let raw: unknown;
  try {
    raw = JSON.parse((decodeText(stampBytes) ?? '').replace(/^\uFEFF/, ''));
  } catch {
    throw new Error(`${STAMP_PATH} of "${dir}" is not valid JSON. Restore the file from version control.`);
  }
  const stamp = parseSelectionValue(raw);
  if (!stamp.ok || stamp.kind !== 'stamp') throw new Error(`${STAMP_PATH} of "${dir}" is not a generator stamp.`);
  checkSelectionShape(stamp.selection, `${STAMP_PATH} of "${dir}"`);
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
    start = await readSelectionFile(values.selection);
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
      if (values.selection === undefined && error.issues.some((issue) => issue.code === 'PROJECT_INVALID')) {
        deps.stderr(`To change the project fields, pass a corrected copy of ${STAMP_PATH}: --selection <file>.\n`);
      }
      return EXIT_INVALID_SELECTION;
    }
    throw error;
  }

  const newStamp = stampWrite(theirs, stampBytes);
  if (newStamp === null) throw new Error(`The new generation has no ${STAMP_PATH}.`);
  const generation = hashTree(theirs);
  const pending = await pendingUpgrade(dir, contentHash(stampBytes), contentHash(newStamp.content), generation, options);
  if (pending.kind === 'refused') {
    deps.stderr(pending.message);
    return EXIT_ERROR;
  }
  if (pending.kind === 'complete' || pending.kind === 'resume') {
    const refusal = await refuseOtherBase(dir, pending, values['base-ref'], deps.repoRoot);
    if (refusal !== undefined) {
      deps.stderr(refusal);
      return EXIT_ERROR;
    }
  }
  if (pending.kind === 'complete') return await finishComplete(dir, pending.journal, dryRun, deps);
  // The journal in the project; this run replaces it with its own just before its first change.
  const left = pending.kind === 'none' ? undefined : pending.journal;
  const resume = pending.kind === 'resume' ? pending.journal : undefined;
  if (pending.kind === 'finished') {
    const then = dryRun ? 'a dry run leaves it there' : 'it is deleted when this run finishes';
    deps.stdout(`The journal ${JOURNAL_PATH} of an earlier upgrade that had finished is still there; ${then}.\n`);
  }
  if (resume !== undefined) {
    const refusal = await refuseUnknownCommit(dir, resume, values['base-ref'], fromVersion, language, deps.repoRoot);
    if (refusal !== undefined) {
      deps.stderr(refusal);
      return EXIT_ERROR;
    }
  }

  const notes: string[] = [];
  const state = await gitState(dir);
  if (state.kind === 'dirty' && !values.force && !dryRun) {
    deps.stderr(
      `"${dir}" has uncommitted changes (${state.files.length} file(s)). Commit or stash them first, so the upgrade ` +
        'can be reviewed and undone with git, or pass --force.\n' +
        (resume === undefined ? '' : 'They include those of an interrupted upgrade: to go on with it, pass --force.\n'),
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
    ...(resume === undefined ? {} : { recorded: resume }),
  });
  notes.push(...base.notes);

  const oursMap = new Map<string, FileContent>();
  const sideFiles = new Set<string>();
  for (const path of new Set([...theirs.keys(), ...(base.tree?.keys() ?? [])])) {
    const content = await ours(path);
    if (content !== undefined) oursMap.set(path, content);
    if ((await readProjectFile(dir, `${path}${SIDE_FILE_SUFFIX}`)) !== undefined) sideFiles.add(path);
  }
  const progress = resume === undefined ? undefined : await journalProgress(resume, ours, { base: base.tree, theirs });
  if (progress !== undefined && 'damaged' in progress) {
    const reason = `its journal ${JOURNAL_PATH} is damaged: what it records for ${printable(progress.damaged)} is not what this upgrade writes`;
    deps.stderr(refusePending(dir, reason));
    return EXIT_ERROR;
  }
  if (progress !== undefined) {
    notes.push(`This run resumes an interrupted upgrade: ${progress.done.size} file(s) were already done.`);
    if (!dryRun) deps.stdout(`Resuming the interrupted upgrade: ${progress.done.size} file(s) already done.\n`);
  }
  const plan = planUpgrade({
    base: base.tree,
    theirs,
    ours: oursMap,
    sideFiles,
    ...(progress === undefined ? {} : { done: progress.done, changedSince: new Set(progress.touched.map((change) => change.path)) }),
  });
  // A file that is no longer generated is in no plan: only the journal knows that it was left unresolved.
  const planned = new Set(plan.entries.map((entry) => entry.path));
  const carried: UpgradeEntry[] = [];
  for (const entry of left?.entries ?? []) {
    if (planned.has(entry.path) || !ATTENTION_STATUSES.includes(entry.status)) continue;
    const now = await stillUnresolved(entry, ours);
    if (now !== undefined) carried.push(now);
  }
  // Python: the lockfile is not generated, so the upgrade leaves it alone and says how to refresh it.
  const previous = resolvedOrUndefined(catalog, stamp.selection);
  const lockfileNotes = upgradeLockfileNotes(resolved, plan, {
    ...(previous === undefined ? {} : { before: previous }),
    hasFile: (path) => existsSync(join(dir, path)),
  });
  notes.push(...lockfileNotes);
  // Their paths come from the journal: escaped in the report, as they are in the journal of this run.
  const shown = { ...plan, entries: [...plan.entries, ...carried.map(escapedEntry)] };
  if (carried.length) {
    plan.entries.push(...carried);
    notes.push(`Left unresolved by the earlier upgrade and no longer generated: ${carried.map(({ path }) => `\`${escaped(path)}\``).join(', ')}.`);
  }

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
  const report = renderUpgradeReport(shown, {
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
  const actions = [...plan.actions, ...(reportPath === undefined ? [] : [{ kind: 'write' as const, path: reportPath, content: report }])];
  // Carried over: what the interrupted run finished, and its writes to files changed since, in case this run stops too.
  const changes: JournalChange[] = [...(progress?.changes ?? []), ...(progress?.touched ?? [])];
  const merged = new Set(plan.entries.filter((e) => e.status === 'merged' || e.status === 'conflict').map((e) => e.path));
  for (const action of actions) {
    const disk = await ours(action.path);
    const original = disk !== undefined && merged.has(action.path) ? decodeText(disk) : null;
    changes.push({
      path: action.path,
      before: disk === undefined ? null : contentHash(disk),
      after: action.kind === 'delete' ? null : contentHash(action.content),
      ...(original === null ? {} : { original }),
    });
  }
  const journal: Journal = {
    version: 1,
    id: resume?.id ?? newRunId(),
    oldStamp: contentHash(stampBytes),
    newStamp: contentHash(newStamp.content),
    generation,
    options,
    base: base.identity,
    baseRef: resume === undefined ? (values['base-ref'] ?? null) : resume.baseRef,
    baseTree: base.tree === null ? null : hashTree(base.tree),
    entries: plan.entries,
    changes,
  };
  let journalRemoved: boolean;
  try {
    journalRemoved = await applyActions(dir, {
      actions,
      stamp: newStamp,
      journal: renderJournal(journal),
      finishedJournal: renderJournal({ ...journal, finished: true }),
      id: journal.id,
      ...(left === undefined ? {} : { previous: { id: left.id, paths: writtenPaths(left), unfinished: resume !== undefined } }),
    });
  } catch (error) {
    if (!(error instanceof ApplyError)) throw error;
    const force = state.kind === 'none' || values.force ? '' : ' with --force (the git work tree now has uncommitted changes)';
    const applied =
      error.applied > 0
        ? `after ${error.applied} change(s)`
        : `before its first change${resume === undefined ? `, only ${JOURNAL_PATH} was written` : ', those of the interrupted run stay'}`;
    throw new Error(
      `${error.message}\nThe upgrade stopped ${applied}; ${STAMP_PATH} was not updated. ` +
        `Fix the cause and run the same command again${force}; it goes on from ${JOURNAL_PATH}, so keep that file.`,
      { cause: error },
    );
  }
  deps.stdout(`Upgraded ${dir}: ${summarizeUpgrade(plan)}.\n`);
  if (!journalRemoved) deps.stdout(`${JOURNAL_PATH} could not be deleted: delete it, the upgrade is complete.\n`);
  if (reportPath !== undefined) deps.stdout(`Report: ${join(dir, reportPath)}\n`);
  if (attention) deps.stdout(ATTENTION_TEXT);
  if (plan.residue.length) deps.stdout(`Left over from an earlier upgrade and no longer needed, delete: ${plan.residue.join(', ')}\n`);
  for (const note of lockfileNotes) deps.stdout(`${note}\n`);
  return attention ? EXIT_ATTENTION : EXIT_OK;
}

const escapedEntry = (entry: UpgradeEntry): UpgradeEntry => ({
  ...entry,
  path: escaped(entry.path),
  ...(entry.sideFile === undefined ? {} : { sideFile: escaped(entry.sideFile) }),
});

type Pending =
  | { kind: 'none' }
  /**
   * `complete`, `finished`: a run that did everything except deleting its journal, and this command asks for the same or
   * for something else. A journal without its mark (killed just before it) is `complete` only while the files are as that
   * run left them. `resume`: a run that stopped before that.
   */
  | { kind: 'finished'; journal: Journal }
  | { kind: 'complete'; journal: Journal }
  | { kind: 'resume'; journal: Journal }
  | { kind: 'refused'; message: string };

/** What the journal in the project means for a run that would write the stamp `newStamp` and the files of `generation`. */
async function pendingUpgrade(dir: string, stamp: string, newStamp: string, generation: string, options: string[]): Promise<Pending> {
  const refused = (reason: string, goOn?: string): Pending => ({ kind: 'refused', message: refusePending(dir, reason, goOn) });
  const journal = await readJournal(dir);
  if (journal === undefined) return { kind: 'none' };
  if (journal === 'unreadable') return refused(`its journal ${JOURNAL_PATH} is damaged and cannot be read`);
  const unsafe = await unsafePath(dir, journal);
  if (unsafe !== undefined) return refused(`its journal ${JOURNAL_PATH} is damaged: ${printable(unsafe)} leads out of the project or through a link`);
  const upgraded = stamp === journal.newStamp;
  const same = newStamp === journal.newStamp && generation === journal.generation;
  if (journal.finished || (upgraded && (await everythingApplied(journal, (path) => readProjectFile(dir, path))))) {
    return { kind: upgraded && same ? 'complete' : 'finished', journal };
  }
  // A run that leaves the stamp as it was cannot be told finished by the stamp alone.
  if (upgraded && stamp !== journal.oldStamp) return { kind: 'finished', journal };
  if (stamp !== journal.oldStamp) return refused(`${STAMP_PATH} was changed since`);
  if (same) return { kind: 'resume', journal };
  const asked = requested(options);
  if (asked !== undefined && asked === requested(journal.options)) {
    const selection = options.some((option) => /^--selection(=|$)/.test(option)) ? ' (or the --selection file)' : '';
    return refused(
      `the generator, the catalog or the templates have changed since${selection}`,
      'Go back to the version of the builder that was interrupted and run this command again. Otherwise ',
    );
  }
  const recorded = journalOptions(journal);
  return refused(
    'this command asks for something else',
    'To go on with it, run the interrupted command again for this folder. ' +
      (recorded ? `The journal records these options, one per line; check them if the project is not yours:\n${recorded}` : 'The journal records no options. ') +
      'Otherwise ',
  );
}

/** The refusal of a run while an interrupted upgrade is pending; `goOn`: how to go on with it, before the way to give up. */
function refusePending(dir: string, reason: string, goOn?: string): string {
  return (
    `An interrupted upgrade of "${dir}" is pending, and ${reason}. Nothing was changed.\n` +
    `${goOn === undefined ? 'Restore' : `${goOn}restore`} the project as it was before that upgrade (with git or from a copy) and delete ${JOURNAL_PATH}.\n`
  );
}

/** The same command after a run that only failed to delete its journal: cleans up and repeats what is unresolved. */
async function finishComplete(dir: string, journal: Journal, dryRun: boolean, deps: UpgradeDeps): Promise<number> {
  const unresolved: string[] = [];
  for (const entry of journal.entries) {
    if ((await stillUnresolved(entry, (path) => readProjectFile(dir, path))) !== undefined) unresolved.push(entry.path);
  }
  let what = `a dry run leaves its journal ${JOURNAL_PATH} there`;
  if (!dryRun) {
    await removeTemporaries(dir, journal.id, writtenPaths(journal));
    what = (await removeJournal(dir)) ? `deleted its journal ${JOURNAL_PATH}` : `delete its journal ${JOURNAL_PATH}, that failed here`;
  }
  deps.stdout(`The interrupted upgrade was already complete; ${what}. Its report stays as it is.\n`);
  if (unresolved.length) deps.stdout(`Still unresolved (conflict markers or a .fb-new file): ${unresolved.map(printable).join(', ')}\n`);
  return unresolved.length ? EXIT_ATTENTION : EXIT_OK;
}

/** The refusal of a `--base-ref` that is neither the one of the journal's run nor names the commit it used, else undefined. */
async function refuseOtherBase(
  dir: string,
  { kind, journal }: { kind: 'complete' | 'resume'; journal: Journal },
  ref: string | undefined,
  repoRoot: string,
): Promise<string | undefined> {
  const { base, baseRef } = journal;
  if (ref === undefined || ref === baseRef) return undefined;
  if (base.kind === 'commit' && (await resolveCommit(repoRoot, ref)) === base.commit) return undefined;
  const used = base.kind === 'commit' ? `git commit ${base.commit}` : base.kind === 'current' ? CURRENT_GENERATOR : 'none (two-way mode)';
  const what =
    kind === 'complete'
      ? `The upgrade of "${dir}" was already complete, only its journal ${JOURNAL_PATH} is left`
      : `An interrupted upgrade of "${dir}" is pending`;
  return (
    `${what}, and its original generation was another one than --base-ref names: ${used}. Nothing was changed.\n` +
    `Run the command again without --base-ref to ${kind === 'complete' ? 'delete the journal' : 'go on with it'}.\n`
  );
}

/**
 * The refusal to resume with a recorded commit that the search would not find, unless `ref` names it, else undefined. The
 * generator of that commit gets executed, so the journal alone is not enough.
 */
async function refuseUnknownCommit(
  dir: string,
  { base }: Journal,
  ref: string | undefined,
  fromVersion: string | undefined,
  language: string,
  repoRoot: string,
): Promise<string | undefined> {
  if (base.kind !== 'commit') return undefined;
  const { commit } = base;
  if (ref !== undefined && (await resolveCommit(repoRoot, ref)) === commit) return undefined;
  // An unknown commit cannot be executed: findBase says that it cannot be rebuilt.
  if ((await resolveCommit(repoRoot, commit)) === undefined) return undefined;
  if (await isSearchable(repoRoot, language, commit, fromVersion)) return undefined;
  return (
    `An interrupted upgrade of "${dir}" is pending, and its journal names git commit ${commit} as the original generation. ` +
    `fb upgrade would not find that commit itself, and to go on it has to run the generator of that commit. Nothing was changed.\n` +
    `If you trust it, run the command again with --base-ref ${commit}; otherwise restore the project as it was before that upgrade ` +
    `(with git or from a copy) and delete ${JOURNAL_PATH}.\n`
  );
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

async function resolveCommit(repoRoot: string, ref: string): Promise<string | undefined> {
  try {
    return await git(repoRoot, ['rev-parse', '--verify', `${ref}^{commit}`]);
  } catch {
    return undefined;
  }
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
  /** Resuming an interrupted upgrade: the BASE it used, taken without a search. */
  recorded?: Pick<Journal, 'base' | 'baseTree'>;
}

async function findBase(options: FindBaseOptions): Promise<BaseResult> {
  const gitOptions = { repoRoot: options.repoRoot, language: options.language, stampSelection: options.stampSelection };
  const notes: string[] = [];
  const inProcess: BaseCandidate = {
    label: CURRENT_GENERATOR,
    identity: { kind: 'current' },
    generate: async () => options.inProcess(),
  };
  const { recorded } = options;
  if (recorded !== undefined) {
    const { base, baseTree } = recorded;
    if (base.kind === 'none') return noBase('the interrupted run had none either');
    const candidate = base.kind === 'current' ? inProcess : gitCandidate(gitOptions, base.commit, `git commit ${base.commit}`);
    const result = await chooseBase([candidate], options.ours);
    if (result.tree !== null && hashTree(result.tree) === baseTree) {
      return base.kind === 'commit' ? { ...result, source: await describeCommit(options.repoRoot, base.commit) } : result;
    }
    const why = result.tree === null ? result.notes.join('; ') : `${candidate.label}: it no longer generates the same files`;
    throw new Error(
      `Cannot resume the interrupted upgrade: its original generation cannot be rebuilt (${why}). This run changed nothing.\n` +
        `Restore the project as it was before that upgrade from version control or a backup, delete ${JOURNAL_PATH} and run the upgrade again.`,
    );
  }
  let enumerated = 0;
  // Old commits are only looked up and rebuilt when the current generator does not reproduce the project.
  async function* candidates(): AsyncGenerator<BaseCandidate> {
    if (options.baseRef !== undefined) {
      const commit = await resolveCommit(options.repoRoot, options.baseRef);
      if (commit === undefined) throw new Error(`--base-ref "${options.baseRef}" is not a commit of ${options.repoRoot}.`);
      enumerated++;
      yield gitCandidate(gitOptions, commit, await describeCommit(options.repoRoot, commit));
      return;
    }
    if (options.fromVersion === options.currentVersion) {
      enumerated++;
      yield inProcess;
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
  const result = await chooseBase(candidates(), options.ours);
  if (result.tree === null && enumerated === 0) {
    result.reason = notes.shift() ?? `no commit of this repository has catalog version ${options.fromVersion ?? 'unknown'}`;
  }
  return { ...result, notes: [...notes, ...(result.tree === null ? result.notes : [])] };
}
