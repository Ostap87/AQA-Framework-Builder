/**
 * Plans the upgrade of a generated project: every path of BASE (what the generator produced for the old selection)
 * and THEIRS (what it produces now) is compared with OURS (the file on disk) and gets a status and, where needed, a
 * write or delete. Pure: no Node.js APIs. Files outside BASE ∪ THEIRS are never touched.
 */
import type { FileTree } from '../generate.ts';
import { conflictMarkers, mergeLines } from './diff3.ts';
import { assertSafeTreePath } from './paths.ts';
import { applyStyle, decodeText, equivalent, normalizeText, textStyle } from './text.ts';
import type { Content } from './text.ts';

export const STAMP_PATH = 'framework-builder.json';
export const SIDE_FILE_SUFFIX = '.fb-new';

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
   * Your file differs and there is no base to merge with, or the `.fb-new` file of an earlier upgrade is still next to
   * it: left as is, the generated version written next to it.
   */
  | 'side-file'
  /** framework-builder.json: always rewritten. */
  | 'stamp';

export interface UpgradeEntry {
  path: string;
  status: UpgradeStatus;
  /** The `.fb-new` file written next to `path` (side-file, binary conflicts, a generation newer than unresolved markers). */
  sideFile?: string;
  /** Number of conflicting regions (text conflicts). */
  conflicts?: number;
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
  /** Paths of BASE ∪ THEIRS that have a `<path>.fb-new` file on disk, left by an earlier upgrade; none when omitted. */
  sideFiles?: ReadonlySet<string>;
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

/** The unresolved conflicts of an earlier merge in `disk`: 0 unless it has both marker lines and `generated` has not. */
function unresolvedConflicts(disk: readonly string[], generated: readonly string[]): number {
  const { open, close } = conflictMarkers();
  const marked = (text: readonly string[]) => text.includes(open) && text.includes(close);
  return marked(disk) && !marked(generated) ? disk.filter((line) => line === open).length : 0;
}

/** Whether the generated side of the conflicts in `disk` already has every change from `base` to `generated`. */
function hasGeneration(disk: readonly string[], base: readonly string[], generated: readonly string[]): boolean {
  const { open, separator, close } = conflictMarkers();
  const taken: string[] = [];
  let inside: 'none' | 'yours' | 'generated' = 'none';
  for (const line of disk) {
    if (inside === 'none' && line === open) inside = 'yours';
    else if (inside === 'yours' && line === separator) inside = 'generated';
    else if (inside === 'generated' && line === close) inside = 'none';
    else if (inside !== 'yours') taken.push(line);
  }
  const merged = mergeLines(base, taken, generated);
  return merged.conflicts === 0 && merged.lines.join('\n') === taken.join('\n');
}

export function planUpgrade(input: UpgradeInput): UpgradePlan {
  const { base, theirs, ours } = input;
  const paths = new Set<string>([...theirs.keys(), ...(base?.keys() ?? [])]);
  for (const path of paths) assertSafeTreePath(path);
  const entries: UpgradeEntry[] = [];
  const actions: UpgradeAction[] = [];
  let stamp: UpgradeWrite | null = null;
  const write = (path: string, content: Content, mode?: number) =>
    actions.push({ kind: 'write', path, content, ...(mode === undefined ? {} : { mode }) });
  // The new content in the style (EOL, BOM) of the file on disk, so a CRLF checkout stays CRLF.
  const styled = (content: Content, disk: Content): Content => {
    const text = decodeText(content);
    const diskText = decodeText(disk);
    if (text === null || diskText === null) return content;
    return applyStyle(normalizeText(text), textStyle(diskText));
  };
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
      const content = o === undefined ? t.content : styled(t.content, o);
      stamp = { kind: 'write', path, content, ...(t.mode === undefined ? {} : { mode: t.mode }) };
      entries.push({ path, status: 'stamp' });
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
      if (b === undefined || input.sideFiles?.has(path)) {
        entries.push({ path, status: 'side-file', sideFile: sideFile(path, t.content, t.mode) });
        continue;
      }
      if (equivalent(o, b.content)) {
        write(path, styled(t.content, o), t.mode);
        entries.push({ path, status: 'updated' });
        continue;
      }
      const [bt, tt, ot] = [decodeText(b.content), decodeText(t.content), decodeText(o)];
      const conflicts = ot === null || tt === null ? 0 : unresolvedConflicts(lines(ot), lines(tt));
      if (conflicts > 0) {
        // Never merged again (the markers would nest). A generation newer than the markers goes next to the file:
        // the stamp moves on, so the next run could not tell that the file lacks it.
        const known = equivalent(b.content, t.content) || (bt !== null && hasGeneration(lines(ot!), lines(bt), lines(tt!)));
        entries.push({ path, status: 'conflict', conflicts, ...(known ? {} : { sideFile: sideFile(path, t.content, t.mode) }) });
        continue;
      }
      if (equivalent(b.content, t.content)) {
        entries.push({ path, status: 'kept' });
        continue;
      }
      if (bt === null || tt === null || ot === null) {
        entries.push({ path, status: 'conflict', sideFile: sideFile(path, t.content, t.mode) });
        continue;
      }
      const merged = mergeLines(lines(bt), lines(ot), lines(tt));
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
    } else entries.push({ path, status: 'no-longer-generated' });
  }
  const written = new Set(entries.map((e) => e.sideFile));
  const residue = [...paths]
    .filter((path) => path !== STAMP_PATH && input.sideFiles?.has(path))
    .sort()
    .map((path) => `${path}${SIDE_FILE_SUFFIX}`)
    .filter((side) => !written.has(side));
  return { mode: base === null ? 'two-way' : 'three-way', entries, actions, stamp, residue };
}
