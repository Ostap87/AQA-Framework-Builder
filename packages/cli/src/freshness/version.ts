/** A Maven version split into its leading numbers and the rest (`33.8.0-jre` → [33, 8, 0] and `-jre`). */
export interface ParsedVersion {
  numbers: number[];
  qualifier: string;
}

const LEADING_NUMBERS = /^(\d+(?:\.\d+)*)(.*)$/;
/** Pre-release words anywhere in the qualifier: `-RC1`, `.CR2`, `-M3`, `.Beta1`, `-alpha-2`, `-SNAPSHOT`, `-ea`. */
const PRE_RELEASE =
  /(?:^|[.\-_+])(?:alpha|a|beta|b|rc|cr|m|milestone|snapshot|preview|pre|ea|dev|incubating|incubator|nightly)(?:\d*|[.\-_]\d+)(?=[.\-_+]|$)/i;

export function parseVersion(version: string): ParsedVersion {
  const m = LEADING_NUMBERS.exec(version);
  if (m === null) return { numbers: [], qualifier: version };
  return { numbers: m[1]!.split('.').map(Number), qualifier: m[2]! };
}

/** Whether `version` is a pre-release (milestone, release candidate, snapshot, early access …). */
export function isPreRelease(version: string): boolean {
  return PRE_RELEASE.test(parseVersion(version).qualifier);
}

/**
 * Orders two versions: numbers first (a missing number counts as 0), then a pre-release before a release of the same
 * numbers, then the qualifiers as text. Enough for the versions of one artifact; not a full Maven ComparableVersion.
 */
export function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  const length = Math.max(pa.numbers.length, pb.numbers.length);
  for (let i = 0; i < length; i++) {
    const diff = (pa.numbers[i] ?? 0) - (pb.numbers[i] ?? 0);
    if (diff !== 0) return diff;
  }
  const preA = isPreRelease(a);
  const preB = isPreRelease(b);
  if (preA !== preB) return preA ? -1 : 1;
  return pa.qualifier < pb.qualifier ? -1 : pa.qualifier > pb.qualifier ? 1 : 0;
}

/** The same qualifier, ignoring case (`.Final` / `.final`). */
export function sameQualifier(a: string, b: string): boolean {
  return parseVersion(a).qualifier.toLowerCase() === parseVersion(b).qualifier.toLowerCase();
}

/** The first `depth` numbers of `version` (`lineOf('2.25.6', 2)` → `2.25`); depth 0 puts every version on one line. */
export function lineOf(version: string, depth: number): string {
  return parseVersion(version).numbers.slice(0, depth).join('.');
}

/** The major line (R-P6): major, major.minor for 0.x, nothing for single-number (date) versions. */
export function majorDepth(version: string): number {
  const { numbers } = parseVersion(version);
  if (numbers.length <= 1) return 0;
  return numbers[0] === 0 ? 2 : 1;
}

/**
 * How many leading numbers form the line a bump must stay on (R-P5): the major line (`majorDepth`), narrowed to
 * major.minor when another catalog version of the same coordinates has the same major (e.g. Log4j 2.25 and 2.26).
 */
export function lineDepth(version: string, otherCatalogVersions: Iterable<string>): number {
  const depth = majorDepth(version);
  if (depth !== 1) return depth;
  const major = parseVersion(version).numbers[0];
  for (const other of otherCatalogVersions) {
    if (other !== version && parseVersion(other).numbers[0] === major) return 2;
  }
  return 1;
}
