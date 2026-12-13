import { execFile } from 'node:child_process';
import { lstat, mkdir, mkdtemp, readdir, readFile, rm, rmdir, stat, symlink, writeFile } from 'node:fs/promises';
import { join, relative, resolve as resolvePath, sep } from 'node:path';
import { promisify } from 'node:util';
import type { FileTree } from '@fb/generator';

const run = promisify(execFile);

/** Runs git in `cwd` and returns its trimmed standard output. */
export async function git(cwd: string, args: string[], env?: Record<string, string>): Promise<string> {
  const { stdout } = await run('git', args, {
    cwd,
    maxBuffer: 64 * 1024 * 1024,
    ...(env === undefined ? {} : { env: { ...process.env, ...env } }),
  });
  return stdout.trim();
}

/** Reads every file below `dir` into a tree (paths with `/`); executable files get mode 0o755. */
export async function readTreeFromDir(dir: string): Promise<FileTree> {
  const tree: FileTree = new Map();
  const walk = async (current: string): Promise<void> => {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile()) {
        const content = new Uint8Array(await readFile(full));
        const executable = process.platform !== 'win32' && ((await stat(full)).mode & 0o111) !== 0;
        tree.set(relative(dir, full).split(sep).join('/'), executable ? { content, mode: 0o755 } : { content });
      }
    }
  };
  await walk(dir);
  return tree;
}

/** Folder of the temporary workspaces, inside the repository (git-ignored) so old sources find its node_modules. */
export const WORKSPACE_DIR = '.fb-upgrade';

/** The repository paths an old commit needs to run its own `fb generate`. */
export function sourcePaths(language: string): string[] {
  return ['packages/engine', 'packages/generator', 'packages/cli', `catalog/${language}`, `templates/${language}`];
}

/**
 * Generates `selection` with the generator, catalog and templates of `commit` of the repository at `repoRoot`.
 *
 * The commit's sources are extracted through a temporary git index (the user's index and work tree are untouched) into
 * `<repoRoot>/.fb-upgrade/<random>/`; its `@fb/*` packages are linked inside that folder and every other package is
 * found in `<repoRoot>/node_modules` by Node's lookup. Nothing links to the repository's own folders, so removing the
 * workspace afterwards cannot touch them.
 */
export async function generateAtCommit(
  repoRoot: string,
  commit: string,
  language: string,
  selection: unknown,
): Promise<FileTree> {
  const parent = join(repoRoot, WORKSPACE_DIR);
  await mkdir(parent, { recursive: true });
  const work = await mkdtemp(join(parent, 'base-'));
  try {
    const env = { GIT_INDEX_FILE: join(work, 'index') };
    for (const path of sourcePaths(language)) {
      await git(repoRoot, ['read-tree', `--prefix=${path}/`, `${commit}:${path}`], env);
    }
    const src = join(work, 'src');
    await mkdir(src);
    await git(repoRoot, ['checkout-index', '--all', `--prefix=${src.split(sep).join('/')}/`], env);
    await mkdir(join(src, 'node_modules', '@fb'), { recursive: true });
    for (const pkg of ['engine', 'generator', 'cli']) {
      await symlink(join(src, 'packages', pkg), join(src, 'node_modules', '@fb', pkg), 'junction');
    }
    const selectionFile = join(work, 'selection.json');
    await writeFile(selectionFile, JSON.stringify(selection));
    const out = join(work, 'out');
    await run(
      process.execPath,
      [
        join(src, 'packages', 'cli', 'src', 'main.ts'),
        'generate',
        '--selection',
        selectionFile,
        '--out',
        out,
        '--catalog',
        join(src, 'catalog', language),
        '--templates',
        join(src, 'templates', language),
      ],
      { cwd: work, maxBuffer: 64 * 1024 * 1024 },
    );
    const [project] = await readdir(out);
    if (project === undefined) throw new Error(`git commit ${commit} generated nothing.`);
    return await readTreeFromDir(join(out, project));
  } finally {
    await removeWorkspace(work, parent);
  }
}

/** Removes a workspace (links first, so a removal can never follow them) and the parent folder once it is empty. */
export async function removeWorkspace(work: string, parent: string): Promise<void> {
  const target = resolvePath(work);
  if (!target.startsWith(resolvePath(parent) + sep)) throw new Error(`Refusing to remove "${work}".`);
  const links = join(target, 'src', 'node_modules', '@fb');
  for (const pkg of ['engine', 'generator', 'cli']) {
    const link = join(links, pkg);
    try {
      if ((await lstat(link)).isSymbolicLink()) await rm(link);
      else await rmdir(link);
    } catch {
      // Not created.
    }
  }
  await rm(target, { recursive: true, force: true, maxRetries: 3 });
  try {
    await rmdir(parent);
  } catch {
    // Another workspace is still in use.
  }
}
