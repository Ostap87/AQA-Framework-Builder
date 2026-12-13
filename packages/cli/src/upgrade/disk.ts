import { chmod, lstat, mkdir, readFile, realpath, unlink, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve as resolvePath } from 'node:path';
import { assertSafeTreePath } from '@fb/generator';
import type { FileContent, UpgradeAction } from '@fb/generator';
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

/** Applies writes and deletes inside `root`; every target is checked before the first change is made. */
export async function applyActions(root: string, actions: readonly UpgradeAction[]): Promise<void> {
  const targets = new Map<UpgradeAction, string>();
  for (const action of actions) targets.set(action, await safeTarget(root, action.path));
  for (const action of actions) {
    const target = targets.get(action)!;
    if (action.kind === 'delete') {
      await unlink(target);
      continue;
    }
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, action.content);
    if (action.mode !== undefined) {
      try {
        await chmod(target, action.mode);
      } catch {
        // The platform does not support unix modes.
      }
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
