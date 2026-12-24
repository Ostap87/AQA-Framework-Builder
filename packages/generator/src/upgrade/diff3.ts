/**
 * Line diff (Myers, "An O(ND) Difference Algorithm and Its Variations", 1986) and a diff3 merge in the style of
 * `git merge-file` / GNU `diff3 -m`. Pure: no Node.js APIs, so the browser can use it too (plan 8b).
 */

/** Edit distances above this make the diff a single replacement hunk (a conflict in a merge, never a wrong merge). */
export const MAX_EDIT_DISTANCE = 2000;

/** A run of equal lines: `a[aStart + k] === b[bStart + k]` for `k < length`. */
interface Match {
  aStart: number;
  bStart: number;
  length: number;
}

/** A difference: `a[aStart, aStart + aLength)` is replaced by `b[bStart, bStart + bLength)`. */
export interface Hunk {
  aStart: number;
  aLength: number;
  bStart: number;
  bLength: number;
}

function toIds(a: readonly string[], b: readonly string[]): [Int32Array, Int32Array] {
  const ids = new Map<string, number>();
  const id = (line: string) => {
    let v = ids.get(line);
    if (v === undefined) {
      v = ids.size;
      ids.set(line, v);
    }
    return v;
  };
  return [Int32Array.from(a, id), Int32Array.from(b, id)];
}

/**
 * Matches between `a[aLo, aHi)` and `b[bLo, bHi)` by Myers' greedy algorithm, or null when the edit distance exceeds
 * MAX_EDIT_DISTANCE. Only the band of V touched at step d (2d + 3 entries) is kept per step for the backtrack.
 */
