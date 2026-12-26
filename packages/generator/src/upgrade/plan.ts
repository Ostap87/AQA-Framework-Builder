/**
 * Plans the upgrade of a generated project: every path of BASE (what the generator produced for the old selection)
 * and THEIRS (what it produces now) is compared with OURS (the file on disk) and gets a status and, where needed, a
 * write or delete. Pure: no Node.js APIs. Files outside BASE ∪ THEIRS are never touched.
 */
import type { FileTree } from '../generate.ts';
import { conflictMarkers, mergeLines } from './diff3.ts';
import { hasPackageLines, mergePackageLines } from './nuget-lines.ts';
import { assertSafeTreePath } from './paths.ts';
import { applyStyle, decodeText, equivalent, normalizeText, textStyle } from './text.ts';
import type { Content } from './text.ts';

export const STAMP_PATH = 'framework-builder.json';
export const SIDE_FILE_SUFFIX = '.fb-new';
/** The journal of a running upgrade (written by the CLI, plan z2b): never generated, never planned. */
export const JOURNAL_PATH = '.fb-upgrade.json';

export type UpgradeStatus =
  /** Already equal to the new generation. */
  | 'current'
  /** Unchanged by you, replaced by the new generation. */
  | 'updated'
  /** New in the generation, written. */
  | 'added'
  /** Changed by you and by the generation, merged without conflicts. */
  | 'merged'
  /**
   * Changed by you and by the generation in the same lines: conflict markers, or a side file for binary content. Also
   * a file that still has the markers of an earlier upgrade: it is left as is until you resolve them.
   */
  | 'conflict'
  /** Changed by you, unchanged by the generation: left as is. */
  | 'kept'
  /** Deleted by you: stays deleted. */
  | 'deleted-by-you'
  /** No longer generated and unchanged by you: deleted. */
  | 'removed'
  /** No longer generated but changed by you: left as is. */
  | 'no-longer-generated'
  /**
   * Your file differs and there is no base to merge with, the `.fb-new` file of an earlier upgrade is still next to
   * it, or it was changed after an interruption: left as is, the generated version written next to it.
   */
  | 'side-file'
  /** framework-builder.json: always rewritten. */
  | 'stamp';

/** Every status; a Record, so that a new one cannot be forgotten here. */
const STATUS_SET: Record<UpgradeStatus, true> = {
  current: true,
  updated: true,
  added: true,
  merged: true,
  conflict: true,
  kept: true,
  'deleted-by-you': true,
  removed: true,
  'no-longer-generated': true,
  'side-file': true,
  stamp: true,
};
export const isUpgradeStatus = (value: unknown): value is UpgradeStatus =>
  typeof value === 'string' && Object.hasOwn(STATUS_SET, value);

export interface UpgradeEntry {
  path: string;
  status: UpgradeStatus;
  /** The `.fb-new` file written next to `path` (side-file, binary conflicts, files with unresolved markers). */
  sideFile?: string;
  /** Number of conflicting regions (text conflicts). */
  conflicts?: number;
  /** The file was changed after an upgrade was interrupted, so the resumed run did not merge it. */
  changedSince?: boolean;
}

export interface UpgradeWrite {
  kind: 'write';
  path: string;
  content: Content;
  mode?: number;
}

export type UpgradeAction =
  | UpgradeWrite
  | { kind: 'delete'; path: string };

export interface UpgradeInput {
  /** The generation of the old selection by the old generator; null when it could not be reconstructed (two-way mode). */
  base: FileTree | null;
  theirs: FileTree;
  /** Files on disk for (at least) every path of BASE ∪ THEIRS; a missing key is a missing file. */
  ours: ReadonlyMap<string, Content>;
  /**
   * Paths of BASE ∪ THEIRS that have a `<path>.fb-new` file on disk, left by an earlier upgrade; none when omitted.
   * A path listed here is not merged while its file differs from THEIRS.
   */
  sideFiles?: ReadonlySet<string>;
  /** Resuming an interrupted upgrade: the paths it finished, with the entries it planned. They get no action. */
  done?: ReadonlyMap<string, UpgradeEntry>;
  /**
   * Resuming: files changed after the interruption, maybe on top of what the upgrade had written. Merging could apply a
   * change twice, so while such a file differs from THEIRS it is left alone and THEIRS is written next to it.
   */
  changedSince?: ReadonlySet<string>;
}

export interface UpgradePlan {
  mode: 'three-way' | 'two-way';
  entries: UpgradeEntry[];
  /** Every write and delete except the stamp's. */
  actions: UpgradeAction[];
  /**
   * The new framework-builder.json (null when the generation has none). Apply it last, only after every other action
   * and the report succeeded: the stamp decides the BASE of the next run, so a project that has the new stamp but not
   * all of its files would count the missing updates as your changes.
   */
  stamp: UpgradeWrite | null;
  /** `.fb-new` files of an earlier upgrade that nothing depends on any more, sorted by path: for the user to delete. */
  residue: string[];
}

/** Statuses that leave something for the user to resolve. */
export const ATTENTION_STATUSES: readonly UpgradeStatus[] = ['conflict', 'side-file'];

export function needsAttention(plan: UpgradePlan): boolean {
  return plan.entries.some((e) => ATTENTION_STATUSES.includes(e.status));
}

const lines = (text: string) => normalizeText(text).split('\n');

/**
 * The unresolved conflicts in `disk`: lines equal to an opening or a closing marker (the more frequent of the two, so
 * one forgotten line counts); 0 when `generated` has such lines itself. A rule on the text alone: a file that has such
 * a line on purpose counts too.
 */
