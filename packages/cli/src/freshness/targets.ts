import type { Option } from '@fb/engine';
import { PACKAGE_MANAGER_PACKAGES } from './npm.ts';
import { PYPI_PACKAGE_MANAGER_PACKAGES } from './pypi.ts';

/**
 * The registry of a catalog's packages (plans 9i, N3, and 10i), from catalog.json `language`: npm for TypeScript, PyPI for
 * Python, nuget.org for C#.
 */
export type PackageRegistry = 'npm' | 'pypi' | 'nuget';

/** The registry of the packages of a catalog in `language`. */
export function packageRegistryOf(language: string): PackageRegistry {
  return language === 'python' ? 'pypi' : language === 'csharp' ? 'nuget' : 'npm';
}

/** One option file of the catalog: its path relative to the catalog folder (`/` separators), text and parsed value. */
export interface CatalogFile {
  path: string;
  text: string;
  option: Option;
}

/**
 * One version scalar of the catalog:
 * - `artifact`: an artifact's own `version`, or a Gradle plugin's `version` (plan 6b; its coordinate is the plugin
 *   marker `<id>:<id>.gradle.plugin` of the Gradle Plugin Portal);
 * - `variant`: a variant's `version` that its artifacts without an own version inherit (`coordinates` lists them);
 * - `display`: a variant's `version` that no artifact inherits (every artifact `bomManaged` or explicit): it only
 *   mirrors another version and follows the group it is linked to;
 * - `package` (plan 7i2): an npm package's `version`, or the version of a variant's `packageManager` (`pnpm@<v>`,
 *   whose `prefix` the scalar keeps), checked on the npm registry (`registry: 'npm'`); in a Python catalog a PyPI
 *   package or the `uv@<v>`, `poetry@<v>`, `pip@<v>` of a `packageManager`, checked on PyPI (`registry: 'pypi'`, plan 9i);
 *   in a C# catalog a NuGet package (`registry: 'nuget'`, plan 10i).
 */
export interface Target {
  id: string;
  file: string;
  optionId: string;
  variantIndex: number;
  variantLabel: string;
  artifactIndex?: number;
  kind: 'artifact' | 'variant' | 'display' | 'package';
  version: string;
  /** `groupId:artifactId` the version applies to (none for a display target); the npm package name of a package. */
  coordinates: string[];
  /** `npm`, `pypi` or `nuget` for a package target (plans 7i2, 9i, 10i); absent: Maven Central or the Gradle Plugin Portal. */
  registry?: PackageRegistry;
  /** Text before the version in the scalar (`pnpm@` of a `packageManager`); absent: the scalar is the version. */
  prefix?: string;
  /** Display target of a variant with packages (plan 7i2): the package targets of the variant with its version. */
  samePackageIds?: string[];
  /** Every artifact behind the target is a `managedOnly` pin. */
  pin: boolean;
  hold?: string;
  /** `versionLine` of the artifact or variant (R-P14). */
  line?: string;
  /** Display target: the version of an explicit artifact of the same variant equals the display version. */
  sameVariantArtifactId?: string;
  /** Display target: `groupId`s of the variant's `bomManaged` artifacts. */
  bomGroupIds: string[];
  /** A Gradle plugin with `followsVariant`: the id of its variant's target, which keeps one version with it. */
  follows?: string;
  /** YAML path of the scalar. */
  path: (string | number)[];
}

/** A set of targets that must keep one version (R-P4). */
export interface Group {
  version: string;
  targets: Target[];
  coordinates: string[];
  holds: string[];
  /** Distinct `versionLine` values of the members, sorted. */
  lines: string[];
  pinOnly: boolean;
  /** `npm`, `pypi` or `nuget` when the members are packages (plans 7i2, 9i, 10i). */
  registry?: PackageRegistry;
}

/** A variant version with nothing to check: no artifacts, or a display version that mirrors no catalog version. */
export interface UncheckedVersion {
  optionId: string;
  variantLabel: string;
  version: string;
  reason: 'no-artifacts' | 'unlinked-display';
}

export function coordinateOf(groupId: string, artifactId: string): string {
  return `${groupId}:${artifactId}`;
}

/** The plugin marker artifact of a Gradle plugin id (https://docs.gradle.org/current/userguide/plugins.html). */
export function pluginMarkerOf(pluginId: string): string {
  return coordinateOf(pluginId, `${pluginId}.gradle.plugin`);
}

