import { staleness } from '@fb/engine';
import type { MavenClient } from './maven.ts';
import type { NpmClient, NpmPackument } from './npm.ts';
import { comparePep440, isCatalogRelease, supportsPythonMinor } from './pep440.ts';
import type { PypiClient, PypiProject, PypiRelease } from './pypi.ts';
import { releaseLicence } from './nuget-licence-gate.ts';
import { compareNugetVersions, isNugetPreRelease, nearestFramework, normalizeNugetVersion } from './nuget-version.ts';
import type { NugetClient, NugetPackageInfo, NugetRelease } from './nuget.ts';
import { compareNpmVersions, continuesPreRelease, isNpmPreRelease, supportsNodeMajor } from './semver.ts';
import { collectTargets, coordinateOf, groupTargets } from './targets.ts';
import type { CatalogFile, Group, PackageRegistry, UncheckedVersion } from './targets.ts';
import { compareVersions, isPreRelease, lineDepth, lineOf, sameQualifier } from './version.ts';

/**
 * `engines` (plan 7i2): every newer release on the line drops a Node.js major the catalog supports; `requires-python`
 * (plan 9i): every newer release on the line drops a Python minor the catalog supports; `target-frameworks` (plan 10i): the
 * same for a .NET version of a C# catalog; `licence` (plan 10i, R-C23): no newer release on the line has an allowed licence.
 */
export type GroupStatus =
  | 'bump'
  | 'up-to-date'
  | 'held-back'
  | 'pin'
  | 'held'
  | 'error'
  | 'engines'
  | 'requires-python'
  | 'target-frameworks'
  | 'licence';

export interface HeldBackRelease {
  version: string;
  /** Undefined when Maven Central did not give a date. */
  releasedAt?: string;
}

/** A newer npm release skipped because its `engines.node` drops a Node.js major of the catalog (plan 7i2, R-T604). */
export interface EnginesHeldRelease {
  version: string;
  /** `engines.node` of the release (of the first package that drops a major). */
  node?: string;
  /** The Node.js majors of the catalog the release no longer supports. */
  drops: number[];
}

/** A newer PyPI release skipped because its `Requires-Python` drops a Python minor of the catalog (plan 9i, N3). */
export interface RequiresPythonHeldRelease {
  version: string;
  /** `Requires-Python` of the release (of the first package that drops a minor). */
  requiresPython?: string;
  /** The Python minors of the catalog (`3.12`) the release no longer supports. */
  drops: string[];
}

/** A newer NuGet release skipped because it drops a target framework of the catalog (plan 10i). */
export interface FrameworksHeldRelease {
  version: string;
  /** The target frameworks the release declares dependencies for (of the first package that drops one). */
  frameworks: string[];
  /** The target frameworks of the catalog (`net10.0`) the release no longer supports. */
  drops: string[];
}

/**
 * A newer NuGet release the licence rules do not allow (plan 10i, R-C23): never proposed; the package needs a
 * replacement, or a person reads the new licence and extends the rules.
 */
export interface LicenceHeldRelease {
  version: string;
  licence: string;
  problem: string;
  /** The release is on a newer version line, which the catalog does not move to by itself. */
  newLine?: true;
}

export interface TargetRef {
  optionId: string;
  variantLabel: string;
  kind: 'artifact' | 'variant' | 'display' | 'package';
  file: string;
  path: (string | number)[];
  /** `groupId:artifactId` of an artifact target. */
  coordinate?: string;
  pin: boolean;
  /** Text before the version in the scalar (`pnpm@`, plan 7i2). */
  prefix?: string;
}

export interface GroupResult {
  status: GroupStatus;
  version: string;
  coordinates: string[];
  /** The version `--apply` writes (`bump`) or would write (`pin`, `held`). */
  proposed?: string;
  proposedReleasedAt?: string;
  /** Newer releases on the line skipped because they are younger than `minAgeDays` (G11). */
  heldBack: HeldBackRelease[];
  /** A release on a newer major line (R-P6): information only. */
  newLine?: string;
  holds: string[];
  errors: string[];
  targets: TargetRef[];
  /** `npm`, `pypi` or `nuget` for packages (plans 7i2, 9i, 10i); absent: Maven. */
  registry?: PackageRegistry;
  /** npm: newer releases skipped for `engines.node` (R-T604); absent when none. */
  engines?: EnginesHeldRelease[];
  /** PyPI: newer releases skipped for `Requires-Python` (plan 9i); absent when none. */
  requiresPython?: RequiresPythonHeldRelease[];
  /** NuGet: newer releases skipped for the catalog's target frameworks (plan 10i); absent when none. */
  targetFrameworks?: FrameworksHeldRelease[];
  /** NuGet: newer releases skipped for their licence (plan 10i, R-C23); absent when none. */
  licence?: LicenceHeldRelease[];
  /** npm, PyPI, NuGet: packages of the group whose newest release differs (R-T605); absent when none. */
  notes?: string[];
}

