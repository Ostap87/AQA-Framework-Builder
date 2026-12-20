/**
 * The PyPI side of the version rules (plan 9i, N3): PEP 440 order for PyPI versions and the version specifiers that
 * `Requires-Python` uses. No dependency, as `semver.ts` for npm. https://peps.python.org/pep-0440/,
 * https://packaging.python.org/en/latest/specifications/version-specifiers/
 */

/** A parsed PEP 440 version, normalised (`1.0-ALPHA.1` → pre `['a', 1]`). */
export interface Pep440 {
  epoch: number;
  release: number[];
  pre?: ['a' | 'b' | 'rc', number];
  post?: number;
  dev?: number;
  local?: string;
}

const PEP440 =
  /^v?(?:(\d+)!)?(\d+(?:\.\d+)*)(?:[-_.]?(a|b|c|rc|alpha|beta|pre|preview)[-_.]?(\d+)?)?(?:-(\d+)|[-_.]?(post|rev|r)[-_.]?(\d+)?)?(?:[-_.]?(dev)[-_.]?(\d+)?)?(?:\+([a-z0-9]+(?:[-_.][a-z0-9]+)*))?$/i;

const PRE_LETTERS: Record<string, 'a' | 'b' | 'rc'> = { a: 'a', alpha: 'a', b: 'b', beta: 'b', c: 'rc', rc: 'rc', pre: 'rc', preview: 'rc' };

/** The version as PEP 440 reads it, or undefined when it is not a valid PEP 440 version. */
export function parsePep440(version: string): Pep440 | undefined {
  const m = PEP440.exec(version.trim());
  if (m === null) return undefined;
  const parsed: Pep440 = { epoch: m[1] === undefined ? 0 : Number(m[1]), release: m[2]!.split('.').map(Number) };
  if (m[3] !== undefined) parsed.pre = [PRE_LETTERS[m[3].toLowerCase()]!, m[4] === undefined ? 0 : Number(m[4])];
  if (m[5] !== undefined) parsed.post = Number(m[5]);
  else if (m[6] !== undefined) parsed.post = m[7] === undefined ? 0 : Number(m[7]);
  if (m[8] !== undefined) parsed.dev = m[9] === undefined ? 0 : Number(m[9]);
  if (m[10] !== undefined) parsed.local = m[10].toLowerCase().replace(/[-_]/g, '.');
  return parsed;
}

/** Whether `version` is a pre-release or a development release (`2.0rc1`, `2.0.dev3`); an invalid version counts. */
export function isPep440PreRelease(version: string): boolean {
  const parsed = parsePep440(version);
  return parsed === undefined || parsed.pre !== undefined || parsed.dev !== undefined;
}

/**
 * Whether `version` is a release the catalog can hold (plan 9i, N3): a final release of 2 to 4 numbers written as
 * such (`26.3.1`, `2.33.0.20261030`, `17.4`), without epoch, pre, post, dev or local part. The catalog's package
 * version pattern stores nothing else, so the bot never proposes a post-release or a local version.
 */
export function isCatalogRelease(version: string): boolean {
  return /^\d+\.\d+(?:\.\d+(?:\.\d+)?)?$/.test(version);
}

function compareRelease(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function compareLocal(a: string | undefined, b: string | undefined): number {
  if (a === undefined || b === undefined) return a === b ? 0 : a === undefined ? -1 : 1;
  const pa = a.split('.');
  const pb = b.split('.');
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i];
    const y = pb[i];
    if (x === undefined || y === undefined) return x === undefined ? -1 : 1;
    const nx = /^\d+$/.test(x);
    const ny = /^\d+$/.test(y);
    // A numeric segment sorts after an alphanumeric one.
    if (nx !== ny) return nx ? 1 : -1;
    const diff = nx ? Number(x) - Number(y) : x < y ? -1 : x > y ? 1 : 0;
    if (diff !== 0) return diff;
  }
  return 0;
}

/** The pre-release key: a bare dev release sorts before every pre-release, a final release after them. */
function preKey(v: Pep440): [number, number] {
  if (v.pre === undefined) return v.post === undefined && v.dev !== undefined ? [-1, 0] : [3, 0];
  return [['a', 'b', 'rc'].indexOf(v.pre[0]), v.pre[1]];
}

function compareParsed(a: Pep440, b: Pep440): number {
  if (a.epoch !== b.epoch) return a.epoch - b.epoch;
  const release = compareRelease(a.release, b.release);
  if (release !== 0) return release;
  const [pa, pb] = [preKey(a), preKey(b)];
  if (pa[0] !== pb[0]) return pa[0] - pb[0];
  if (pa[1] !== pb[1]) return pa[1] - pb[1];
  const post = (a.post ?? -1) - (b.post ?? -1);
  if (post !== 0) return post;
  const dev = (a.dev ?? Infinity) - (b.dev ?? Infinity);
  if (dev !== 0 && !Number.isNaN(dev)) return dev;
  return compareLocal(a.local, b.local);
}

