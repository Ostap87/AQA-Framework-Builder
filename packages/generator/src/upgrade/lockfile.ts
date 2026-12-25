/**
 * The lockfile note of `UPGRADE.md` for a Python project (plan 9i). The generator writes no `uv.lock` / `poetry.lock`
 * (init-git and the first install write them), so the upgrade never edits or deletes a lockfile (it only asks whether
 * the old one exists after a package-manager change); when it changes a `pyproject.toml`, the report names the command
 * that refreshes the lockfile. Pip writes no lockfile, so it gets no note. Pure: no Node.js APIs.
 */
import type { ResolvedProject } from '@fb/engine';
import { pythonPackageManagerOf } from '../python/package-manager.ts';
import type { UpgradePlan, UpgradeStatus } from './plan.ts';

/** Statuses of an entry whose file the upgrade wrote or deleted on disk. */
const ON_DISK: readonly UpgradeStatus[] = ['updated', 'added', 'merged', 'removed'];

const isPyproject = (path: string) => path === 'pyproject.toml' || path.endsWith('/pyproject.toml');
const quoted = (paths: string[]) => paths.map((p) => `\`${p}\``).join(', ');

export interface LockfileNoteOptions {
  /** The project as it was generated (its old selection), when it still resolves: tells whether the package manager changed. */
  before?: ResolvedProject;
  /** Whether a file exists in the project; without it every lockfile counts as present. */
  hasFile?: (path: string) => boolean;
}

/**
 * The lines of the note, empty when there is nothing to say: not a Python project, no `pyproject.toml` changed or got a
 * new version next to it, and the lockfile tool stayed the same. A `pyproject.toml` "changed" only when the upgrade
 * wrote it (updated, added, merged, removed, or this run wrote conflict markers); one with the markers of an earlier
 * run "has unresolved conflicts"; a `.fb-new` file (no merge base, or a binary conflict) leaves it as it was, so the
 * note says where the new version is instead.
 */
export function upgradeLockfileNotes(after: ResolvedProject, plan: UpgradePlan, options: LockfileNoteOptions = {}): string[] {
  if (after.language !== 'python') return [];
  const pm = pythonPackageManagerOf(after);
  const old = options.before?.language === 'python' ? pythonPackageManagerOf(options.before) : undefined;
  const switched = old !== undefined && old.lockFile !== pm.lockFile;
  const notes: string[] = [];
  if (switched && old.lockFile !== '' && (options.hasFile?.(old.lockFile) ?? true)) {
    notes.push(
      `The package manager changed from ${old.title} to ${pm.title}: fb upgrade leaves \`${old.lockFile}\` as it is; ` +
        `${pm.title} does not read it, so delete it.`,
    );
  }
  if (pm.lockFile === '') return notes;
  const pyprojects = plan.entries.filter((e) => isPyproject(e.path));
  const conflicted = pyprojects.filter((e) => e.status === 'conflict' && e.conflicts);
  const marked = conflicted.filter((e) => plan.actions.some((a) => a.path === e.path));
  const written = pyprojects.filter((e) => ON_DISK.includes(e.status) || marked.includes(e));
  const unresolved = conflicted.filter((e) => !marked.includes(e));
  const beside = pyprojects.filter((e) => e.sideFile !== undefined && (e.status === 'side-file' || e.status === 'conflict'));
  if (written.length === 0 && unresolved.length === 0 && beside.length === 0 && !switched) return notes;

  const what: string[] = [];
  if (written.length) what.push(`${quoted(written.map((e) => e.path))} changed`);
  if (unresolved.length) what.push(`${quoted(unresolved.map((e) => e.path))} ${unresolved.length === 1 ? 'has' : 'have'} unresolved conflicts`);
  if (beside.length) {
    what.push(`the new version of ${quoted(beside.map((e) => e.path))} is in ${quoted(beside.map((e) => e.sideFile!))}`);
  }
  if (what.length === 0) what.push(`${pm.title} is the new package manager`);
  const first: string[] = [];
  if (conflicted.length) first.push(`resolve the conflicts in ${quoted(conflicted.map((e) => e.path))}`);
  if (beside.length) first.push(`take the changes you want from ${quoted(beside.map((e) => e.sideFile!))}`);
  const sentence = what.join('; ');
  notes.push(
    `Lockfile: fb upgrade does not edit \`${pm.lockFile}\`. ${sentence[0]!.toUpperCase()}${sentence.slice(1)}: ` +
      `${first.length ? `${first.join(' and ')} first, then ` : ''}run \`${pm.lockOnly}\` to refresh \`${pm.lockFile}\`, ` +
      `then \`${pm.sync}\`, and commit \`${pm.lockFile}\` with the upgrade.`,
  );
  return notes;
}