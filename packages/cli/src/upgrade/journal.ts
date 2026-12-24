/**
 * The journal of a running `fb upgrade` (plan z2b): written before the first change, deleted after the new
 * framework-builder.json is in place. When it is still there, the run was interrupted, and it tells the next run which
 * files are done. The files alone cannot tell: a merged file with repeated lines looks like an ordinary edit.
 */
import { createHash, randomBytes } from 'node:crypto';
import {
  assertSafeTreePath,
  ATTENTION_STATUSES,
  decodeText,
  equivalentContent,
  isUpgradeStatus,
  JOURNAL_PATH,
  normalizeText,
  planUpgrade,
  SIDE_FILE_SUFFIX,
  STAMP_PATH,
  unresolvedConflicts,
} from '@fb/generator';
import type { FileContent, FileTree, UpgradeEntry } from '@fb/generator';
import type { BaseIdentity } from './base.ts';
import { readProjectFile, safeTarget } from './disk.ts';

export interface JournalChange {
  path: string;
  /** `contentHash` of the file before the run, null when it did not exist. */
  before: string | null;
  /** `contentHash` of the planned content, null for a delete. */
  after: string | null;
  /** The text before the run, for a merge only: without it the merge could not be checked once the file is written. */
  original?: string;
}

export interface Journal {
  version: 1;
  /** Set once the new stamp is in place; only the deletion of the journal was left then. */
  finished?: true;
  /** Random; part of the names of the run's temporary files (disk.ts). A resumed run keeps it. */
  id: string;
  /** `contentHash` of framework-builder.json before the run and of the one it writes last. */
  oldStamp: string;
  newStamp: string;
  /** Hash of the whole new generation: a resumed run must write the same files. */
  generation: string;
  /** The arguments after `fb upgrade` except the project folder (`isOptions` limits them): for messages. */
  options: string[];
  base: BaseIdentity;
  /** The `--base-ref` of the run, null without one. It need not have led to `base`: the commit may not have fitted. */
  baseRef: string | null;
  /** Hash of the whole BASE, null without one: a resumed run must merge with the same files. */
  baseTree: string | null;
  entries: UpgradeEntry[];
  /** Every planned write and delete except the stamp's; side files and the report included. */
  changes: JournalChange[];
}

export const newRunId = (): string => randomBytes(8).toString('hex');

export const sha256 = (content: FileContent): string => createHash('sha256').update(content).digest('hex');

/** Hash of a file as the planner compares it: text without its BOM and line-ending style, binary content as it is. */
export function contentHash(content: FileContent): string {
  const text = decodeText(content);
  return sha256(text === null ? content : normalizeText(text));
}

export function hashTree(tree: FileTree): string {
  const hash = createHash('sha256');
  for (const path of [...tree.keys()].sort()) {
    const file = tree.get(path)!;
    hash.update(`${path}\0${file.mode ?? ''}\0${sha256(file.content)}\n`);
  }
  return hash.digest('hex');
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isHash = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const isHashOrNull = (value: unknown) => value === null || isHash(value);

export const MAX_OPTIONS = 64;
export const MAX_OPTION_LENGTH = 4096;
/** Options a journal may hold: they are printed, so there is a limit. */
export const isOptions = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length <= MAX_OPTIONS &&
  value.every((option) => typeof option === 'string' && option.length <= MAX_OPTION_LENGTH);

function isPath(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    assertSafeTreePath(value);
    // Paths go into the report and the output as they are.
    return !/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(value);
  } catch {
    return false;
  }
}

function isBase(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (value.kind === 'commit') return typeof value.commit === 'string' && /^([0-9a-f]{40}|[0-9a-f]{64})$/.test(value.commit);
  return value.kind === 'current' || value.kind === 'none';
}

/** An entry as the planner makes it: a `.fb-new` file only with a status that needs the user. */
function isEntry(value: unknown): boolean {
  if (!isRecord(value) || !isPath(value.path) || !isUpgradeStatus(value.status)) return false;
  const { path, status, sideFile, conflicts, changedSince } = value;
  return (
    (sideFile === undefined || (sideFile === `${path}${SIDE_FILE_SUFFIX}` && ATTENTION_STATUSES.includes(status))) &&
    (conflicts === undefined || (Number.isSafeInteger(conflicts) && (conflicts as number) > 0)) &&
    (changedSince === undefined || typeof changedSince === 'boolean')
  );
}

