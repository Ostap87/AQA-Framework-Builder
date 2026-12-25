import { execFileSync } from 'node:child_process';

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
