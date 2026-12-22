import type { Language, MavenArtifact, NpmPackage, NuGetPackage, VersionVariant } from './types.ts';

/**
 * What a version variant adds to the generated build file, in one place for every language (audit P1-3): the complexity
 * score, the Compare table and the Summary read it, so a new ecosystem is one more `case` here and the compiler names
 * every place that has to format it.
 * - `dependency`: a direct dependency of the project;
 * - `plugin`: a Maven build plugin or a tool engine it runs (`MavenArtifact.plugin`), not a dependency;
 * - `pin`: a Maven version pin only (`MavenArtifact.managedOnly`), not a dependency.
 */
export type DependencyRole = 'dependency' | 'plugin' | 'pin';

export type VariantDependency =
  | {
      ecosystem: 'maven';
      /** `groupId:artifactId`: one dependency however many options add it. */
      key: string;
      role: DependencyRole;
      artifact: MavenArtifact;
    }
  | {
      ecosystem: 'npm' | 'pypi';
      /** The package name (PyPI: normalized as PEP 503 does, so `Foo_Bar` and `foo-bar` are one project). */
      key: string;
      role: 'dependency';
      pkg: NpmPackage;
    }
  | {
      ecosystem: 'nuget';
      /** The package id in lower case: NuGet ids are case-insensitive. */
      key: string;
      role: 'dependency';
      pkg: NuGetPackage;
    };

export type Ecosystem = VariantDependency['ecosystem'];

/** Exhaustiveness guard of a `switch` over `Language` or `Ecosystem`: a new member fails to compile here. */
export function assertNever(value: never): never {
  throw new Error(`unknown value ${String(value)}`);
}

const pep503 = (name: string): string => name.toLowerCase().replace(/[-_.]+/g, '-');

/** Every artifact or package of `variant` in catalog order, tagged with its role; `language` is the catalog's. */
export function variantDependencies(variant: VersionVariant, language: Language): VariantDependency[] {
  switch (language) {
    case 'java':
      return variant.artifacts.map((artifact) => ({
        ecosystem: 'maven',
        key: `${artifact.groupId}:${artifact.artifactId}`,
        role: artifact.plugin === true ? 'plugin' : artifact.managedOnly === true ? 'pin' : 'dependency',
        artifact,
      }));
    case 'typescript':
      return (variant.packages ?? []).map((pkg) => ({ ecosystem: 'npm', key: pkg.name, role: 'dependency', pkg }));
    case 'python':
      return (variant.packages ?? []).map((pkg) => ({ ecosystem: 'pypi', key: pep503(pkg.name), role: 'dependency', pkg }));
    case 'csharp':
      return (variant.nuget ?? []).map((pkg) => ({ ecosystem: 'nuget', key: pkg.id.toLowerCase(), role: 'dependency', pkg }));
    default:
      return assertNever(language);
  }
}

/** The direct dependencies of `variant` (version pins and build plugins excluded). */
export function directDependencies(variant: VersionVariant, language: Language): VariantDependency[] {
  return variantDependencies(variant, language).filter((d) => d.role === 'dependency');
}