/**
 * PEP 440 order: epoch, release (trailing zeros do not count: `17.4` equals `17.4.0`), then a dev release before its
 * pre-releases, pre-releases (a < b < rc) before the final release, post-releases after it, and the local part last.
 * Invalid versions sort before every valid one, by text.
 */
export function comparePep440(a: string, b: string): number {
  const pa = parsePep440(a);
  const pb = parsePep440(b);
  if (pa === undefined || pb === undefined) {
    if (pa !== pb) return pa === undefined ? -1 : 1;
    return a < b ? -1 : a > b ? 1 : 0;
  }
  return compareParsed(pa, pb);
}

/** One clause of a specifier, its operator and version (`>=3.9`, `!=3.0.*`). */
interface Clause {
  op: '~=' | '==' | '!=' | '<=' | '>=' | '<' | '>' | '===';
  version: string;
}

function clauses(specifier: string): Clause[] | undefined {
  const result: Clause[] = [];
  for (const part of specifier.split(',')) {
    const text = part.trim();
    if (text === '') continue;
    const m = /^(~=|===|==|!=|<=|>=|<|>)\s*(\S+)$/.exec(text);
    if (m === null) return undefined;
    result.push({ op: m[1] as Clause['op'], version: m[2]! });
  }
  return result;
}

/** Whether `version` matches the prefix `prefix.*` (`3.12.4` matches `3.12.*`, the release padded with zeros). */
function prefixMatch(version: Pep440, prefix: string): boolean | undefined {
  const p = parsePep440(prefix);
  if (p === undefined || p.local !== undefined) return undefined;
  if (p.epoch !== version.epoch) return false;
  return p.release.every((n, i) => (version.release[i] ?? 0) === n);
}

function clauseHolds(clause: Clause, version: Pep440, text: string): boolean | undefined {
  if (clause.op === '===') return clause.version.toLowerCase() === text.toLowerCase();
  const wildcard = clause.version.endsWith('.*');
  if (wildcard) {
    if (clause.op !== '==' && clause.op !== '!=') return undefined;
    const match = prefixMatch(version, clause.version.slice(0, -2));
    return match === undefined ? undefined : clause.op === '==' ? match : !match;
  }
  const spec = parsePep440(clause.version);
  if (spec === undefined) return undefined;
  // A version specifier without a local part ignores the local part of the candidate.
  const candidate: Pep440 = spec.local === undefined ? { ...version, local: undefined } : version;
  const c = compareParsed(candidate, spec);
  switch (clause.op) {
    case '==':
      return c === 0;
    case '!=':
      return c !== 0;
    case '<=':
      return c <= 0;
    case '>=':
      return c >= 0;
    case '<':
      // `<V` excludes the pre-releases of V unless V is one.
      return c < 0 && !(spec.pre === undefined && spec.dev === undefined && (version.pre !== undefined || version.dev !== undefined) && compareRelease(version.release, spec.release) === 0);
    case '>':
      // `>V` excludes the post-releases of V unless V is one.
      return c > 0 && !(spec.post === undefined && version.post !== undefined && compareRelease(version.release, spec.release) === 0);
    case '~=': {
      if (spec.release.length < 2) return undefined;
      const prefix = spec.release.slice(0, -1).join('.');
      return c >= 0 && prefixMatch(version, `${spec.epoch === 0 ? '' : `${spec.epoch}!`}${prefix}`) === true;
    }
  }
}

/** Whether `version` satisfies every clause of `specifier`; undefined when either is unreadable. */
export function satisfiesPep440(specifier: string, version: string): boolean | undefined {
  const all = clauses(specifier);
  const parsed = parsePep440(version);
  if (all === undefined || parsed === undefined) return undefined;
  let unknown = false;
  for (const clause of all) {
    const holds = clauseHolds(clause, parsed, version);
    if (holds === false) return false;
    if (holds === undefined) unknown = true;
  }
  return unknown ? undefined : true;
}

/** Patch releases tried for one Python minor: a `Requires-Python` clause never names a patch this high. */
const PATCHES = 64;

/**
 * Whether some final release of Python `minor` (`3.12`) satisfies the `Requires-Python` specifier (plan 9i, N3, the
 * counterpart of `supportsNodeMajor`); true when the specifier is missing, undefined when it is unreadable.
 */
export function supportsPythonMinor(specifier: string | undefined, minor: string): boolean | undefined {
  if (specifier === undefined || specifier.trim() === '') return true;
  if (clauses(specifier) === undefined) return undefined;
  let unknown = false;
  for (let patch = 0; patch < PATCHES; patch++) {
    const holds = satisfiesPep440(specifier, `${minor}.${patch}`);
    if (holds === true) return true;
    if (holds === undefined) unknown = true;
  }
  return unknown ? undefined : false;
}