function myers(a: Int32Array, b: Int32Array, aLo: number, aHi: number, bLo: number, bHi: number): Match[] | null {
  const n = aHi - aLo;
  const m = bHi - bLo;
  const max = Math.min(n + m, MAX_EDIT_DISTANCE);
  const offset = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  let found = -1;
  for (let d = 0; d <= max && found < 0; d++) {
    trace.push(v.slice(offset - d - 1, offset + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x: number;
      if (k === -d || (k !== d && v[offset + k - 1]! < v[offset + k + 1]!)) x = v[offset + k + 1]!;
      else x = v[offset + k - 1]! + 1;
      let y = x - k;
      while (x < n && y < m && a[aLo + x] === b[bLo + y]) {
        x++;
        y++;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        found = d;
        break;
      }
    }
  }
  if (found < 0) return null;
  const matches: Match[] = [];
  let x = n;
  let y = m;
  for (let d = found; d > 0; d--) {
    const band = trace[d]!;
    const at = (k: number) => band[k + d + 1]!;
    const k = x - y;
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
    const prevK = down ? k + 1 : k - 1;
    const prevX = at(prevK);
    const startX = down ? prevX : prevX + 1;
    const startY = startX - k;
    if (x > startX) matches.push({ aStart: aLo + startX, bStart: bLo + startY, length: x - startX });
    x = prevX;
    y = prevX - prevK;
  }
  if (x > 0) matches.push({ aStart: aLo, bStart: bLo, length: x });
  return matches.reverse();
}

/** The differences turning `a` into `b`, in order. */
export function diffLines(a: readonly string[], b: readonly string[]): Hunk[] {
  const [ia, ib] = toIds(a, b);
  let lo = 0;
  while (lo < ia.length && lo < ib.length && ia[lo] === ib[lo]) lo++;
  let aHi = ia.length;
  let bHi = ib.length;
  while (aHi > lo && bHi > lo && ia[aHi - 1] === ib[bHi - 1]) {
    aHi--;
    bHi--;
  }
  const matches: Match[] = [];
  if (lo > 0) matches.push({ aStart: 0, bStart: 0, length: lo });
  matches.push(...(myers(ia, ib, lo, aHi, lo, bHi) ?? []));
  if (aHi < ia.length) matches.push({ aStart: aHi, bStart: bHi, length: ia.length - aHi });
  matches.push({ aStart: ia.length, bStart: ib.length, length: 0 });
  const hunks: Hunk[] = [];
  let ai = 0;
  let bi = 0;
  for (const match of matches) {
    if (match.aStart > ai || match.bStart > bi) {
      hunks.push({ aStart: ai, aLength: match.aStart - ai, bStart: bi, bLength: match.bStart - bi });
    }
    ai = match.aStart + match.length;
    bi = match.bStart + match.length;
  }
  return hunks;
}

export interface MergeLabels {
  ours: string;
  theirs: string;
}

export const DEFAULT_LABELS: MergeLabels = { ours: 'yours', theirs: 'generated' };

/** The three lines the merge writes around a conflict. */
export const conflictMarkers = (labels: MergeLabels = DEFAULT_LABELS) => ({
  open: `<<<<<<< ${labels.ours}`,
  separator: '=======',
  close: `>>>>>>> ${labels.theirs}`,
});

export interface MergeResult {
  /** Merged lines; conflicting regions are wrapped in markers. */
  lines: string[];
  conflicts: number;
}

interface SideHunk extends Hunk {
  side: 'ours' | 'theirs';
}

const same = (x: readonly string[], y: readonly string[]) => x.length === y.length && x.every((line, i) => line === y[i]);

/**
 * Three-way merge of line arrays: `base` is the common ancestor, `ours` and `theirs` its two descendants. A region
 * changed on one side only takes that side; changed identically on both sides it is taken once; otherwise (including
 * changes touching adjacent lines, as git does) it is a conflict wrapped in `<<<<<<<` / `=======` / `>>>>>>>` lines.
 *
 * When `ours` already is such a merge (an upgrade that stopped half-way is run again), it is returned as it is. The
 * plain merge does not guarantee that: with repeated lines the diff `base` -> `ours` may align them differently from
 * `base` -> `theirs`, and the same change would be applied twice or conflict with itself. So the changes of `theirs`
 * are taken out of `ours` first; if that is clean and merging them back gives exactly `ours`, nothing is left to merge.
 */
export function mergeLines(
  base: readonly string[],
  ours: readonly string[],
  theirs: readonly string[],
  labels: MergeLabels = DEFAULT_LABELS,
): MergeResult {
  const merged = mergeOnce(base, ours, theirs, labels);
  if (merged.conflicts === 0 && same(merged.lines, ours)) return merged;
  const without = mergeOnce(theirs, ours, base, labels);
  if (without.conflicts > 0) return merged;
  const again = mergeOnce(base, without.lines, theirs, labels);
  return again.conflicts === 0 && same(again.lines, ours) ? again : merged;
}

function mergeOnce(
  base: readonly string[],
  ours: readonly string[],
  theirs: readonly string[],
  labels: MergeLabels,
): MergeResult {
  const markers = conflictMarkers(labels);
  const hunks: SideHunk[] = [
    ...diffLines(base, ours).map((h) => ({ ...h, side: 'ours' as const })),
    ...diffLines(base, theirs).map((h) => ({ ...h, side: 'theirs' as const })),
  ].sort((x, y) => x.aStart - y.aStart || (x.side === 'ours' ? -1 : 1));

  const out: string[] = [];
  let conflicts = 0;
  let baseIndex = 0;
  let i = 0;
  while (i < hunks.length) {
    const first = hunks[i]!;
    const regionStart = first.aStart;
    let regionEnd = first.aStart + first.aLength;
    const region: SideHunk[] = [first];
    i++;
    while (i < hunks.length && hunks[i]!.aStart <= regionEnd) {
      const next = hunks[i]!;
      region.push(next);
      regionEnd = Math.max(regionEnd, next.aStart + next.aLength);
      i++;
    }
    for (let k = baseIndex; k < regionStart; k++) out.push(base[k]!);
    baseIndex = regionEnd;

    // A side's version of the region: its hunks plus the unchanged base lines around them inside the region.
    const sideLines = (side: 'ours' | 'theirs', lines: readonly string[]): string[] | null => {
      const own = region.filter((h) => h.side === side);
      if (own.length === 0) return null;
      const head = own[0]!;
      const tail = own[own.length - 1]!;
      const start = head.bStart - (head.aStart - regionStart);
      const end = tail.bStart + tail.bLength + (regionEnd - (tail.aStart + tail.aLength));
      return lines.slice(start, end);
    };
    const mine = sideLines('ours', ours);
    const generated = sideLines('theirs', theirs);
    if (mine === null) out.push(...generated!);
    else if (generated === null || same(mine, generated)) out.push(...mine);
    else {
      conflicts++;
      out.push(markers.open, ...mine, markers.separator, ...generated, markers.close);
    }
  }
  for (let k = baseIndex; k < base.length; k++) out.push(base[k]!);
  return { lines: out, conflicts };
}
