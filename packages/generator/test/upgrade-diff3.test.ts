import { describe, expect, it } from 'vitest';
import { diffLines, mergeLines } from '../src/upgrade/diff3.ts';
import type { Hunk } from '../src/upgrade/diff3.ts';

/** Deterministic pseudo-random numbers (mulberry32). */
function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function applyHunks(a: string[], b: string[], hunks: Hunk[]): string[] {
  const out: string[] = [];
  let i = 0;
  for (const h of hunks) {
    out.push(...a.slice(i, h.aStart), ...b.slice(h.bStart, h.bStart + h.bLength));
    i = h.aStart + h.aLength;
  }
  return [...out, ...a.slice(i)];
}

function lcsLength(a: string[], b: string[]): number {
  const dp = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i]![j] = a[i - 1] === b[j - 1] ? dp[i - 1]![j - 1]! + 1 : Math.max(dp[i - 1]![j]!, dp[i]![j - 1]!);
    }
  }
  return dp[a.length]![b.length]!;
}

const L = (s: string) => (s === '' ? [] : s.split(''));

describe('diffLines (plan 8a)', () => {
  it('finds no hunks for equal input and one hunk per change', () => {
    expect(diffLines(L('abc'), L('abc'))).toEqual([]);
    expect(diffLines(L('abc'), L('axc'))).toEqual([{ aStart: 1, aLength: 1, bStart: 1, bLength: 1 }]);
    expect(diffLines(L(''), L('ab'))).toEqual([{ aStart: 0, aLength: 0, bStart: 0, bLength: 2 }]);
    expect(diffLines(L('ab'), L(''))).toEqual([{ aStart: 0, aLength: 2, bStart: 0, bLength: 0 }]);
  });

  it('produces minimal diffs that turn a into b (random inputs)', () => {
    const random = rng(42);
    for (let round = 0; round < 400; round++) {
      const gen = () => Array.from({ length: Math.floor(random() * 14) }, () => 'abcd'[Math.floor(random() * 4)]!);
      const a = gen();
      const b = gen();
      const hunks = diffLines(a, b);
      expect(applyHunks(a, b, hunks)).toEqual(b);
      const changed = hunks.reduce((sum, h) => sum + h.aLength + h.bLength, 0);
      expect(changed).toBe(a.length + b.length - 2 * lcsLength(a, b));
    }
  });

  it('degrades to one replacement beyond the edit-distance cap instead of failing', () => {
    const a = Array.from({ length: 1500 }, (_, i) => `a${i}`);
    const b = Array.from({ length: 1500 }, (_, i) => `b${i}`);
    const hunks = diffLines(a, b);
    expect(applyHunks(a, b, hunks)).toEqual(b);
  });
});