const isChange = (value: unknown): boolean =>
  isRecord(value) &&
  isPath(value.path) &&
  isHashOrNull(value.before) &&
  isHashOrNull(value.after) &&
  (value.original === undefined || typeof value.original === 'string');

/** The journal in `text`, or undefined when it is not a complete journal of a version this code knows. */
export function parseJournal(text: string): Journal | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  const ok =
    isRecord(value) &&
    value.version === 1 &&
    typeof value.id === 'string' &&
    /^[0-9a-f]{16}$/.test(value.id) &&
    [value.oldStamp, value.newStamp, value.generation].every(isHash) &&
    (value.finished === undefined || value.finished === true) &&
    isOptions(value.options) &&
    isBase(value.base) &&
    (value.baseRef === null || typeof value.baseRef === 'string') &&
    isHashOrNull(value.baseTree) &&
    Array.isArray(value.entries) &&
    value.entries.every(isEntry) &&
    Array.isArray(value.changes) &&
    value.changes.every(isChange);
  return ok ? (value as unknown as Journal) : undefined;
}

export const renderJournal = (journal: Journal): string => `${JSON.stringify(journal, null, 2)}\n`;

/**
 * A string of the journal for a message, as a JSON string. The journal may come with somebody else's project, so its
 * strings are data to read. Guaranteed: printable ASCII only, with `"`, `$`, backticks and everything outside that range
 * (typographic quotes delimit strings in PowerShell) as \uXXXX, so nothing in it ends the quotes or starts a command in
 * sh and in PowerShell. Nothing is promised about other shells.
 */
export const printable = (text: string): string => `"${escaped(text)}"`;

