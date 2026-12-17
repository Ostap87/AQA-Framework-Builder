/**
 * The npm side of the version rules (plan 7i2, R-T601): Semantic Versioning 2.0 order for npm versions and the subset
 * of npm ranges that `engines.node` uses. No dependency: the `semver` package is not a dependency of this repository.
 */

/** `1.0.0-rc.6+build` → numbers [1, 0, 0] and pre-release identifiers ['rc', '6']; undefined when not SemVer. */
export interface SemVer {
  numbers: [number, number, number];
  pre: string[];
}

const SEMVER = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

export function parseSemVer(version: string): SemVer | undefined {
  const m = SEMVER.exec(version.trim());
  if (m === null) return undefined;
  return { numbers: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] === undefined ? [] : m[4].split('.') };
}

/** Whether `version` has a pre-release part (`1.0.0-rc.6`, `1.67.0-alpha-2026-12-14`). */
export function isNpmPreRelease(version: string): boolean {
  const parsed = parseSemVer(version);
  return parsed === undefined ? true : parsed.pre.length > 0;
}

function compareIdentifiers(a: string, b: string): number {
  const na = /^\d+$/.test(a);
  const nb = /^\d+$/.test(b);
  if (na && nb) return Number(a) - Number(b);
  if (na !== nb) return na ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * SemVer 2.0 precedence (https://semver.org/#spec-item-11): numbers, then a pre-release before its release, then the
 * pre-release identifiers one by one (numeric ones numerically: `rc.10` after `rc.9`). Versions that are not SemVer
 * sort before every SemVer version, by text.
 */
export function compareNpmVersions(a: string, b: string): number {
  const pa = parseSemVer(a);
  const pb = parseSemVer(b);
  if (pa === undefined || pb === undefined) {
    if (pa !== pb) return pa === undefined ? -1 : 1;
    return a < b ? -1 : a > b ? 1 : 0;
  }
  for (let i = 0; i < 3; i++) {
    const diff = pa.numbers[i]! - pb.numbers[i]!;
    if (diff !== 0) return diff;
  }
  if (pa.pre.length === 0 || pb.pre.length === 0) return pb.pre.length - pa.pre.length;
  for (let i = 0; i < Math.max(pa.pre.length, pb.pre.length); i++) {
    if (pa.pre[i] === undefined) return -1;
    if (pb.pre[i] === undefined) return 1;
    const diff = compareIdentifiers(pa.pre[i]!, pb.pre[i]!);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** `1.0.0-rc.6` and `1.0.0-rc.7` (or `1.0.0`) share the release `1.0.0`. */
export function sameRelease(a: string, b: string): boolean {
  const pa = parseSemVer(a);
  const pb = parseSemVer(b);
  return pa !== undefined && pb !== undefined && pa.numbers.join('.') === pb.numbers.join('.');
}

const STAGES = ['alpha', 'beta', 'rc'];

/**
 * Whether the pre-release `candidate` continues the pre-release `pinned` of the same release (R-T602): `rc.7` after
 * `rc.6`, or a later stage (`beta.3` → `rc.1`); a pre-release of another shape (`rc.5-ab785fc`, a snapshot build
 * that SemVer orders after `rc.6`) does not. Without a recognised stage the shape must match exactly.
 */
export function continuesPreRelease(pinned: string, candidate: string): boolean {
  const p = parseSemVer(pinned);
  const c = parseSemVer(candidate);
  if (p === undefined || c === undefined || p.pre.length === 0 || c.pre.length === 0) return false;
  if (p.numbers.join('.') !== c.numbers.join('.')) return false;
  const numeric = (x: string): boolean => /^\d+$/.test(x);
  const stage = (pre: string[]): number => (pre.length >= 1 && pre.slice(1).every(numeric) ? STAGES.indexOf(pre[0]!.toLowerCase()) : -1);
  const ps = stage(p.pre);
  const cs = stage(c.pre);
  if (ps !== -1) return cs >= ps;
  return c.pre.length === p.pre.length && c.pre.every((x, i) => (numeric(x) ? numeric(p.pre[i]!) : x === p.pre[i]));
}

/** A bound of an interval of versions; `inclusive` for `>=` / `<=`. */
interface Bound {
  version: [number, number, number];
  inclusive: boolean;
}

interface Interval {
  low?: Bound;
  high?: Bound;
}

const cmp = (a: [number, number, number], b: [number, number, number]): number => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** A partial version (`1`, `1.2`, `1.x`, `*`) as its given numbers. */
function partial(text: string): number[] | undefined {
  const cleaned = text.replace(/^v/, '').replace(/[-+].*$/, '');
  if (cleaned === '' || cleaned === '*' || /^[xX]$/.test(cleaned)) return [];
  const parts = cleaned.split('.');
  const numbers: number[] = [];
  for (const p of parts) {
    if (/^[xX*]$/.test(p)) break;
    if (!/^\d+$/.test(p)) return undefined;
    numbers.push(Number(p));
  }
  return numbers.slice(0, 3);
}

const full = (n: number[]): [number, number, number] => [n[0] ?? 0, n[1] ?? 0, n[2] ?? 0];

/** The next version after every version that starts with `n` (`[1, 2]` → 1.3.0). */
function after(n: number[]): [number, number, number] {
  if (n.length === 0) return [Infinity, 0, 0];
  const next = [...n];
  next[next.length - 1]! += 1;
  return full(next);
}

function intersect(into: Interval, other: Interval): void {
  if (other.low !== undefined) {
    const c = into.low === undefined ? 1 : cmp(other.low.version, into.low.version);
    if (c > 0 || (c === 0 && !other.low.inclusive)) into.low = other.low;
  }
  if (other.high !== undefined) {
    const c = into.high === undefined ? -1 : cmp(other.high.version, into.high.version);
    if (c < 0 || (c === 0 && !other.high.inclusive)) into.high = other.high;
  }
}

/** One comparator of a range (`>=18`, `^20.19.0`, `~1.2`, `1.x`, `<23`) as an interval; undefined when unreadable. */
function comparator(token: string): Interval | undefined {
  const m = /^(>=|<=|>|<|=|\^|~>?)?(.*)$/.exec(token)!;
  const op = m[1] ?? '';
  const n = partial(m[2]!);
  if (n === undefined) return undefined;
  const low = (inclusive: boolean, v: [number, number, number]): Bound => ({ version: v, inclusive });
  switch (op) {
    case '>=':
      return n.length === 0 ? {} : { low: low(true, full(n)) };
    case '>':
      return n.length === 0 ? { high: low(false, [0, 0, 0]) } : n.length === 3 ? { low: low(false, full(n)) } : { low: low(true, after(n)) };
    case '<':
      return n.length === 0 ? { high: low(false, [0, 0, 0]) } : { high: low(false, full(n)) };
    case '<=':
      return n.length === 0 ? {} : n.length === 3 ? { high: low(true, full(n)) } : { high: low(false, after(n)) };
    case '^': {
      if (n.length === 0) return {};
      const firstNonZero = n.findIndex((x) => x !== 0);
      const keep = firstNonZero === -1 ? n.length : Math.min(firstNonZero + 1, n.length);
      return { low: low(true, full(n)), high: low(false, after(n.slice(0, keep))) };
    }
    case '~':
    case '~>':
      if (n.length === 0) return {};
      return { low: low(true, full(n)), high: low(false, after(n.slice(0, Math.min(2, n.length)))) };
    default:
      if (n.length === 0) return {};
      return n.length === 3 ? { low: low(true, full(n)), high: low(true, full(n)) } : { low: low(true, full(n)), high: low(false, after(n)) };
  }
}

/** The intervals of a range, one per `||` alternative; undefined when a part is unreadable. */
function intervals(range: string): Interval[] | undefined {
  const result: Interval[] = [];
  for (const alternative of range.split('||')) {
    const text = alternative.trim();
    const hyphen = /^(\S+)\s+-\s+(\S+)$/.exec(text);
    const interval: Interval = {};
    if (hyphen !== null) {
      const from = partial(hyphen[1]!);
      const to = partial(hyphen[2]!);
      if (from === undefined || to === undefined) return undefined;
      intersect(interval, from.length === 0 ? {} : { low: { version: full(from), inclusive: true } });
      intersect(interval, to.length === 0 ? {} : to.length === 3 ? { high: { version: full(to), inclusive: true } } : { high: { version: after(to), inclusive: false } });
    } else {
      const tokens = text.replace(/(>=|<=|>|<|=|\^|~>?)\s+/g, '$1').split(/\s+/).filter((t) => t !== '');
      for (const token of tokens) {
        const c = comparator(token);
        if (c === undefined) return undefined;
        intersect(interval, c);
      }
    }
    result.push(interval);
  }
  return result;
}

function nonEmpty(i: Interval): boolean {
  if (i.low === undefined || i.high === undefined) return true;
  const c = cmp(i.low.version, i.high.version);
  return c < 0 || (c === 0 && i.low.inclusive && i.high.inclusive);
}

/** Whether `version` (a release, `x.y.z`) satisfies the npm range; undefined when the range is unreadable. */
export function satisfiesRange(range: string, version: string): boolean | undefined {
  const all = intervals(range);
  const v = parseSemVer(version);
  if (all === undefined || v === undefined) return undefined;
  return all.some((i) => {
    const point: Interval = { ...i };
    intersect(point, { low: { version: v.numbers, inclusive: true }, high: { version: v.numbers, inclusive: true } });
    return nonEmpty(point);
  });
}

/**
 * Whether some release of Node.js `major` satisfies the `engines.node` range (R-T604); true when the range is missing,
 * undefined when it is unreadable.
 */
export function supportsNodeMajor(range: string | undefined, major: number): boolean | undefined {
  if (range === undefined || range.trim() === '') return true;
  const all = intervals(range);
  if (all === undefined) return undefined;
  return all.some((i) => {
    const within: Interval = { ...i };
    intersect(within, { low: { version: [major, 0, 0], inclusive: true }, high: { version: [major + 1, 0, 0], inclusive: false } });
    return nonEmpty(within);
  });
}
