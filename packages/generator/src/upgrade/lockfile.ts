/**
 * The lockfile note of `UPGRADE.md` for a Python (plan 9i) or C# project (plan 10i).
 *
 * Python: the generator writes no `uv.lock` / `poetry.lock` (init-git and the first install write them), so the upgrade never edits or deletes a lockfile (it only asks whether
 * the old one exists after a package-manager change); when it changes a `pyproject.toml`, the report names the command
 * that refreshes the lockfile. Pip writes no lockfile, so it gets no note.
 *
 * C#: the generated projects have no NuGet lock files (Central Package Management pins the direct packages); a team
 * that switches `RestorePackagesWithLockFile` on gets one next to every project file. They are the team's files, so the
 * upgrade leaves them alone too, and the note names those that no longer match. Pure: no Node.js APIs.
 */
import type { Language, ResolvedProject } from '@fb/engine';
import { pythonPackageManagerOf } from '../python/package-manager.ts';
import type { UpgradeEntry, UpgradePlan, UpgradeStatus } from './plan.ts';

/** Statuses of an entry whose file the upgrade wrote or deleted on disk. */
const ON_DISK: readonly UpgradeStatus[] = ['updated', 'added', 'merged', 'removed'];

const isPyproject = (path: string) => path === 'pyproject.toml' || path.endsWith('/pyproject.toml');
const quoted = (paths: string[]) => paths.map((p) => `\`${p}\``).join(', ');

export interface LockfileNoteOptions {
  /** The project as it was generated (its old selection), when it still resolves: tells whether the package manager changed. */
  before?: ResolvedProject;
  /** Whether a file exists in the project; without it every lockfile counts as present. */
  hasFile?: (path: string) => boolean;
  /** The files of the project that {@link lockFilesOf} names (paths with `/`), for a language that has such a pattern. */
  lockFiles?: readonly string[];
}

/**
 * The names of the lock files that may be anywhere in a project of `language`, which the caller looks for; undefined
 * when there is nothing to look for. NuGet: `packages.lock.json` or `packages.<project>.lock.json`
 * (https://learn.microsoft.com/nuget/consume-packages/package-references-in-project-files).
 */
export const lockFilesOf = (language: Language): RegExp | undefined =>
  language === 'csharp' ? /^packages(\..+)?\.lock\.json$/i : undefined;

/** The files that decide which packages a restore resolves: every version, reference and shared MSBuild property. */
const isNuGetInput = (path: string) => /(^|\/)Directory\.(Packages|Build)\.props$|(^|\/)Directory\.Build\.targets$|\.csproj$/i.test(path);

/**
 * The lines of the note, empty when there is nothing to say: not a Python project, no `pyproject.toml` changed or got a
 * new version next to it, and the lockfile tool stayed the same. A `pyproject.toml` "changed" only when the upgrade
 * wrote it (updated, added, merged, removed, or this run wrote conflict markers); one with the markers of an earlier
 * run "has unresolved conflicts"; a `.fb-new` file (no merge base, or a binary conflict) leaves it as it was, so the
 * note says where the new version is instead.
 */
export function upgradeLockfileNotes(after: ResolvedProject, plan: UpgradePlan, options: LockfileNoteOptions = {}): string[] {
  if (after.language === 'csharp') return nugetLockNotes(plan, options.lockFiles ?? []);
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
  const { what, first } = changesOf(plan, isPyproject);
  if (what.length === 0) {
    if (!switched) return notes;
    what.push(`${pm.title} is the new package manager`);
  }
  notes.push(
    `Lockfile: fb upgrade does not edit \`${pm.lockFile}\`. ${sentence(what)}: ` +
      `${first}run \`${pm.lockOnly}\` to refresh \`${pm.lockFile}\`, ` +
      `then \`${pm.sync}\`, and commit \`${pm.lockFile}\` with the upgrade.`,
  );
  return notes;
}

/** What the upgrade did to the files `matches` picks, and what to do with them before anything else (`… first, then `). */
function changesOf(plan: UpgradePlan, matches: (path: string) => boolean): { what: string[]; first: string } {
  const entries = plan.entries.filter((e) => matches(e.path));
  const paths = (list: UpgradeEntry[]) => quoted(list.map((e) => e.path));
  const sides = (list: UpgradeEntry[]) => quoted(list.map((e) => e.sideFile!));
  const conflicted = entries.filter((e) => e.status === 'conflict' && e.conflicts);
  const marked = conflicted.filter((e) => plan.actions.some((a) => a.path === e.path));
  const written = entries.filter((e) => ON_DISK.includes(e.status) || marked.includes(e));
  const unresolved = conflicted.filter((e) => !marked.includes(e));
  const beside = entries.filter((e) => e.sideFile !== undefined && (e.status === 'side-file' || e.status === 'conflict'));
  const what: string[] = [];
  if (written.length) what.push(`${paths(written)} changed`);
  if (unresolved.length) what.push(`${paths(unresolved)} ${unresolved.length === 1 ? 'has' : 'have'} unresolved conflicts`);
  if (beside.length) what.push(`the new version of ${paths(beside)} is in ${sides(beside)}`);
  const first: string[] = [];
  if (conflicted.length) first.push(`resolve the conflicts in ${paths(conflicted)}`);
  if (beside.length) first.push(`take the changes you want from ${sides(beside)}`);
  return { what, first: first.length ? `${first.join(' and ')} first, then ` : '' };
}

const sentence = (parts: string[]): string => {
  const text = parts.join('; ');
  return `${text[0]!.toUpperCase()}${text.slice(1)}`;
};

/** The note of a C# project; none without a lock file, or when nothing a restore reads has changed. */
function nugetLockNotes(plan: UpgradePlan, lockFiles: readonly string[]): string[] {
  if (lockFiles.length === 0) return [];
  const { what, first } = changesOf(plan, isNuGetInput);
  if (what.length === 0) return [];
  const them = lockFiles.length === 1 ? 'it' : 'them';
  return [
    `Lockfile: fb upgrade does not edit ${quoted([...lockFiles])}. ${sentence(what)}: ` +
      `${first}run \`dotnet restore --force-evaluate\` in the project folder to refresh ${them}, then \`dotnet build\`, ` +
      `and commit ${them} with the upgrade. Until then a restore in locked mode (\`dotnet restore --locked-mode\`) may fail with NU1004.`,
  ];
}
