/**
 * Plans the upgrade of a generated project: every path of BASE (what the generator produced for the old selection)
 * and THEIRS (what it produces now) is compared with OURS (the file on disk) and gets a status and, where needed, a
 * write or delete. Pure: no Node.js APIs. Files outside BASE ∪ THEIRS are never touched.
 */
import type { FileTree } from '../generate.ts';
import { mergeLines } from './diff3.ts';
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
  /** Changed by you and by the generation in the same lines: conflict markers, or a side file for binary content. */
  | 'conflict'
  /** Changed by you, unchanged by the generation: left as is. */
  | 'kept'
  /** Deleted by you: stays deleted. */
  | 'deleted-by-you'
  /** No longer generated and unchanged by you: deleted. */
  | 'removed'
  /** No longer generated but changed by you: left as is. */
  | 'no-longer-generated'
  /** Your file differs and there is no base to merge with: left as is, the generated version written next to it. */
  | 'side-file'
  /** framework-builder.json: always rewritten. */
  | 'stamp';

export interface UpgradeEntry {
  path: string;
  status: UpgradeStatus;
  /** The `.fb-new` file written next to `path` (side-file, binary conflicts). */
  sideFile?: string;
  /** Number of conflicting regions (text conflicts). */
  conflicts?: number;
}

export type UpgradeAction =
  | { kind: 'write'; path: string; content: Content; mode?: number }
  | { kind: 'delete'; path: string };

export interface UpgradeInput {
  /** The generation of the old selection by the old generator; null when it could not be reconstructed (two-way mode). */
  base: FileTree | null;
  theirs: FileTree;
  /** Files on disk for (at least) every path of BASE ∪ THEIRS; a missing key is a missing file. */
  ours: ReadonlyMap<string, Content>;
}

export interface UpgradePlan {
  mode: 'three-way' | 'two-way';
  entries: UpgradeEntry[];
  actions: UpgradeAction[];
}

/** Statuses that leave something for the user to resolve. */
export const ATTENTION_STATUSES: readonly UpgradeStatus[] = ['conflict', 'side-file'];

export function needsAttention(plan: UpgradePlan): boolean {
  return plan.entries.some((e) => ATTENTION_STATUSES.includes(e.status));
}

const lines = (text: string) => normalizeText(text).split('\n');

export function planUpgrade(input: UpgradeInput): UpgradePlan {
  const { base, theirs, ours } = input;
  const paths = new Set<string>([...theirs.keys(), ...(base?.keys() ?? [])]);
  for (const path of paths) assertSafeTreePath(path);
  const entries: UpgradeEntry[] = [];
  const actions: UpgradeAction[] = [];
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
      write(path, o === undefined ? t.content : styled(t.content, o), t.mode);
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
      if (b === undefined) {
        entries.push({ path, status: 'side-file', sideFile: sideFile(path, t.content, t.mode) });
        continue;
      }
      if (equivalent(o, b.content)) {
        write(path, styled(t.content, o), t.mode);
        entries.push({ path, status: 'updated' });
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
  return { mode: base === null ? 'two-way' : 'three-way', entries, actions };
}
