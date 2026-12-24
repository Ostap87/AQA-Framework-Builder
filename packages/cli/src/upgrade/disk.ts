import { randomUUID } from 'node:crypto';
import { chmod, lstat, mkdir, readFile, realpath, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve as resolvePath } from 'node:path';
import { assertSafeTreePath } from '@fb/generator';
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

/** A write or delete that failed after the changes had begun: some files are changed, the stamp is not. */
export class ApplyError extends Error {
  /** The project path that could not be written or deleted. */
  readonly path: string;

  constructor(action: UpgradeAction, cause: unknown) {
    super(`Could not ${action.kind} "${action.path}": ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
    this.name = 'ApplyError';
    this.path = action.path;
  }
}

async function setMode(target: string, mode: number | undefined): Promise<void> {
  if (mode === undefined) return;
  try {
    await chmod(target, mode);
  } catch {
    // The platform does not support unix modes.
  }
}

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

/** Replaces a file through a temporary file next to it, so a failure leaves the old content, never a part of the new. */
async function replaceFile(target: string, temporary: string, action: UpgradeWrite): Promise<void> {
  try {
    await mkdir(dirname(target), { recursive: true });
    const mode = action.mode ?? (await stat(target).catch(() => undefined))?.mode;
    await writeFile(temporary, action.content, { flag: 'wx' });
    await setMode(temporary, mode);
    await renameOver(temporary, target);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}

/**
 * Applies writes and deletes inside `root`, then `stamp`, atomically and only when everything before it succeeded.
 * Every target is checked before the first change is made; a later failure is an ApplyError.
 */
export async function applyActions(root: string, actions: readonly UpgradeAction[], stamp: UpgradeWrite | null = null): Promise<void> {
  const targets = new Map<UpgradeAction, string>();
  for (const action of actions) targets.set(action, await safeTarget(root, action.path));
  const stampTargets =
    stamp && ([await safeTarget(root, stamp.path), await safeTarget(root, `${stamp.path}.${randomUUID()}.tmp`)] as const);
  for (const action of actions) {
    const target = targets.get(action)!;
    try {
      if (action.kind === 'delete') {
        await unlink(target);
        continue;
      }
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, action.content);
      await setMode(target, action.mode);
    } catch (error) {
      throw new ApplyError(action, error);
    }
  }
  if (stamp && stampTargets) {
    try {
      await replaceFile(...stampTargets, stamp);
    } catch (error) {
      throw new ApplyError(stamp, error);
    }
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
