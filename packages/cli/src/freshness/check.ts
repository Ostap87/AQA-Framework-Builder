import { staleness } from '@fb/engine';
import type { MavenClient } from './maven.ts';
import type { NpmClient, NpmPackument } from './npm.ts';
import { compareNpmVersions, continuesPreRelease, isNpmPreRelease, supportsNodeMajor } from './semver.ts';
import { collectTargets, coordinateOf, groupTargets } from './targets.ts';
import type { CatalogFile, Group, UncheckedVersion } from './targets.ts';
import { compareVersions, isPreRelease, lineDepth, lineOf, sameQualifier } from './version.ts';

/** `engines` (plan 7i2): every newer release on the line drops a Node.js major the catalog supports. */
export type GroupStatus = 'bump' | 'up-to-date' | 'held-back' | 'pin' | 'held' | 'error' | 'engines';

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
  /** `npm` for npm packages (plan 7i2); absent: Maven. */
  registry?: 'npm';
  /** npm: newer releases skipped for `engines.node` (R-T604); absent when none. */
  engines?: EnginesHeldRelease[];
  /** npm: packages of the group whose newest release differs (R-T605); absent when none. */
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
  /** The registries checked when the catalog has npm packages (plan 7i2), e.g. `['npm']`; absent: Maven only. */
  registries?: string[];
  /** The Node.js majors of the catalog's `build` options that the npm `engines` check keeps (plan 7i2). */
  nodeMajors?: number[];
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
}

interface Evaluation {
  proposed?: string;
  proposedReleasedAt?: string;
  heldBack: HeldBackRelease[];
  newLine?: string;
  errors: string[];
  engines?: EnginesHeldRelease[];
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
    return latest === undefined || compareNpmVersions(v, latest) <= 0 || compareNpmVersions(version, latest) >= 0;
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

function statusOf(group: Group, evaluation: Evaluation): GroupStatus {
  if (evaluation.errors.length > 0) return 'error';
  if (evaluation.proposed === undefined) {
    if (evaluation.heldBack.length > 0) return 'held-back';
    return (evaluation.engines ?? []).length > 0 ? 'engines' : 'up-to-date';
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
  const collected = collectTargets(files);
  const { groups, unchecked } = groupTargets(collected.targets);

  const catalogVersions = new Map<string, Set<string>>();
  for (const t of collected.targets) {
    for (const c of t.coordinates) catalogVersions.set(c, (catalogVersions.get(c) ?? new Set()).add(t.version));
  }
  const hasNpm = collected.targets.some((t) => t.registry === 'npm');
  const nodeMajors = hasNpm ? catalogNodeMajors(files) : [];

  const results = await Promise.all(
    groups.map(async (group): Promise<GroupResult> => {
      const evaluation =
        group.registry === 'npm'
          ? await evaluateNpm(group.coordinates, group.version, group.lines, catalogVersions, options.npm, nodeMajors, options)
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
    groups: results,
    generatorPins,
    unchecked: [...collected.unchecked, ...unchecked].sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0)),
    stale,
  };
}