/** A version constant of the generator (`PLUGIN_VERSIONS`); `notOnCentral` explains a value the bot cannot check. */
export interface GeneratorPin {
  key: string;
  version: string;
  groupId?: string;
  artifactId?: string;
  notOnCentral?: string;
}

export interface GeneratorPinResult {
  key: string;
  version: string;
  coordinate?: string;
  status: 'bump' | 'up-to-date' | 'held-back' | 'error' | 'not-checked';
  proposed?: string;
  proposedReleasedAt?: string;
  heldBack: HeldBackRelease[];
  newLine?: string;
  errors: string[];
  note?: string;
}

export interface StaleOption {
  optionId: string;
  verifiedAt: string;
  ageDays: number;
}

export interface FreshnessReport {
  today: string;
  minAgeDays: number;
  /** The registries checked when the catalog has packages (plans 7i2, 9i), e.g. `['npm']`, `['pypi']`; absent: Maven only. */
  registries?: string[];
  /** The Node.js majors of the catalog's `build` options that the npm `engines` check keeps (plan 7i2). */
  nodeMajors?: number[];
  /** The Python minors of the catalog's `build` options that the PyPI `Requires-Python` check keeps (plan 9i). */
  pythonMinors?: string[];
  /** The target frameworks (`net10.0`) of the catalog's `build` options that the NuGet check keeps (plan 10i). */
  targetFrameworks?: string[];
  groups: GroupResult[];
  generatorPins: GeneratorPinResult[];
  unchecked: UncheckedVersion[];
  stale: StaleOption[];
}

export interface CheckOptions {
  today: string;
  minAgeDays: number;
  generatorPins?: GeneratorPin[];
  /** The npm registry (plan 7i2); needed when the catalog has npm packages. */
  npm?: NpmClient;
  /** PyPI (plan 9i); needed when the catalog has PyPI packages. */
  pypi?: PypiClient;
  /** nuget.org (plan 10i); needed when the catalog has NuGet packages. */
  nuget?: NugetClient;
  /** The registry of the catalog's packages (from catalog.json `language`, plan 9i); default npm. */
  packageRegistry?: PackageRegistry;
}