export function collectTargets(files: CatalogFile[], registry: PackageRegistry = 'npm'): { targets: Target[]; unchecked: UncheckedVersion[] } {
  const targets: Target[] = [];
  const unchecked: UncheckedVersion[] = [];
  // NuGet ids are case-insensitive: every spelling of an id counts as the first one, so it stays one coordinate.
  const nugetIds = new Map<string, string>();
  for (const file of files) {
    const option = file.option;
    (option.versions ?? []).forEach((variant, vi) => {
      const artifacts = variant.artifacts ?? [];
      const base = { file: file.path, optionId: option.id, variantIndex: vi, variantLabel: variant.label };
      const inheriting = artifacts.filter((a) => a.bomManaged !== true && a.version === undefined);
      const variantId = `${file.path}#${vi}`;
      artifacts.forEach((a, ai) => {
        if (a.bomManaged === true || a.version === undefined) return;
        targets.push({
          ...base,
          id: `${variantId}.${ai}`,
          artifactIndex: ai,
          kind: 'artifact',
          version: a.version,
          coordinates: [coordinateOf(a.groupId, a.artifactId)],
          pin: a.managedOnly === true,
          ...(a.versionHold === undefined ? {} : { hold: a.versionHold }),
          ...(a.versionLine === undefined ? {} : { line: a.versionLine }),
          bomGroupIds: [],
          path: ['versions', vi, 'artifacts', ai, 'version'],
        });
      });
      (variant.gradlePlugins ?? []).forEach((p, pi) => {
        if (p.version === undefined) return;
        targets.push({
          ...base,
          id: `${variantId}.plugin${pi}`,
          kind: 'artifact',
          version: p.version,
          coordinates: [pluginMarkerOf(p.id)],
          pin: false,
          bomGroupIds: [],
          ...(p.followsVariant === true ? { follows: variantId } : {}),
          path: ['versions', vi, 'gradlePlugins', pi, 'version'],
        });
      });
      const hold = {
        ...(variant.versionHold === undefined ? {} : { hold: variant.versionHold }),
        ...(variant.versionLine === undefined ? {} : { line: variant.versionLine }),
      };
      const path = ['versions', vi, 'version'];
      // Packages (plans 7i2, 9i): `packages` and `packageManager` are npm or PyPI by the catalog's language, `artifacts` Maven;
      // `nuget` (plan 10i) holds the packages of a C# catalog.
      const packageTargets: Target[] = [];
      (variant.packages ?? []).forEach((p, pi) => {
        packageTargets.push({
          ...base,
          id: `${variantId}.package${pi}`,
          kind: 'package',
          registry,
          version: p.version,
          coordinates: [p.name],
          pin: false,
          bomGroupIds: [],
          path: ['versions', vi, 'packages', pi, 'version'],
        });
      });
      (variant.transitivePins ?? []).forEach((p, pi) => {
        packageTargets.push({
          ...base,
          id: `${variantId}.transitive${pi}`,
          kind: 'package',
          registry,
          version: p.version,
          coordinates: [p.name],
          pin: true,
          bomGroupIds: [],
          path: ['versions', vi, 'transitivePins', pi, 'version'],
        });
      });
      if (registry === 'nuget') {
        (variant.nuget ?? []).forEach((p, pi) => {
          const key = p.id.toLowerCase();
          if (!nugetIds.has(key)) nugetIds.set(key, p.id);
          packageTargets.push({
            ...base,
            id: `${variantId}.nuget${pi}`,
            kind: 'package',
            registry,
            version: p.version,
            coordinates: [nugetIds.get(key)!],
            pin: false,
            bomGroupIds: [],
            path: ['versions', vi, 'nuget', pi, 'version'],
          });
        });
      }
      const manager = variant.packageManager === undefined ? null : /^([a-z]+)@(.+)$/.exec(variant.packageManager);
      const managerPackage = manager === null ? undefined : (registry === 'pypi' ? PYPI_PACKAGE_MANAGER_PACKAGES : PACKAGE_MANAGER_PACKAGES)[manager[1]!];
      if (manager !== null && managerPackage !== undefined) {
        packageTargets.push({
          ...base,
          id: `${variantId}.packageManager`,
          kind: 'package',
          registry,
          version: manager[2]!,
          coordinates: [managerPackage],
          prefix: `${manager[1]!}@`,
          pin: false,
          bomGroupIds: [],
          path: ['versions', vi, 'packageManager'],
        });
      }
      targets.push(...packageTargets);
      if (artifacts.length === 0 && packageTargets.length > 0) {
        targets.push({
          ...base,
          ...hold,
          id: variantId,
          kind: 'display',
          version: variant.version,
          coordinates: [],
          pin: false,
          samePackageIds: packageTargets.filter((t) => t.version === variant.version).map((t) => t.id),
          bomGroupIds: [],
          path,
        });
      } else if (inheriting.length > 0) {
        targets.push({
          ...base,
          ...hold,
          id: variantId,
          kind: 'variant',
          version: variant.version,
          coordinates: [...new Set(inheriting.map((a) => coordinateOf(a.groupId, a.artifactId)))].sort(),
          pin: inheriting.every((a) => a.managedOnly === true),
          bomGroupIds: [],
          path,
        });
      } else if (artifacts.length === 0) {
        unchecked.push({ optionId: option.id, variantLabel: variant.label, version: variant.version, reason: 'no-artifacts' });
      } else {
        const same = artifacts.find((a) => a.bomManaged !== true && a.version === variant.version);
        targets.push({
          ...base,
          ...hold,
          id: variantId,
          kind: 'display',
          version: variant.version,
          coordinates: [],
          pin: false,
          ...(same === undefined ? {} : { sameVariantArtifactId: `${variantId}.${artifacts.indexOf(same)}` }),
          bomGroupIds: [...new Set(artifacts.filter((a) => a.bomManaged === true).map((a) => a.groupId))].sort(),
          path,
        });
      }
    });
  }
  return { targets, unchecked };
}