export function unresolvedConflicts(disk: Content, generated: Content | undefined): number {
  const { open, close } = conflictMarkers();
  const count = (content: Content | undefined) => {
    const text = content === undefined ? null : decodeText(content);
    if (text === null) return 0;
    const all = lines(text);
    return Math.max(all.filter((line) => line === open).length, all.filter((line) => line === close).length);
  };
  return count(generated) > 0 ? 0 : count(disk);
}

// The new content in the style (EOL, BOM) of the file on disk, so a CRLF checkout stays CRLF.
function styled(content: Content, disk: Content): Content {
  const text = decodeText(content);
  const diskText = decodeText(disk);
  if (text === null || diskText === null) return content;
  return applyStyle(normalizeText(text), textStyle(diskText));
}

/** The write of the new framework-builder.json over the one on disk; null when the generation has none. */
export function stampWrite(theirs: FileTree, disk: Content | undefined): UpgradeWrite | null {
  const file = theirs.get(STAMP_PATH);
  if (file === undefined) return null;
  const content = disk === undefined ? file.content : styled(file.content, disk);
  return { kind: 'write', path: STAMP_PATH, content, ...(file.mode === undefined ? {} : { mode: file.mode }) };
}

export function planUpgrade(input: UpgradeInput): UpgradePlan {
  const { base, theirs, ours } = input;
  const paths = new Set<string>([...theirs.keys(), ...(base?.keys() ?? [])]);
  paths.delete(JOURNAL_PATH);
  for (const path of paths) assertSafeTreePath(path);
  const entries: UpgradeEntry[] = [];
  const actions: UpgradeAction[] = [];
  const write = (path: string, content: Content, mode?: number) =>
    actions.push({ kind: 'write', path, content, ...(mode === undefined ? {} : { mode }) });
  const sideFile = (path: string, content: Content, mode?: number) => {
    const side = `${path}${SIDE_FILE_SUFFIX}`;
    write(side, content, mode);
    return side;
  };

  for (const path of [...paths].sort()) {
    const b = base?.get(path);
    const t = theirs.get(path);
    const o = ours.get(path);

    if (path === STAMP_PATH && t !== undefined) {
      entries.push({ path, status: 'stamp' });
      continue;
    }

    const done = input.done?.get(path);
    if (done !== undefined) {
      entries.push(done);
      continue;
    }

    if (t !== undefined) {
      if (o === undefined) {
        if (b !== undefined) entries.push({ path, status: 'deleted-by-you' });
        else {
          write(path, t.content, t.mode);
          entries.push({ path, status: 'added' });
        }
        continue;
      }
      if (equivalent(o, t.content)) {
        entries.push({ path, status: 'current' });
        continue;
      }
      // A .fb-new file still there means the user has not decided yet, also when the stamp (and so BASE) has moved on.
      const changedSince = input.changedSince?.has(path) ?? false;
      const undecided = changedSince || (input.sideFiles?.has(path) ?? false);
      const why = changedSince ? { changedSince } : {};
      if (b !== undefined && !undecided && equivalent(o, b.content)) {
        write(path, styled(t.content, o), t.mode);
        entries.push({ path, status: 'updated' });
        continue;
      }
      const conflicts = unresolvedConflicts(o, t.content);
      if (conflicts > 0) {
        // Never merged again (the markers would nest). Unless the generation stayed the same, it goes next to the
        // file: the stamp moves on, so the next run could not tell what the file lacks.
        const beside = undecided || b === undefined || !equivalent(b.content, t.content);
        entries.push({ path, status: 'conflict', conflicts, ...(beside ? { sideFile: sideFile(path, t.content, t.mode) } : {}), ...why });
        continue;
      }
      if (b === undefined || undecided) {
        entries.push({ path, status: 'side-file', sideFile: sideFile(path, t.content, t.mode), ...why });
        continue;
      }
      if (equivalent(b.content, t.content)) {
        entries.push({ path, status: 'kept' });
        continue;
      }
      const [bt, tt, ot] = [decodeText(b.content), decodeText(t.content), decodeText(o)];
      if (bt === null || tt === null || ot === null) {
        entries.push({ path, status: 'conflict', sideFile: sideFile(path, t.content, t.mode) });
        continue;
      }
      const merged = (hasPackageLines(path) ? mergePackageLines : mergeLines)(lines(bt), lines(ot), lines(tt));
      write(path, applyStyle(merged.lines.join('\n'), textStyle(ot)), t.mode);
      entries.push(
        merged.conflicts === 0 ? { path, status: 'merged' } : { path, status: 'conflict', conflicts: merged.conflicts },
      );
      continue;
    }

    // Only in BASE: the new generation no longer produces it.
    if (o === undefined) continue;
    if (equivalent(o, b!.content)) {
      actions.push({ kind: 'delete', path });
      entries.push({ path, status: 'removed' });
      continue;
    }
    const conflicts = unresolvedConflicts(o, undefined);
    entries.push(conflicts > 0 ? { path, status: 'conflict', conflicts } : { path, status: 'no-longer-generated' });
  }
  const written = new Set(entries.map((e) => e.sideFile));
  const residue = [...paths]
    .filter((path) => path !== STAMP_PATH && input.sideFiles?.has(path))
    .sort()
    .map((path) => `${path}${SIDE_FILE_SUFFIX}`)
    .filter((side) => !written.has(side));
  return { mode: base === null ? 'two-way' : 'three-way', entries, actions, stamp: stampWrite(theirs, ours.get(STAMP_PATH)), residue };
}