interface Evaluation {
  proposed?: string;
  proposedReleasedAt?: string;
  heldBack: HeldBackRelease[];
  newLine?: string;
  errors: string[];
  engines?: EnginesHeldRelease[];
  requiresPython?: RequiresPythonHeldRelease[];
  targetFrameworks?: FrameworksHeldRelease[];
  licence?: LicenceHeldRelease[];
  notes?: string[];
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * The candidates of R-P5 for one version and its coordinates, newest first, with the G11 holdback, plus the newest
 * release on a newer major line (R-P6) for a coordinate whose highest catalog version is `version`. A `versionLine`
 * (R-P14) narrows the line to its numbers.
 */
async function evaluate(
  coordinates: string[],
  version: string,
  lines: string[],
  catalogVersions: Map<string, Set<string>>,
  client: MavenClient,
  options: CheckOptions,
): Promise<Evaluation> {
  const known = (c: string): string[] => [...(catalogVersions.get(c) ?? [version])];
  const published = new Map<string, string[]>();
  const errors: string[] = [];
  const lineNumbers = (l: string): number => l.split('.').length;
  for (const l of lines) {
    if (lineOf(version, lineNumbers(l)) !== l) errors.push(`version ${version} is not on its versionLine ${l}`);
  }
  const fixedDepth = Math.max(0, ...lines.map(lineNumbers));
  await Promise.all(
    coordinates.map(async (c) => {
      const [g, a] = c.split(':') as [string, string];
      try {
        published.set(c, await client.versions(g, a));
      } catch (error) {
        errors.push(`${c}: ${errorText(error)}`);
      }
    }),
  );
  if (errors.length > 0) return { heldBack: [], errors: errors.sort() };

  const stable = (v: string): boolean => sameQualifier(v, version) && !isPreRelease(v);
  const depth = Math.max(fixedDepth, ...coordinates.map((c) => lineDepth(version, known(c))));
  let common: Set<string> | undefined;
  for (const c of coordinates) {
    const higher = known(c).filter((v) => compareVersions(v, version) > 0);
    const candidates = published
      .get(c)!
      .filter(
        (v) =>
          compareVersions(v, version) > 0 &&
          stable(v) &&
          lineOf(v, depth) === lineOf(version, depth) &&
          higher.every((h) => compareVersions(v, h) < 0),
      );
    common = new Set(common === undefined ? candidates : candidates.filter((v) => common!.has(v)));
  }

  const result: Evaluation = { heldBack: [], errors: [] };
  const ordered = [...(common ?? [])].sort((a, b) => compareVersions(b, a));
  try {
    for (const candidate of ordered) {
      const dates = await Promise.all(
        coordinates.map((c) => {
          const [g, a] = c.split(':') as [string, string];
          return client.releasedAt(g, a, candidate);
        }),
      );
      const knownDates = dates.filter((d): d is string => d !== undefined).sort();
      const latest = knownDates[knownDates.length - 1];
      const complete = knownDates.length === dates.length && latest !== undefined;
      if (complete && staleness(latest, options.today).ageDays >= options.minAgeDays) {
        result.proposed = candidate;
        result.proposedReleasedAt = latest;
        break;
      }
      result.heldBack.push(complete ? { version: candidate, releasedAt: latest } : { version: candidate });
    }
  } catch (error) {
    return { heldBack: [], errors: [errorText(error)] };
  }

  for (const c of coordinates) {
    const catalog = known(c);
    const highest = catalog.reduce((a, b) => (compareVersions(a, b) >= 0 ? a : b));
    const depthOfLine = Math.max(fixedDepth, lineDepth(version, catalog));
    if (highest !== version || depthOfLine === 0) continue;
    const lines = new Set(catalog.map((v) => lineOf(v, depthOfLine)));
    for (const v of published.get(c)!) {
      if (!stable(v) || compareVersions(v, highest) <= 0 || lines.has(lineOf(v, depthOfLine))) continue;
      if (result.newLine === undefined || compareVersions(v, result.newLine) > 0) result.newLine = v;
    }
  }
  return result;
}

/**
 * The npm counterpart of `evaluate` (plan 7i2, R-T602): the same line rules (R-P5, R-P6, R-P14) in SemVer order, plus
 * no deprecated version, no stable version above the `latest` dist-tag (unless the catalog is above it already), a
 * pre-release pin (R-T108) moving only to a later pre-release of the same release or to a stable release, never down,
 * and no release whose `engines.node` drops a Node.js major the catalog version supports (R-T604).
 */
async function evaluateNpm(
  coordinates: string[],
  version: string,
  lines: string[],
  catalogVersions: Map<string, Set<string>>,
  client: NpmClient | undefined,
  nodeMajors: number[],
  options: CheckOptions,
): Promise<Evaluation> {
  const known = (c: string): string[] => [...(catalogVersions.get(c) ?? [version])];
  const errors: string[] = [];
  const lineNumbers = (l: string): number => l.split('.').length;
  for (const l of lines) {
    if (lineOf(version, lineNumbers(l)) !== l) errors.push(`version ${version} is not on its versionLine ${l}`);
  }
  if (client === undefined) return { heldBack: [], errors: [...errors, 'no npm registry client'].sort() };
  const fixedDepth = Math.max(0, ...lines.map(lineNumbers));
  const packuments = new Map<string, NpmPackument>();
  await Promise.all(
    coordinates.map(async (c) => {
      try {
        packuments.set(c, await client.packument(c));
      } catch (error) {
        errors.push(`${c}: ${errorText(error)}`);
      }
    }),
  );
  if (errors.length > 0) return { heldBack: [], errors: errors.sort() };

  const pinned = isNpmPreRelease(version);
  const depth = Math.max(fixedDepth, ...coordinates.map((c) => lineDepth(version, known(c))));
  const eligible = (c: string, v: string, deprecated: string | undefined): boolean => {
    if (deprecated !== undefined) return false;
    if (isNpmPreRelease(v)) return pinned && continuesPreRelease(version, v);
    const latest = packuments.get(c)!.distTags['latest'];
    return latest === undefined || compareNpmVersions(v, latest) <= 0 || compareNpmVersions(version, latest) > 0;
  };
  const perCoordinate = new Map<string, string[]>();
  let common: Set<string> | undefined;
  for (const c of coordinates) {
    const higher = known(c).filter((v) => compareNpmVersions(v, version) > 0);
    const candidates = packuments
      .get(c)!
      .versions.filter(
        (v) =>
          compareNpmVersions(v.version, version) > 0 &&
          eligible(c, v.version, v.deprecated) &&
          lineOf(v.version, depth) === lineOf(version, depth) &&
          higher.every((h) => compareNpmVersions(v.version, h) < 0),
      )
      .map((v) => v.version);
    perCoordinate.set(c, candidates);
    common = new Set(common === undefined ? candidates : candidates.filter((v) => common!.has(v)));
  }

  const result: Evaluation = { heldBack: [], errors: [] };
  const newest = (list: string[]): string | undefined => [...list].sort(compareNpmVersions).at(-1);
  if (coordinates.length > 1) {
    const newestEach = coordinates.map((c) => [c, newest(perCoordinate.get(c)!) ?? version] as const);
    if (new Set(newestEach.map(([, v]) => v)).size > 1) {
      result.notes = [
        `the packages of this group differ: ${newestEach.map(([c, v]) => `${c} ${v}`).join(', ')}; the group moves only to a version every package has`,
      ];
    }
  }

  const info = (c: string, v: string) => packuments.get(c)!.versions.find((x) => x.version === v);
  const ordered = [...(common ?? [])].sort((a, b) => compareNpmVersions(b, a));
  try {
    for (const candidate of ordered) {
      let held: EnginesHeldRelease | undefined;
      for (const c of coordinates) {
        const current = info(c, version)?.node;
        const next = info(c, candidate)?.node;
        const drops = nodeMajors.filter((m) => supportsNodeMajor(current, m) !== false && supportsNodeMajor(next, m) === false);
        if (drops.length > 0 && held === undefined) held = { version: candidate, ...(next === undefined ? {} : { node: next }), drops };
      }
      if (held !== undefined) {
        (result.engines ??= []).push(held);
        continue;
      }
      const dates = await Promise.all(coordinates.map((c) => client.releasedAt(c, candidate)));
      const knownDates = dates.filter((d): d is string => d !== undefined).sort();
      const latest = knownDates[knownDates.length - 1];
      const complete = knownDates.length === dates.length && latest !== undefined;
      if (complete && staleness(latest, options.today).ageDays >= options.minAgeDays) {
        result.proposed = candidate;
        result.proposedReleasedAt = latest;
        break;
      }
      result.heldBack.push(complete ? { version: candidate, releasedAt: latest } : { version: candidate });
    }
  } catch (error) {
    return { heldBack: [], errors: [errorText(error)] };
  }

  for (const c of coordinates) {
    const catalog = known(c);
    const highest = catalog.reduce((a, b) => (compareNpmVersions(a, b) >= 0 ? a : b));
    const depthOfLine = Math.max(fixedDepth, lineDepth(version, catalog));
    if (highest !== version || depthOfLine === 0) continue;
    const catalogLines = new Set(catalog.map((v) => lineOf(v, depthOfLine)));
    for (const v of packuments.get(c)!.versions) {
      if (isNpmPreRelease(v.version) || !eligible(c, v.version, v.deprecated)) continue;
      if (compareNpmVersions(v.version, highest) <= 0 || catalogLines.has(lineOf(v.version, depthOfLine))) continue;
      if (result.newLine === undefined || compareNpmVersions(v.version, result.newLine) > 0) result.newLine = v.version;
    }
  }
  return result;
}

/** The Node.js majors of the catalog (plan 7i2): the `build` options (R-T3) whose variants carry npm packages. */
export function catalogNodeMajors(files: CatalogFile[]): number[] {
  const majors = new Set<number>();
  for (const f of files) {
    if (f.option.step !== 'build') continue;
    for (const variant of f.option.versions ?? []) {
      const major = Number.parseInt(variant.version, 10);
      if ((variant.packages ?? []).length > 0 && Number.isInteger(major)) majors.add(major);
    }
  }
  return [...majors].sort((a, b) => a - b);
}

/**
 * The Python minors of the catalog (plan 9i, N3): the versions (`3.12`) of the `build` options' variants that name a
 * package manager or carry packages, as `catalogNodeMajors` for Node.js.
 */
export function catalogPythonMinors(files: CatalogFile[]): string[] {
  const minors = new Set<string>();
  for (const f of files) {
    if (f.option.step !== 'build') continue;
    for (const variant of f.option.versions ?? []) {
      const usable = variant.packageManager !== undefined || (variant.packages ?? []).length > 0;
      if (usable && /^\d+\.\d+$/.test(variant.version)) minors.add(variant.version);
    }
  }
  return [...minors].sort(comparePep440);
}

/** The release of `project` that is `version` (`17.4` also finds `17.4.0`: PEP 440 equality). */
function releaseOf(project: PypiProject, version: string): PypiRelease | undefined {
  return project.releases.find((r) => r.version === version) ?? project.releases.find((r) => comparePep440(r.version, version) === 0);
}

/**
 * The PyPI counterpart of `evaluateNpm` (plan 9i, N3): the same line rules (R-P5, R-P6, R-P14) in PEP 440 order, with
 * candidates limited to releases the catalog can hold (a final release of 2 to 4 numbers: no pre, post, dev, local or
 * epoch part), not yanked and with files, the G11 holdback on the first upload, and no release whose `Requires-Python`
 * drops a Python minor the catalog version supports.
 */
async function evaluatePypi(
  coordinates: string[],
  version: string,
  lines: string[],
  catalogVersions: Map<string, Set<string>>,
  client: PypiClient | undefined,
  pythonMinors: string[],
  options: CheckOptions,
): Promise<Evaluation> {
  const known = (c: string): string[] => [...(catalogVersions.get(c) ?? [version])];
  const errors: string[] = [];
  const lineNumbers = (l: string): number => l.split('.').length;
  for (const l of lines) {
    if (lineOf(version, lineNumbers(l)) !== l) errors.push(`version ${version} is not on its versionLine ${l}`);
  }
  if (client === undefined) return { heldBack: [], errors: [...errors, 'no PyPI client'].sort() };
  const fixedDepth = Math.max(0, ...lines.map(lineNumbers));
  const projects = new Map<string, PypiProject>();
  await Promise.all(
    coordinates.map(async (c) => {
      try {
        projects.set(c, await client.project(c));
      } catch (error) {
        errors.push(`${c}: ${errorText(error)}`);
      }
    }),
  );
  if (errors.length > 0) return { heldBack: [], errors: errors.sort() };

  const eligible = (r: PypiRelease): boolean => !r.yanked && r.hasFiles && isCatalogRelease(r.version);
  const depth = Math.max(fixedDepth, ...coordinates.map((c) => lineDepth(version, known(c))));
  const perCoordinate = new Map<string, string[]>();
  let common: Set<string> | undefined;
  for (const c of coordinates) {
    const higher = known(c).filter((v) => comparePep440(v, version) > 0);
    const candidates = projects
      .get(c)!
      .releases.filter(
        (r) =>
          eligible(r) &&
          comparePep440(r.version, version) > 0 &&
          lineOf(r.version, depth) === lineOf(version, depth) &&
          higher.every((h) => comparePep440(r.version, h) < 0),
      )
      .map((r) => r.version);
    perCoordinate.set(c, candidates);
    common = new Set(common === undefined ? candidates : candidates.filter((v) => common!.has(v)));
  }

  const result: Evaluation = { heldBack: [], errors: [] };
  const newest = (list: string[]): string | undefined => [...list].sort(comparePep440).at(-1);
  if (coordinates.length > 1) {
    const newestEach = coordinates.map((c) => [c, newest(perCoordinate.get(c)!) ?? version] as const);
    if (new Set(newestEach.map(([, v]) => v)).size > 1) {
      result.notes = [
        `the packages of this group differ: ${newestEach.map(([c, v]) => `${c} ${v}`).join(', ')}; the group moves only to a version every package has`,
      ];
    }
  }

  const ordered = [...(common ?? [])].sort((a, b) => comparePep440(b, a));
  for (const candidate of ordered) {
    let held: RequiresPythonHeldRelease | undefined;
    const dates: (string | undefined)[] = [];
    for (const c of coordinates) {
      const project = projects.get(c)!;
      const current = releaseOf(project, version)?.requiresPython;
      const next = releaseOf(project, candidate);
      dates.push(next?.uploadedAt);
      const drops = pythonMinors.filter((m) => supportsPythonMinor(current, m) !== false && supportsPythonMinor(next?.requiresPython, m) === false);
      if (drops.length > 0 && held === undefined) held = { version: candidate, ...(next?.requiresPython === undefined ? {} : { requiresPython: next.requiresPython }), drops };
    }
    if (held !== undefined) {
      (result.requiresPython ??= []).push(held);
      continue;
    }
    const knownDates = dates.filter((d): d is string => d !== undefined).sort();
    const latest = knownDates[knownDates.length - 1];
    const complete = knownDates.length === dates.length && latest !== undefined;
    if (complete && staleness(latest, options.today).ageDays >= options.minAgeDays) {
      result.proposed = candidate;
      result.proposedReleasedAt = latest;
      break;
    }
    result.heldBack.push(complete ? { version: candidate, releasedAt: latest } : { version: candidate });
  }

  for (const c of coordinates) {
    const catalog = known(c);
    const highest = catalog.reduce((a, b) => (comparePep440(a, b) >= 0 ? a : b));
    const depthOfLine = Math.max(fixedDepth, lineDepth(version, catalog));
    if (highest !== version || depthOfLine === 0) continue;
    const catalogLines = new Set(catalog.map((v) => lineOf(v, depthOfLine)));
    for (const r of projects.get(c)!.releases) {
      if (!eligible(r) || comparePep440(r.version, highest) <= 0 || catalogLines.has(lineOf(r.version, depthOfLine))) continue;
      if (result.newLine === undefined || comparePep440(r.version, result.newLine) > 0) result.newLine = r.version;
    }
  }
  return result;
}

/**
 * The .NET versions of the catalog (plan 10i): the whole numbers (`10`) of its `build` options' variants, each the target
 * framework `net10.0` of a generated project.
 */
export function catalogDotnetMajors(files: CatalogFile[]): number[] {
  const majors = new Set<number>();
  for (const f of files) {
    if (f.option.step !== 'build') continue;
    for (const variant of f.option.versions ?? []) if (/^\d+$/.test(variant.version)) majors.add(Number(variant.version));
  }
  return [...majors].sort((a, b) => a - b);
}

/**
 * The options a project with `optionId` has for certain (plan 10i, the rule RESTRICTIVE_LICENCE_OPTIONS): itself,
 * the only option of a `requiresAnyOf`, and for a hidden option, which only `autoInclude` adds, the options that add it.
 */
export function optionsWith(files: CatalogFile[], optionId: string): Set<string> {
  const byId = new Map(files.map((f) => [f.option.id, f.option]));
  const found = new Set<string>();
  const add = (id: string): void => {
    if (found.has(id)) return;
    found.add(id);
    const option = byId.get(id);
    for (const c of option?.constraints ?? []) if (c.type === 'requiresAnyOf' && c.options.length === 1) add(c.options[0]!);
    if (option?.status !== 'hidden') return;
    const sources = files.flatMap((f) =>
      (f.option.autoInclude ?? []).flatMap((a) => (typeof a === 'string' ? (a === id ? [[f.option.id]] : []) : a.option === id ? [[f.option.id, ...((a.ifSelected ?? []).length === 1 ? a.ifSelected! : [])]] : [])),
    );
    // Several ways to add it: only what every one of them has.
    for (const source of sources[0] ?? []) if (sources.every((s) => s.includes(source))) add(source);
  };
  add(optionId);
  return found;
}

/** Whether a release has assets for `net<major>.0`; undefined when it declares no target framework at all. */
function supportsDotnet(release: NugetRelease | undefined, major: number): boolean | undefined {
  if (release === undefined || release.groups.length === 0) return undefined;
  return nearestFramework(release.groups.map((g) => g.framework), major) !== undefined;
}

/**
 * The NuGet counterpart of `evaluatePypi` (plan 10i): the same line rules (R-P5, R-P6, R-P14) in NuGet order, with
 * candidates that are listed, not deprecated and no pre-release, the G11 holdback on the publication date, no release
 * that drops a target framework the catalog version supports, and no release, on the line or on a newer one, whose
 * licence the rules of the harness audit do not allow (R-C23).
 */
async function evaluateNuget(
  group: Group,
  catalogVersions: Map<string, Set<string>>,
  client: NugetClient | undefined,
  dotnetMajors: number[],
  files: CatalogFile[],
  options: CheckOptions,
): Promise<Evaluation> {
  const { coordinates, version, lines } = group;
  const known = (c: string): string[] => [...(catalogVersions.get(c) ?? [version])];
  const errors: string[] = [];
  const lineNumbers = (l: string): number => l.split('.').length;
  for (const l of lines) {
    if (lineOf(version, lineNumbers(l)) !== l) errors.push(`version ${version} is not on its versionLine ${l}`);
  }
  if (client === undefined) return { heldBack: [], errors: [...errors, 'no NuGet client'].sort() };
  const fixedDepth = Math.max(0, ...lines.map(lineNumbers));
  const packages = new Map<string, NugetPackageInfo>();
  await Promise.all(
    coordinates.map(async (c) => {
      try {
        packages.set(c, await client.package(c));
      } catch (error) {
        errors.push(`${c}: ${errorText(error)}`);
      }
    }),
  );
  if (errors.length > 0) return { heldBack: [], errors: errors.sort() };

  const releaseIn = (c: string, v: string): NugetRelease | undefined => packages.get(c)!.releases.find((r) => r.version === normalizeNugetVersion(v));
  const eligible = (r: NugetRelease): boolean => r.listed && r.deprecation === undefined && !isNugetPreRelease(r.version);
  const depth = Math.max(fixedDepth, ...coordinates.map((c) => lineDepth(version, known(c))));
  const perCoordinate = new Map<string, string[]>();
  let common: Set<string> | undefined;
  for (const c of coordinates) {
    const higher = known(c).filter((v) => compareNugetVersions(v, version) > 0);
    const candidates = packages
      .get(c)!
      .releases.filter(
        (r) =>
          eligible(r) &&
          compareNugetVersions(r.version, version) > 0 &&
          lineOf(r.version, depth) === lineOf(version, depth) &&
          higher.every((h) => compareNugetVersions(r.version, h) < 0),
      )
      .map((r) => r.version);
    perCoordinate.set(c, candidates);
    common = new Set(common === undefined ? candidates : candidates.filter((v) => common!.has(v)));
  }

  const result: Evaluation = { heldBack: [], errors: [] };
  const newest = (list: string[]): string | undefined => [...list].sort(compareNugetVersions).at(-1);
  if (coordinates.length > 1) {
    const newestEach = coordinates.map((c) => [c, newest(perCoordinate.get(c)!) ?? version] as const);
    if (new Set(newestEach.map(([, v]) => v)).size > 1) {
      result.notes = [
        `the packages of this group differ: ${newestEach.map(([c, v]) => `${c} ${v}`).join(', ')}; the group moves only to a version every package has`,
      ];
    }
  }

  // A package with a restrictive licence is allowed only with its own option (RESTRICTIVE_LICENCE_OPTIONS).
  const sets = [...new Set(group.targets.map((t) => t.optionId))].map((id) => optionsWith(files, id));
  const chosen = new Set([...(sets[0] ?? [])].filter((id) => sets.every((s) => s.has(id))));
  const licenceProblem = async (ids: string[], v: string): Promise<LicenceHeldRelease | undefined> => {
    for (const c of ids) {
      const release = releaseIn(c, v);
      if (release === undefined) continue;
      const verdict = await releaseLicence(client, c, release, dotnetMajors, chosen);
      if (verdict.problem !== undefined) return { version: v, licence: verdict.licence, problem: verdict.problem };
    }
    return undefined;
  };

  let newLine: string | undefined;
  for (const c of coordinates) {
    const catalog = known(c);
    const highest = catalog.reduce((a, b) => (compareNugetVersions(a, b) >= 0 ? a : b));
    const depthOfLine = Math.max(fixedDepth, lineDepth(version, catalog));
    if (highest !== version || depthOfLine === 0) continue;
    const catalogLines = new Set(catalog.map((v) => lineOf(v, depthOfLine)));
    for (const r of packages.get(c)!.releases) {
      if (!eligible(r) || compareNugetVersions(r.version, highest) <= 0 || catalogLines.has(lineOf(r.version, depthOfLine))) continue;
      if (newLine === undefined || compareNugetVersions(r.version, newLine) > 0) newLine = r.version;
    }
  }

  try {
    for (const candidate of [...(common ?? [])].sort((a, b) => compareNugetVersions(b, a))) {
      let held: FrameworksHeldRelease | undefined;
      const dates: (string | undefined)[] = [];
      for (const c of coordinates) {
        const current = releaseIn(c, version);
        const next = releaseIn(c, candidate)!;
        dates.push(next.publishedAt);
        const drops = dotnetMajors.filter((m) => supportsDotnet(current, m) !== false && supportsDotnet(next, m) === false);
        if (drops.length > 0 && held === undefined) held = { version: candidate, frameworks: next.groups.map((g) => g.framework), drops: drops.map((m) => `net${m}.0`) };
      }
      if (held !== undefined) {
        (result.targetFrameworks ??= []).push(held);
        continue;
      }
      const knownDates = dates.filter((d): d is string => d !== undefined).sort();
      const latest = knownDates[knownDates.length - 1];
      const complete = knownDates.length === dates.length && latest !== undefined;
      if (!complete || staleness(latest, options.today).ageDays < options.minAgeDays) {
        result.heldBack.push(complete ? { version: candidate, releasedAt: latest } : { version: candidate });
        continue;
      }
      const licence = await licenceProblem(coordinates, candidate);
      if (licence !== undefined) {
        (result.licence ??= []).push(licence);
        continue;
      }
      result.proposed = candidate;
      result.proposedReleasedAt = latest;
      break;
    }
    if (newLine !== undefined) {
      const licence = await licenceProblem(coordinates, newLine);
      if (licence === undefined) result.newLine = newLine;
      else (result.licence ??= []).push({ ...licence, newLine: true });
    }
  } catch (error) {
    // A licence finding made before the failure stays: a failed check must not hide it (R-C23).
    return { heldBack: [], ...(result.licence === undefined ? {} : { licence: result.licence }), errors: [errorText(error)] };
  }
  return result;
}

function statusOf(group: Group, evaluation: Evaluation): GroupStatus {
  if (evaluation.errors.length > 0) return 'error';
  if (evaluation.proposed === undefined) {
    if (evaluation.heldBack.length > 0) return 'held-back';
    if ((evaluation.licence ?? []).some((l) => l.newLine !== true)) return 'licence';
    if ((evaluation.targetFrameworks ?? []).length > 0) return 'target-frameworks';
    if ((evaluation.engines ?? []).length > 0) return 'engines';
    return (evaluation.requiresPython ?? []).length > 0 ? 'requires-python' : 'up-to-date';
  }
  if (group.holds.length > 0) return 'held';
  if (group.pinOnly) return 'pin';
  return 'bump';
}

function withoutUndefined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

/** Checks every catalog version against Maven Central (through `client`) and returns a deterministic report. */
export async function checkFreshness(files: CatalogFile[], client: MavenClient, options: CheckOptions): Promise<FreshnessReport> {
  const collected = collectTargets(files, options.packageRegistry ?? 'npm');
  const { groups, unchecked } = groupTargets(collected.targets);

  const catalogVersions = new Map<string, Set<string>>();
  for (const t of collected.targets) {
    for (const c of t.coordinates) catalogVersions.set(c, (catalogVersions.get(c) ?? new Set()).add(t.version));
  }
  const hasNpm = collected.targets.some((t) => t.registry === 'npm');
  const nodeMajors = hasNpm ? catalogNodeMajors(files) : [];
  const hasPypi = collected.targets.some((t) => t.registry === 'pypi');
  const pythonMinors = hasPypi ? catalogPythonMinors(files) : [];
  const hasNuget = collected.targets.some((t) => t.registry === 'nuget');
  const dotnetMajors = hasNuget ? catalogDotnetMajors(files) : [];

  const results = await Promise.all(
    groups.map(async (group): Promise<GroupResult> => {
      const evaluation =
        group.registry === 'npm'
          ? await evaluateNpm(group.coordinates, group.version, group.lines, catalogVersions, options.npm, nodeMajors, options)
          : group.registry === 'pypi'
            ? await evaluatePypi(group.coordinates, group.version, group.lines, catalogVersions, options.pypi, pythonMinors, options)
            : group.registry === 'nuget'
              ? await evaluateNuget(group, catalogVersions, options.nuget, dotnetMajors, files, options)
              : await evaluate(group.coordinates, group.version, group.lines, catalogVersions, client, options);
      return withoutUndefined({
        status: statusOf(group, evaluation),
        version: group.version,
        coordinates: group.coordinates,
        proposed: evaluation.proposed,
        proposedReleasedAt: evaluation.proposedReleasedAt,
        heldBack: evaluation.heldBack,
        newLine: evaluation.newLine,
        holds: group.holds,
        errors: evaluation.errors,
        targets: group.targets.map((t) =>
          withoutUndefined({
            optionId: t.optionId,
            variantLabel: t.variantLabel,
            kind: t.kind,
            file: t.file,
            path: t.path,
            coordinate: t.kind === 'artifact' || t.kind === 'package' ? t.coordinates[0] : undefined,
            pin: t.pin,
            prefix: t.prefix,
          }),
        ),
        registry: group.registry,
        engines: (evaluation.engines ?? []).length > 0 ? evaluation.engines : undefined,
        requiresPython: (evaluation.requiresPython ?? []).length > 0 ? evaluation.requiresPython : undefined,
        targetFrameworks: (evaluation.targetFrameworks ?? []).length > 0 ? evaluation.targetFrameworks : undefined,
        licence: (evaluation.licence ?? []).length > 0 ? evaluation.licence : undefined,
        notes: evaluation.notes,
      });
    }),
  );

  const generatorPins = await Promise.all(
    (options.generatorPins ?? []).map(async (pin): Promise<GeneratorPinResult> => {
      if (pin.groupId === undefined || pin.artifactId === undefined) {
        return withoutUndefined({ key: pin.key, version: pin.version, status: 'not-checked', heldBack: [], errors: [], note: pin.notOnCentral });
      }
      const coordinate = coordinateOf(pin.groupId, pin.artifactId);
      const evaluation = await evaluate([coordinate], pin.version, [], new Map(), client, options);
      const status =
        evaluation.errors.length > 0
          ? 'error'
          : evaluation.proposed !== undefined
            ? 'bump'
            : evaluation.heldBack.length > 0
              ? 'held-back'
              : 'up-to-date';
      return withoutUndefined({ key: pin.key, version: pin.version, coordinate, status, ...evaluation });
    }),
  );

  const stale = files
    .map((f) => ({ optionId: f.option.id, verifiedAt: f.option.verifiedAt, ageDays: staleness(f.option.verifiedAt, options.today) }))
    .filter((s) => s.ageDays.stale)
    .map((s) => ({ optionId: s.optionId, verifiedAt: s.verifiedAt, ageDays: s.ageDays.ageDays }))
    .sort((a, b) => (a.optionId < b.optionId ? -1 : a.optionId > b.optionId ? 1 : 0));

  const order = (u: UncheckedVersion): string => `${u.optionId}\u0000${u.variantLabel}\u0000${u.version}`;
  const hasMaven = collected.targets.some((t) => t.registry === undefined && t.kind !== 'display');
  return {
    today: options.today,
    minAgeDays: options.minAgeDays,
    ...(hasNpm ? { registries: hasMaven ? ['maven', 'npm'] : ['npm'], nodeMajors } : {}),
    ...(hasPypi ? { registries: hasMaven ? ['maven', 'pypi'] : ['pypi'], pythonMinors } : {}),
    ...(hasNuget ? { registries: hasMaven ? ['maven', 'nuget'] : ['nuget'], targetFrameworks: dotnetMajors.map((m) => `net${m}.0`) } : {}),
    groups: results,
    generatorPins,
    unchecked: [...collected.unchecked, ...unchecked].sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0)),
    stale,
  };
}
