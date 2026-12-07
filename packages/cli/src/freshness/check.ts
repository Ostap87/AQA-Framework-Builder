import { staleness } from '@fb/engine';
import type { MavenClient } from './maven.ts';
import { collectTargets, coordinateOf, groupTargets } from './targets.ts';
import type { CatalogFile, Group, UncheckedVersion } from './targets.ts';
import { compareVersions, isPreRelease, lineDepth, lineOf, sameQualifier } from './version.ts';

export type GroupStatus = 'bump' | 'up-to-date' | 'held-back' | 'pin' | 'held' | 'error';

export interface HeldBackRelease {
  version: string;
  /** Undefined when Maven Central did not give a date. */
  releasedAt?: string;
}

export interface TargetRef {
  optionId: string;
  variantLabel: string;
  kind: 'artifact' | 'variant' | 'display';
  file: string;
  path: (string | number)[];
  /** `groupId:artifactId` of an artifact target. */
  coordinate?: string;
  pin: boolean;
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
  groups: GroupResult[];
  generatorPins: GeneratorPinResult[];
  unchecked: UncheckedVersion[];
  stale: StaleOption[];
}

export interface CheckOptions {
  today: string;
  minAgeDays: number;
  generatorPins?: GeneratorPin[];
}

interface Evaluation {
  proposed?: string;
  proposedReleasedAt?: string;
  heldBack: HeldBackRelease[];
  newLine?: string;
  errors: string[];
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

function statusOf(group: Group, evaluation: Evaluation): GroupStatus {
  if (evaluation.errors.length > 0) return 'error';
  if (evaluation.proposed === undefined) return evaluation.heldBack.length > 0 ? 'held-back' : 'up-to-date';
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

  const results = await Promise.all(
    groups.map(async (group): Promise<GroupResult> => {
      const evaluation = await evaluate(group.coordinates, group.version, group.lines, catalogVersions, client, options);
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
            coordinate: t.kind === 'artifact' ? t.coordinates[0] : undefined,
            pin: t.pin,
          }),
        ),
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
  return {
    today: options.today,
    minAgeDays: options.minAgeDays,
    groups: results,
    generatorPins,
    unchecked: [...collected.unchecked, ...unchecked].sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0)),
    stale,
  };
}