/** `printable` without the quotes, for a place that has its own. */
export const escaped = (text: string): string =>
  text
    .replace(/\\/g, '\\\\')
    .replace(/[^\x20-\x7e]|["$`]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);

/** The recorded options, one per line, each a comment in sh and in PowerShell (an option may be a program of its own). */
export const journalOptions = (journal: Journal): string =>
  journal.options.map((option) => `  # ${printable(option)}\n`).join('');

/** The journal in the project: undefined when there is none, 'unreadable' when it is damaged. */
export async function readJournal(root: string): Promise<Journal | 'unreadable' | undefined> {
  const content = await readProjectFile(root, JOURNAL_PATH);
  if (content === undefined) return undefined;
  return parseJournal(Buffer.from(content as Uint8Array).toString('utf8')) ?? 'unreadable';
}

/** Whether everything the run planned is on disk; files it left alone because they were changed do not count. */
export async function everythingApplied(
  journal: Journal,
  read: (path: string) => Promise<FileContent | undefined>,
): Promise<boolean> {
  const left = new Set(journal.entries.filter((entry) => entry.changedSince).map((entry) => entry.path));
  for (const change of journal.changes) {
    if (!left.has(change.path) && (await diskHash(change.path, read)) !== change.after) return false;
  }
  return true;
}

async function diskHash(path: string, read: (path: string) => Promise<FileContent | undefined>): Promise<string | null> {
  const disk = await read(path);
  return disk === undefined ? null : contentHash(disk);
}

/** The files the run wrote or deleted, the stamp included. */
export const writtenPaths = (journal: Journal): string[] => [...journal.changes.map((change) => change.path), STAMP_PATH];

/**
 * The first path of the journal that leads out of the project, or undefined. For a file to write or delete a link counts
 * too; one that is only read for its markers may be a link itself.
 */
export async function unsafePath(root: string, journal: Journal): Promise<string | undefined> {
  const folders = journal.entries
    .filter((entry) => ATTENTION_STATUSES.includes(entry.status) && entry.path.includes('/'))
    .map((entry) => ({ path: entry.path, check: entry.path.slice(0, entry.path.lastIndexOf('/')) }));
  for (const { path, check } of [...writtenPaths(journal).map((path) => ({ path, check: path })), ...folders]) {
    try {
      await safeTarget(root, check);
    } catch {
      return path;
    }
  }
  return undefined;
}

/** `entry` as it is on disk now when its file has a marker line or a `.fb-new` file that differs from it, else undefined. */
export async function stillUnresolved(
  entry: UpgradeEntry,
  read: (path: string) => Promise<FileContent | undefined>,
): Promise<UpgradeEntry | undefined> {
  const { path } = entry;
  const disk = await read(path);
  if (disk === undefined) return undefined;
  const conflicts = unresolvedConflicts(disk, undefined);
  const side = await read(`${path}${SIDE_FILE_SUFFIX}`);
  const beside = side !== undefined && !equivalentContent(side, disk);
  if (conflicts === 0 && !beside) return undefined;
  return {
    path,
    status: conflicts > 0 || entry.status === 'conflict' ? 'conflict' : 'side-file',
    ...(conflicts > 0 ? { conflicts } : {}),
    ...(beside ? { sideFile: `${path}${SIDE_FILE_SUFFIX}` } : {}),
  };
}

export interface JournalProgress {
  /** Finished paths and their entries: everything planned for them is on disk. */
  done: Map<string, UpgradeEntry>;
  /** The changes of the finished paths. */
  changes: JournalChange[];
  /** Planned writes whose file is neither as before the run nor as planned: changed since the interruption. */
  touched: JournalChange[];
}

/**
 * The entry of the planner for a change of a generated file, worked out again from what the file was before; undefined
 * when that does not end in the recorded content.
 */
function planAgain(change: JournalChange, base: FileTree | null, theirs: FileTree): UpgradeEntry | undefined {
  const { path, before, after } = change;
  const only = (tree: FileTree): FileTree => new Map([...tree].filter(([key]) => key === path));
  // A run writes over a file only when it equals BASE or is merged, and a merge keeps the original.
  const original = change.original ?? base?.get(path)?.content;
  if (before !== null && (original === undefined || contentHash(original) !== before)) return undefined;
  const plan = planUpgrade({
    base: base && only(base),
    theirs: only(theirs),
    ours: before === null ? new Map() : new Map([[path, original!]]),
  });
  const action = plan.actions.find((a) => a.path === path);
  if (action === undefined || (action.kind === 'delete' ? null : contentHash(action.content)) !== after) return undefined;
  return plan.entries[0];
}

/**
 * Compares the planned changes with the disk. The journal is not trusted: every change of a generated file and every
 * `.fb-new` file is worked out again, and the path of one that differs from the record is returned instead. A path without
 * planned changes is not `done`: it is planned as usual.
 */
export async function journalProgress(
  journal: Journal,
  read: (path: string) => Promise<FileContent | undefined>,
  { base, theirs }: { base: FileTree | null; theirs: FileTree },
): Promise<JournalProgress | { damaged: string }> {
  const planned = new Map(journal.changes.map((change) => [change.path, change]));
  const progress: JournalProgress = { done: new Map(), changes: [], touched: [] };
  for (const entry of journal.entries) {
    const own = planned.get(entry.path);
    const side = entry.sideFile === undefined ? undefined : planned.get(entry.sideFile);
    let result = entry;
    if (own !== undefined) {
      const again = planAgain(own, base, theirs);
      if (again === undefined) return { damaged: entry.path };
      if (side === undefined) result = again;
    }
    if (side !== undefined) {
      const generated = theirs.get(entry.path);
      if (generated === undefined || contentHash(generated.content) !== side.after) return { damaged: side.path };
    }
    const changes = [own, side].filter((change) => change !== undefined);
    if (changes.length === 0) continue;
    let done = true;
    for (const change of changes) {
      const hash = await diskHash(change.path, read);
      if (hash === change.after) continue;
      done = false;
      if (change === own && change.after !== null && hash !== null && hash !== change.before) progress.touched.push(change);
    }
    if (!done) continue;
    progress.done.set(entry.path, result);
    progress.changes.push(...changes);
  }
  return progress;
}
