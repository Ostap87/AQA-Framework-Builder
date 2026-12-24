/**
 * The journal of a running `fb upgrade` (plan z2b): written before the first change, deleted after the new
 * framework-builder.json is in place. When it is still there, the run was interrupted, and it tells the next run which
 * files are done. The files alone cannot tell: a merged file with repeated lines looks like an ordinary edit.
 */
import { createHash } from 'node:crypto';
import { assertSafeTreePath, decodeText, isUpgradeStatus, JOURNAL_PATH, normalizeText } from '@fb/generator';
import type { FileContent, FileTree, UpgradeEntry } from '@fb/generator';
import type { BaseIdentity } from './base.ts';
import { readProjectFile } from './disk.ts';

export interface JournalChange {
  path: string;
  /** `contentHash` of the file before the run, null when it did not exist. */
  before: string | null;
  /** `contentHash` of the planned content, null for a delete. */
  after: string | null;
}

export interface Journal {
  version: 1;
  /** `contentHash` of framework-builder.json before the run and of the one it writes last. */
  oldStamp: string;
  newStamp: string;
  /** Hash of the whole new generation: a resumed run must write the same files. */
  generation: string;
  /** The arguments after `fb upgrade` except the project folder, for messages. */
  options: string[];
  base: BaseIdentity;
  /** Hash of the whole BASE, null without one: a resumed run must merge with the same files. */
  baseTree: string | null;
  entries: UpgradeEntry[];
  /** Every planned write and delete except the stamp's; side files and the report included. */
  changes: JournalChange[];
}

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

function isPath(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    assertSafeTreePath(value);
    return true;
  } catch {
    return false;
  }
}

function isBase(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (value.kind === 'commit') return typeof value.commit === 'string' && /^[0-9a-f]{7,64}$/.test(value.commit);
  return value.kind === 'current' || (value.kind === 'none' && (value.reason === undefined || typeof value.reason === 'string'));
}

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
    [value.oldStamp, value.newStamp, value.generation].every(isHash) &&
    Array.isArray(value.options) &&
    value.options.every((option) => typeof option === 'string') &&
    isBase(value.base) &&
    isHashOrNull(value.baseTree) &&
    Array.isArray(value.entries) &&
    value.entries.every(
      (e) => isRecord(e) && isPath(e.path) && isUpgradeStatus(e.status) && (e.sideFile === undefined || isPath(e.sideFile)),
    ) &&
    Array.isArray(value.changes) &&
    value.changes.every((c) => isRecord(c) && isPath(c.path) && isHashOrNull(c.before) && isHashOrNull(c.after));
  return ok ? (value as unknown as Journal) : undefined;
}

export const renderJournal = (journal: Journal): string => `${JSON.stringify(journal, null, 2)}\n`;

/**
 * The recorded options, one JSON string per line. The journal may come with somebody else's project, so this is data to
 * read, not a command: quotes, `$`, backticks and control or direction characters are escaped, which leaves nothing a
 * shell would run if the text is pasted.
 */
export const journalOptions = (journal: Journal): string =>
  journal.options
    .map((option) => {
      const escaped = [...option].map((char) =>
        /["$`\u0000-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]/.test(char)
          ? `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`
          : char === '\\' ? '\\\\' : char,
      );
      return `  "${escaped.join('')}"\n`;
    })
    .join('');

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

export interface JournalProgress {
  /** Finished paths and their entries: everything planned for them is on disk. */
  done: Map<string, UpgradeEntry>;
  /** The changes of the finished paths. */
  changes: JournalChange[];
  /** Planned writes whose file is neither as before the run nor as planned: changed since the interruption. */
  touched: JournalChange[];
}

/** Compares the planned changes with the disk. A path without planned changes is not `done`: it is planned as usual. */
export async function journalProgress(
  journal: Journal,
  read: (path: string) => Promise<FileContent | undefined>,
): Promise<JournalProgress> {
  const planned = new Map(journal.changes.map((change) => [change.path, change]));
  const progress: JournalProgress = { done: new Map(), changes: [], touched: [] };
  for (const entry of journal.entries) {
    const changes = [entry.path, entry.sideFile].flatMap((path) => (path === undefined ? [] : (planned.get(path) ?? [])));
    if (changes.length === 0) continue;
    let done = true;
    for (const change of changes) {
      const hash = await diskHash(change.path, read);
      if (hash === change.after) continue;
      done = false;
      if (change.path === entry.path && change.after !== null && hash !== null && hash !== change.before) progress.touched.push(change);
    }
    if (!done) continue;
    progress.done.set(entry.path, entry);
    progress.changes.push(...changes);
  }
  return progress;
}
