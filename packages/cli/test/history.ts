import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, lstatSync, realpathSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * Whether this checkout has `commit`. The tests that rebuild a project from an old commit are skipped without it, e.g. in
 * a shallow clone; on CI a missing commit is an error, because there the skipped tests went unnoticed (W5).
 */
export function hasCommit(repo: string, commit: string, ci = Boolean(process.env['CI'])): boolean {
  try {
    execFileSync('git', ['cat-file', '-e', `${commit}^{commit}`], { cwd: repo, stdio: 'pipe' });
    return true;
  } catch {
    if (ci) throw new Error(`commit ${commit} is not in this checkout: check out the whole history (fetch-depth: 0)`);
    return false;
  }
}

/**
 * An empty git repository at `dir` with the HEAD of `repo`, which borrows its objects (alternates) and node_modules (a
 * link). Old commits are rebuilt in `<repository>/.fb-upgrade`; test files run in parallel, and upgrade-command.test.ts
 * checks that the folder of this repository is gone after its own rebuild, so every other file rebuilds, or looks for
 * a commit to rebuild, in a repository of its own (integration QA QI-1). Call `unlink` before removing `dir`: the
 * removal can then never reach node_modules.
 */
export function isolatedRepository(repo: string, dir: string): { dir: string; unlink: () => void } {
  const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
  git(repo, 'init', '-q', dir);
  writeFileSync(join(dir, '.git', 'objects', 'info', 'alternates'), `${resolve(repo, git(repo, 'rev-parse', '--git-path', 'objects'))}\n`);
  // Where a shallow clone ends: without it git looks for the parents the clone does not have.
  const shallow = resolve(repo, git(repo, 'rev-parse', '--git-path', 'shallow'));
  if (existsSync(shallow)) copyFileSync(shallow, join(dir, '.git', 'shallow'));
  git(dir, 'update-ref', 'HEAD', git(repo, 'rev-parse', 'HEAD'));
  const link = join(dir, 'node_modules');
  symlinkSync(join(repo, 'node_modules'), link, 'junction');
  return {
    // The path git reports: the temporary folder of Windows may be a short name (USER~1), and `fb upgrade` compares them.
    dir: realpathSync.native(dir),
    unlink: () => {
      if (lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) unlinkSync(link);
    },
  };
}
