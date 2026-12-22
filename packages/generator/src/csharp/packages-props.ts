/**
 * `Directory.Packages.props` of a C# project (plan 10a, Central Package Management): the one place with package
 * versions. The `nuget` packages of every resolved option, once per id (NuGet ids are case-insensitive; the catalog
 * validation already rejects two versions of one id), sorted by id (ordinal, case-insensitive). The project files list
 * the same ids as `<PackageReference>` without versions (`csproj.ts`).
 */
import type { NuGetPackage, ResolvedProject } from '@fb/engine';

/**
 * Packages the shared framework of `net10.0` / `net11.0` already contains (the SDK prunes them; a direct reference
 * gives NU1510 on `net11.0`, R-C18/R-C29). A catalog option must never add one of them.
 */
export const SHARED_FRAMEWORK_PACKAGES: readonly string[] = [
  'Microsoft.Extensions.Caching.Abstractions',
  'Microsoft.Extensions.Configuration.Abstractions',
  'Microsoft.Extensions.DependencyInjection.Abstractions',
  'Microsoft.Extensions.Diagnostics.Abstractions',
  'Microsoft.Extensions.FileProviders.Abstractions',
  'Microsoft.Extensions.Hosting.Abstractions',
  'Microsoft.Extensions.Logging.Abstractions',
  'Microsoft.Extensions.Options',
  'Microsoft.Extensions.Primitives',
  'System.Text.Json',
];

const sharedFramework = new Set(SHARED_FRAMEWORK_PACKAGES.map((id) => id.toLowerCase()));

const byId = (a: NuGetPackage, b: NuGetPackage): number => {
  const x = a.id.toLowerCase();
  const y = b.id.toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
};

/** The NuGet packages of a resolved project: once per id (the first spelling wins), sorted by id. */
export function csPackagesOf(resolved: ResolvedProject): NuGetPackage[] {
  const packages = new Map<string, NuGetPackage>();
  for (const { option, variant } of resolved.options) {
    for (const pkg of variant.nuget ?? []) {
      const key = pkg.id.toLowerCase();
      if (sharedFramework.has(key)) {
        throw new Error(`Option "${option.id}" adds ${pkg.id}, which the .NET shared framework already contains (R-C29).`);
      }
      const known = packages.get(key);
      if (known === undefined) packages.set(key, { id: pkg.id, version: pkg.version });
      else if (known.version !== pkg.version) {
        throw new Error(`Two versions of the NuGet package ${pkg.id}: ${known.version} and ${pkg.version} (option "${option.id}").`);
      }
    }
  }
  return [...packages.values()].sort(byId);
}

export function buildPackagesProps(packages: NuGetPackage[]): string {
  return [
    '<Project>',
    '  <!-- Central Package Management: every package version of the solution is here; the project files name the packages only. -->',
    '  <PropertyGroup>',
    '    <ManagePackageVersionsCentrally>true</ManagePackageVersionsCentrally>',
    '  </PropertyGroup>',
    '  <ItemGroup>',
    ...packages.map((p) => `    <PackageVersion Include="${p.id}" Version="${p.version}" />`),
    '  </ItemGroup>',
    '</Project>',
    '',
  ].join('\n');
}