describe('mergeLines (plan 8a)', () => {
  const merge = (base: string, ours: string, theirs: string) => {
    const result = mergeLines(base.split('\n'), ours.split('\n'), theirs.split('\n'));
    return { text: result.lines.join('\n'), conflicts: result.conflicts };
  };

  it('takes the changed side, or an identical change once', () => {
    expect(merge('a\nb\nc', 'a\nB\nc', 'a\nb\nc')).toEqual({ text: 'a\nB\nc', conflicts: 0 });
    expect(merge('a\nb\nc', 'a\nb\nc', 'a\nb\nC')).toEqual({ text: 'a\nb\nC', conflicts: 0 });
    expect(merge('a\nb\nc', 'a\nX\nc', 'a\nX\nc')).toEqual({ text: 'a\nX\nc', conflicts: 0 });
  });

  it('combines changes in different places', () => {
    const base = 'one\ntwo\nthree\nfour\nfive\nsix';
    expect(merge(base, 'ONE\ntwo\nthree\nfour\nfive\nsix', 'one\ntwo\nthree\nfour\nfive\nSIX\nseven')).toEqual({
      text: 'ONE\ntwo\nthree\nfour\nfive\nSIX\nseven',
      conflicts: 0,
    });
  });

  it('marks a conflict when both sides change the same lines', () => {
    expect(merge('a\nb\nc', 'a\nmine\nc', 'a\ntheirs\nc')).toEqual({
      text: 'a\n<<<<<<< yours\nmine\n=======\ntheirs\n>>>>>>> generated\nc',
      conflicts: 1,
    });
  });

  it('treats changes of adjacent lines and insertions at the same place as conflicts, as git does', () => {
    expect(merge('a\nb\nc\nd', 'a\nB\nc\nd', 'a\nb\nC\nd').conflicts).toBe(1);
    expect(merge('a\nb', 'a\nx\nb', 'a\ny\nb').conflicts).toBe(1);
    expect(merge('a\nb', 'a\nx\nb', 'a\nx\nb')).toEqual({ text: 'a\nx\nb', conflicts: 0 });
  });

  it('merges deletions on one side with edits elsewhere', () => {
    expect(merge('a\nb\nc\nd\ne', 'a\nc\nd\ne', 'a\nb\nc\nd\nE')).toEqual({ text: 'a\nc\nd\nE', conflicts: 0 });
  });

  it('applies non-overlapping random edits of both sides exactly (seeded fuzz)', () => {
    const random = rng(8);
    for (let round = 0; round < 300; round++) {
      const n = 5 + Math.floor(random() * 40);
      const base = Array.from({ length: n }, (_, i) => `line ${i}`);
      const owner: ('ours' | 'theirs' | null)[] = new Array(n).fill(null);
      for (let i = 0; i < n; i++) {
        if (random() < 0.3) {
          const side = random() < 0.5 ? 'ours' : 'theirs';
          // Edits of the other side stay at least three lines away, so the changes never touch.
          const clash = [-3, -2, -1, 1, 2, 3].some((d) => owner[i + d] !== undefined && owner[i + d] !== null && owner[i + d] !== side);
          if (!clash) owner[i] = side;
        }
      }
      const edit = new Map<number, string[]>();
      for (let i = 0; i < n; i++) {
        if (owner[i] === null) continue;
        const kind = Math.floor(random() * 3);
        edit.set(i, kind === 0 ? [`${owner[i]} ${round}.${i}`] : kind === 1 ? [] : [`${owner[i]} new ${round}.${i}`, base[i]!]);
      }
      const build = (side: 'ours' | 'theirs' | 'both') =>
        base.flatMap((line, i) => (owner[i] !== null && (side === 'both' || owner[i] === side) ? edit.get(i)! : [line]));
      const result = mergeLines(base, build('ours'), build('theirs'));
      expect(result.conflicts).toBe(0);
      expect(result.lines).toEqual(build('both'));
    }
  });

  it('merging a clean merge again changes nothing, also where repeated lines make the diff ambiguous (plan z2b)', () => {
    // Found by the fuzz below: the diff base -> merged aligns the repeated lines differently from base -> theirs.
    const base = L('00221110');
    const theirs = L('02121110');
    const merged = mergeLines(base, L('0022010'), theirs);
    expect(merged).toEqual({ lines: L('0212010'), conflicts: 0 });
    expect(mergeLines(base, merged.lines, theirs)).toEqual(merged);
  });

  it('is idempotent on random files with repeated lines (seeded fuzz, plan z2b)', () => {
    const random = rng(7);
    const line = () => `line ${Math.floor(random() * 12)}`;
    const edit = (lines: string[]) =>
      lines.flatMap((l) => {
        if (random() >= 0.06) return [l];
        const kind = Math.floor(random() * 3);
        return kind === 0 ? [line()] : kind === 1 ? [] : [line(), l];
      });
    let clean = 0;
    const changed: number[] = [];
    for (let round = 0; round < 2000; round++) {
      const base = Array.from({ length: 60 }, line);
      const theirs = edit(base);
      const first = mergeLines(base, edit(base), theirs);
      if (first.conflicts > 0) continue;
      clean++;
      const second = mergeLines(base, first.lines, theirs);
      if (second.conflicts > 0 || second.lines.join('\n') !== first.lines.join('\n')) changed.push(round);
    }
    expect(clean).toBeGreaterThan(1000);
    expect(changed).toEqual([]);
  });
});