/**
 * Joins targets that must keep one version: one coordinate in one version anywhere in the catalog, and a display
 * version with the artifact of its own variant that has that version or, failing that, with every target of the same
 * version whose coordinates share a `groupId` with the variant's `bomManaged` artifacts, and a Gradle plugin with
 * `followsVariant` with its variant's target. Display targets that link to
 * nothing are returned as `unchecked`.
 */
export function groupTargets(targets: Target[]): { groups: Group[]; unchecked: UncheckedVersion[] } {
  const parent = new Map<string, string>(targets.map((t) => [t.id, t.id]));
  const find = (id: string): string => {
    let root = id;
    while (parent.get(root) !== root) root = parent.get(root)!;
    parent.set(id, root);
    return root;
  };
  const union = (a: string, b: string): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb < ra ? ra : rb, rb < ra ? rb : ra);
  };

  const byCoordinateVersion = new Map<string, string>();
  for (const t of targets) {
    for (const c of t.coordinates) {
      const key = `${c}@${t.version}`;
      const first = byCoordinateVersion.get(key);
      if (first === undefined) byCoordinateVersion.set(key, t.id);
      else union(first, t.id);
    }
  }

  const unchecked: UncheckedVersion[] = [];
  const linked = new Set<string>();
  const ids = new Set(targets.map((t) => t.id));
  for (const t of targets) {
    if (t.follows === undefined || !ids.has(t.follows)) continue;
    union(t.follows, t.id);
    linked.add(t.follows);
  }
  for (const t of targets) {
    if (t.kind !== 'display') continue;
    if (t.samePackageIds !== undefined) {
      for (const id of t.samePackageIds) union(id, t.id);
      if (t.samePackageIds.length > 0) linked.add(t.id);
      else unchecked.push({ optionId: t.optionId, variantLabel: t.variantLabel, version: t.version, reason: 'unlinked-display' });
      continue;
    }
    if (t.sameVariantArtifactId !== undefined) {
      union(t.sameVariantArtifactId, t.id);
      linked.add(t.id);
      continue;
    }
    for (const other of targets) {
      if (other.kind === 'display' || other.version !== t.version) continue;
      if (other.coordinates.some((c) => t.bomGroupIds.includes(c.slice(0, c.indexOf(':'))))) {
        union(other.id, t.id);
        linked.add(t.id);
      }
    }
    if (!linked.has(t.id)) {
      unchecked.push({ optionId: t.optionId, variantLabel: t.variantLabel, version: t.version, reason: 'unlinked-display' });
    }
  }

  const text = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
  const byRoot = new Map<string, Target[]>();
  for (const t of targets) {
    if (t.kind === 'display' && !linked.has(t.id)) continue;
    const root = find(t.id);
    byRoot.set(root, [...(byRoot.get(root) ?? []), t]);
  }
  const groups = [...byRoot.values()].map((members): Group => {
    members.sort((a, b) => text(a.id, b.id));
    const versioned = members.filter((m) => m.kind !== 'display');
    const packageRegistry = versioned.find((m) => m.registry !== undefined)?.registry;
    return {
      version: members[0]!.version,
      targets: members,
      coordinates: [...new Set(versioned.flatMap((m) => m.coordinates))].sort(),
      holds: [...new Set(members.flatMap((m) => (m.hold === undefined ? [] : [m.hold])))].sort(),
      lines: [...new Set(members.flatMap((m) => (m.line === undefined ? [] : [m.line])))].sort(),
      pinOnly: versioned.every((m) => m.pin),
      ...(packageRegistry === undefined ? {} : { registry: packageRegistry }),
    };
  });
  groups.sort((a, b) => text(a.coordinates[0] ?? '', b.coordinates[0] ?? '') || text(a.version, b.version));
  return { groups, unchecked };
}
