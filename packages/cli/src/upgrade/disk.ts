import { constants } from 'node:fs';
import { access, chmod, lstat, mkdir, readdir, readFile, realpath, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve as resolvePath } from 'node:path';
import { assertSafeTreePath, JOURNAL_PATH } from '@fb/generator';
import type { FileContent, UpgradeAction, UpgradeWrite } from '@fb/generator';
import { git } from './git-source.ts';

/** The codes of a path that does not exist, also because it is below a file. */
const MISSING = ['ENOENT', 'ENOTDIR'];

function inside(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

/** Resolves a tree path below `root` (refusing `..`, absolute paths and paths that leave `root` through links). */
export async function safeTarget(root: string, path: string): Promise<string> {
  assertSafeTreePath(path);
  const base = resolvePath(root);
  const target = resolvePath(base, ...path.split('/'));
  if (!inside(base, target)) throw new Error(`Refusing to write outside the project directory: "${path}".`);
  const realRoot = await realpath(base);
  // The deepest existing ancestor (or the file itself) must really be inside the project, not behind a link.
  let existing = target;
  for (;;) {
    try {
      const stats = await lstat(existing);
      if (existing === target && stats.isSymbolicLink()) {
        throw new Error(`Refusing to write through the link "${path}".`);
      }
      break;
    } catch (error) {
      // ENOTDIR: a parent is a file, so nothing is there.
      if (!MISSING.includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
      existing = dirname(existing);
    }
  }
  const real = await realpath(existing);
  if (real !== realRoot && !inside(realRoot, real)) {
    throw new Error(`Refusing to write outside the project directory: "${path}" leads to "${real}".`);
  }
  return target;
}

/** Reads a file of the project, or undefined when it does not exist (or is a directory). */
export async function readProjectFile(root: string, path: string): Promise<FileContent | undefined> {
  assertSafeTreePath(path);
  try {
    return new Uint8Array(await readFile(resolvePath(root, ...path.split('/'))));
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT' || code === 'EISDIR' || code === 'ENOTDIR') return undefined;
    throw error;
  }
}

/** Folders no project file is looked for in: hidden ones, build output and installed packages. */
const SKIPPED = /^(\..*|bin|obj|node_modules)$/i;

/** The files of the project whose name matches `name` (paths with `/`, sorted); links are not followed. */
export async function findProjectFiles(root: string, name: RegExp): Promise<string[]> {
  const found: string[] = [];
  const walk = async (folder: string): Promise<void> => {
    for (const entry of await readdir(resolvePath(root, folder), { withFileTypes: true })) {
      const path = folder === '' ? entry.name : `${folder}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!SKIPPED.test(entry.name)) await walk(path);
      } else if (entry.isFile() && name.test(entry.name)) found.push(path);
    }
  };
  await walk('');
  return found.sort();
}

/** A write or delete that failed after the changes had begun: some files may be changed, the stamp is not. */
export class ApplyError extends Error {
  /** How many writes and deletes this run had finished before. */
  readonly applied: number;

  constructor(action: UpgradeAction, cause: unknown, applied: number) {
    super(`Could not ${action.kind} "${action.path}": ${errorText(cause)}`, { cause });
    this.name = 'ApplyError';
    this.applied = applied;
  }
}

const quoted = (paths: readonly string[]) => paths.map((path) => `"${path}"`).join(', ');
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The temporary file of a run next to a file. The run's id, kept in its journal, tells it from a file of the user. */
const tempName = (file: string, id: string) => `${file}.fb-upgrade-${id}.tmp`;
/** The journal's own temporary file: there is no id to look up before the journal exists, so the name is reserved. */
const JOURNAL_TEMP_SUFFIX = '.fb-upgrade-tmp';

/** Virus scanners and indexers hold a file open for a moment on Windows; a rename over it then fails with these. */
const BUSY = ['EPERM', 'EACCES', 'EBUSY'];
const RENAME_ATTEMPTS = 5;

async function renameOver(from: string, to: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await rename(from, to);
    } catch (error) {
      if (attempt === RENAME_ATTEMPTS || !BUSY.includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
      await new Promise((done) => setTimeout(done, 50 * attempt));
    }
  }
}

/** Writes a file through a temporary one next to it: a failure or a kill leaves the old content, never a part. */
async function replaceFile(target: string, temporary: string, content: FileContent, mode?: number): Promise<void> {
  await mkdir(dirname(target), { recursive: true });
  const wanted = mode ?? (await stat(target).catch(() => undefined))?.mode;
  try {
    // Never an existing file: it would not be ours, or a link would be written through.
    await writeFile(temporary, content, { flag: 'wx' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') await rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
  try {
    if (wanted !== undefined) {
      try {
        await chmod(temporary, wanted & 0o7777);
      } catch {
        // The platform does not support unix modes.
      }
    }
    await renameOver(temporary, target);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}

export interface UpgradeWork {
  /** Every write and delete except the stamp's; the report included. */
  actions: readonly UpgradeAction[];
  stamp: UpgradeWrite;
  /** The text of the journal (journal.ts). */
  journal: string;
  /** The same journal marked as finished: written once the stamp is in place, in case the journal cannot be deleted. */
  finishedJournal: string;
  /** The run id in that journal; a resumed run keeps the id of the interrupted one. */
  id: string;
  /** The run whose journal is in the project now. */
  previous?: PreviousRun;
}

export interface PreviousRun {
  id: string;
  /** The files it wrote or deleted, the stamp included: it may have left a temporary file for each. */
  paths: readonly string[];
  /** Interrupted, and this run resumes it; otherwise only its journal is left. */
  unfinished: boolean;
}

/** Removes the temporary files a run left next to its files; one that cannot be removed stays. */
export async function removeTemporaries(root: string, id: string, paths: Iterable<string>): Promise<void> {
  for (const path of paths) await rm(tempName(await safeTarget(root, path), id), { force: true }).catch(() => {});
}

/** What is at `target`; a path below a file counts as missing. */
async function kindOf(target: string): Promise<'missing' | 'folder' | 'file'> {
  try {
    return (await lstat(target)).isDirectory() ? 'folder' : 'file';
  } catch (error) {
    if (MISSING.includes((error as NodeJS.ErrnoException).code ?? '')) return 'missing';
    throw error;
  }
}

/**
 * Checks every target, writes the journal, applies the actions, replaces the stamp, marks the journal as finished and
 * removes it, in this order. An error before the first change says so; a later one is an ApplyError, and the journal stays for the next
 * run. Returns whether the journal could be removed.
 */
export async function applyActions(root: string, work: UpgradeWork): Promise<boolean> {
  const { actions, stamp, journal, finishedJournal, id, previous } = work;
  const resuming = previous?.unfinished ?? false;
  const unchanged = !resuming
    ? 'Nothing was changed.'
    : `This run changed nothing; the project is still half upgraded, so keep ${JOURNAL_PATH} and run the same command again.`;
  const targets = new Map<string, string>();
  for (const { path } of [...actions, stamp]) targets.set(path, await safeTarget(root, path));
  const journalTarget = await safeTarget(root, JOURNAL_PATH);

  // A rename replaces a read-only file on Linux and macOS, and a delete removes one anywhere, so ask first.
  const readOnly: string[] = [];
  for (const [path, target] of [...targets, [JOURNAL_PATH, journalTarget] as const]) {
    if ((await kindOf(target)) !== 'file') continue;
    await access(target, constants.W_OK).catch(() => readOnly.push(path));
  }
  if (readOnly.length) {
    throw new Error(`The upgrade must change read-only files, make them writable first: ${quoted(readOnly)}. ${unchanged}`);
  }

  // The journal's temporary name is reserved; the others are ours only with the id of the interrupted run.
  const journalTemporary = `${journalTarget}${JOURNAL_TEMP_SUFFIX}`;
  const taken: string[] = [];
  if ((await kindOf(journalTemporary)) === 'folder') taken.push(`${JOURNAL_PATH}${JOURNAL_TEMP_SUFFIX}`);
  for (const [path, target] of targets) {
    const kind = await kindOf(tempName(target, id));
    if (kind === 'folder' || (kind === 'file' && !resuming)) taken.push(tempName(path, id));
  }
  if (taken.length) {
    throw new Error(`The upgrade needs these names for temporary files, move or delete them first: ${quoted(taken)}. ${unchanged}`);
  }

  try {
    await rm(journalTemporary, { force: true });
    await replaceFile(journalTarget, journalTemporary, journal);
  } catch (error) {
    throw new Error(`Could not write "${JOURNAL_PATH}": ${errorText(error)}. ${unchanged}`, { cause: error });
  }
  if (previous !== undefined) {
    await removeTemporaries(root, previous.id, new Set([...previous.paths, ...(resuming ? targets.keys() : [])]));
  }

  let applied = 0;
  for (const action of [...actions, stamp]) {
    const target = targets.get(action.path)!;
    try {
      if (action.kind === 'delete') await unlink(target);
      else await replaceFile(target, tempName(target, id), action.content, action.mode);
    } catch (error) {
      throw new ApplyError(action, error, applied);
    }
    applied++;
  }
  // The upgrade is complete: without the mark a journal that stays is judged by the stamp and the files.
  await replaceFile(journalTarget, journalTemporary, finishedJournal).catch(() => {});
  return removeJournal(root);
}

/** Deletes the journal and its temporary file; false when that fails (the upgrade itself is complete then). */
export async function removeJournal(root: string): Promise<boolean> {
  try {
    const target = await safeTarget(root, JOURNAL_PATH);
    await rm(target, { force: true });
    await rm(`${target}${JOURNAL_TEMP_SUFFIX}`, { force: true }).catch(() => {});
    return true;
  } catch {
    return false;
  }
}

export type GitState = { kind: 'none' } | { kind: 'clean' } | { kind: 'dirty'; files: string[] };

/** Whether `dir` is inside a git work tree and has uncommitted changes (including untracked files) below it. */
export async function gitState(dir: string): Promise<GitState> {
  try {
    if ((await git(dir, ['rev-parse', '--is-inside-work-tree'])) !== 'true') return { kind: 'none' };
  } catch {
    return { kind: 'none' };
  }
  const status = await git(dir, ['status', '--porcelain', '--untracked-files=all', '--', '.']);
  const files = status.split('\n').filter(Boolean);
  return files.length ? { kind: 'dirty', files } : { kind: 'clean' };
}
