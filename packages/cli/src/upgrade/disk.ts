import { constants } from 'node:fs';
import { access, chmod, lstat, mkdir, readFile, realpath, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve as resolvePath } from 'node:path';
import { assertSafeTreePath, JOURNAL_PATH } from '@fb/generator';
import type { FileContent, UpgradeAction, UpgradeWrite } from '@fb/generator';
import { git } from './git-source.ts';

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
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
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

/** A write or delete that failed after the changes had begun: some files may be changed, the stamp is not. */
export class ApplyError extends Error {
  constructor(action: UpgradeAction, cause: unknown) {
    super(`Could not ${action.kind} "${action.path}": ${errorText(cause)}`, { cause });
    this.name = 'ApplyError';
  }
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** One fixed name per target, so killed runs leave at most one such file and the next run removes it. */
const TEMP_SUFFIX = '.fb-tmp';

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
async function replaceFile(target: string, content: FileContent, mode?: number): Promise<void> {
  const temporary = `${target}${TEMP_SUFFIX}`;
  await mkdir(dirname(target), { recursive: true });
  const wanted = mode ?? (await stat(target).catch(() => undefined))?.mode;
  // Removed first and created anew, so a link with this name is not written through.
  await rm(temporary, { force: true });
  try {
    await writeFile(temporary, content, { flag: 'wx' });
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
  /** Paths an interrupted run may have left a temporary file for, besides those of `actions`. */
  stale?: readonly string[];
}

/**
 * Checks every target, writes the journal, applies the actions, replaces the stamp and removes the journal, in this
 * order. An error before the first change says that nothing was changed; a later one is an ApplyError, and the journal
 * stays for the next run. Returns whether the journal could be removed.
 */
export async function applyActions(root: string, work: UpgradeWork): Promise<boolean> {
  const { actions, stamp, journal, stale = [] } = work;
  const targets = new Map<UpgradeAction, string>();
  for (const action of [...actions, stamp]) targets.set(action, await safeTarget(root, action.path));
  const leftovers: string[] = [];
  for (const path of stale) leftovers.push(await safeTarget(root, path));
  const journalTarget = await safeTarget(root, JOURNAL_PATH);
  try {
    await access(targets.get(stamp)!, constants.W_OK);
  } catch (error) {
    throw new Error(`${stamp.path} is not writable (${errorText(error)}). Nothing was changed.`, { cause: error });
  }
  try {
    await replaceFile(journalTarget, journal);
  } catch (error) {
    throw new Error(`Could not write "${JOURNAL_PATH}": ${errorText(error)}. Nothing was changed.`, { cause: error });
  }

  for (const target of [...leftovers, ...targets.values()]) await rm(`${target}${TEMP_SUFFIX}`, { force: true }).catch(() => {});
  for (const action of [...actions, stamp]) {
    const target = targets.get(action)!;
    try {
      if (action.kind === 'delete') await unlink(target);
      else await replaceFile(target, action.content, action.mode);
    } catch (error) {
      throw new ApplyError(action, error);
    }
  }
  return removeJournal(root);
}

/** Deletes the journal; false when that fails (the upgrade itself is complete then). */
export async function removeJournal(root: string): Promise<boolean> {
  try {
    await rm(await safeTarget(root, JOURNAL_PATH), { force: true });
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
