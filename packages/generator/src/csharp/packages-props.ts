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

/**
 * Why a package that no test code uses is referenced (QA 10d L-7): exact id (lower case) -> the comment lines above its
 * `<PackageVersion>`, so whoever updates the packages knows when it may go.
 */
const PACKAGE_COMMENTS: Record<string, { with: string; lines: string[] }> = {
  // The option jwt (10f) pins the package too, for its own reason: the text is about the SQL Server driver only.
  'microsoft.bcl.cryptography': { with: 'microsoft.data.sqlclient', lines: [
    'A transitive pin (option mssql): Microsoft.Data.SqlClient 8.0.0 depends on a vulnerable version of this package',
    '(GHSA-jhxf-6qff-p2jg, CVE-2026-128145; NU1903 fails the build). Remove it and its PackageReference once',
    'Microsoft.Data.SqlClient depends on a fixed version (10.0.16 or later on net10.0, 11.0.1 or later on net11.0).',
  ] },
};

export function buildPackagesProps(packages: NuGetPackage[]): string {
  const ids = new Set(packages.map((p) => p.id.toLowerCase()));
  return [
    '<Project>',
    '  <!-- Central Package Management: every package version of the solution is here; the project files name the packages only. -->',
    '  <PropertyGroup>',
    '    <ManagePackageVersionsCentrally>true</ManagePackageVersionsCentrally>',
    '  </PropertyGroup>',
    '  <ItemGroup>',
    ...packages.flatMap((p) => {
      const known = PACKAGE_COMMENTS[p.id.toLowerCase()];
      const comment = known && ids.has(known.with) ? [...known.lines] : [];
      if (comment.length > 0 && ids.has('microsoft.identitymodel.jsonwebtokens')) {
        comment.push('The option jwt needs the pin too: keep it while Microsoft.IdentityModel.JsonWebTokens asks for a vulnerable version.');
      }
      return [
        ...comment.map((line, i) => `    ${i === 0 ? '<!-- ' : '     '}${line}${i === comment.length - 1 ? ' -->' : ''}`),
        `    <PackageVersion Include="${p.id}" Version="${p.version}" />`,
      ];
    }),
    '  </ItemGroup>',
    '</Project>',
    '',
  ].join('\n');
}
