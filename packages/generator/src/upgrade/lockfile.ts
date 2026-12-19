/**
 * The lockfile note of `UPGRADE.md` for a Python project (plan 9i). The generator writes no `uv.lock` / `poetry.lock`
 * (init-git and the first install write them), so the upgrade never reads, edits or deletes a lockfile; when it changes
 * a `pyproject.toml`, the report names the command that refreshes the lockfile. Pip writes no lockfile, so it gets no
 * note. Pure: no Node.js APIs.
 */
import type { ResolvedProject } from '@fb/engine';
import { pythonPackageManagerOf } from '../python/package-manager.ts';
import type { UpgradePlan, UpgradeStatus } from './plan.ts';

/** Statuses of an entry that change the file on disk, or leave a new version of it for the user to take. */
const CHANGING: readonly UpgradeStatus[] = ['updated', 'added', 'merged', 'conflict', 'side-file', 'removed'];

const isPyproject = (path: string) => path === 'pyproject.toml' || path.endsWith('/pyproject.toml');

/**
 * The lines of the note, empty when there is nothing to say: not a Python project, no `pyproject.toml` changed and the
 * lockfile tool stayed the same. `before` is the project as it was generated (its old selection), when it still
 * resolves; it tells whether the package manager changed.
 */
export function upgradeLockfileNotes(after: ResolvedProject, plan: UpgradePlan, before?: ResolvedProject): string[] {
  if (after.language !== 'python') return [];
  const pm = pythonPackageManagerOf(after);
  const old = before?.language === 'python' ? pythonPackageManagerOf(before) : undefined;
  const notes: string[] = [];
  if (old !== undefined && old.lockFile !== '' && old.lockFile !== pm.lockFile) {
    notes.push(
      `The package manager changed from ${old.title} to ${pm.title}: fb upgrade leaves \`${old.lockFile}\` as it is; ` +
        `${pm.title} does not read it, so delete it.`,
    );
  }
  if (pm.lockFile === '') return notes;
  const changed = plan.entries.filter((e) => isPyproject(e.path) && CHANGING.includes(e.status));
  if (changed.length === 0 && notes.length === 0) return notes;
  const what = changed.length ? `${changed.map((e) => `\`${e.path}\``).join(', ')} changed` : `${pm.title} is the new package manager`;
  const resolveFirst = changed.some((e) => e.status === 'conflict' || e.status === 'side-file') ? 'resolve its conflicts first, then ' : '';
  notes.push(
    `Lockfile: fb upgrade does not edit \`${pm.lockFile}\`. ${what}: ${resolveFirst}run \`${pm.lockOnly}\` to refresh ` +
      `\`${pm.lockFile}\`, then \`${pm.sync}\`, and commit \`${pm.lockFile}\` with the upgrade.`,
  );
  return notes;
}
