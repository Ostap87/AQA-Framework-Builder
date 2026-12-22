/**
 * The test project file `tests/<Name>.Tests/<Name>.Tests.csproj` (plan 10a), built from the resolved options and the
 * files the templates produced, never templated: the packages come from `Directory.Packages.props` (`<PackageReference>`
 * without a version), the shared properties from `Directory.Build.props`.
 *
 * - `RootNamespace` is the project name without `.Tests`, so the namespaces follow the folders (`<Name>.Pages`).
 * - Global usings: `NUnit.Framework` and, with AwesomeAssertions or Shouldly, `AwesomeAssertions` / `Shouldly`.
 * - `RunSettingsFilePath` points `dotnet test` and the IDEs to `.runsettings` next to the project file.
 * - Every produced file of the project that is not C# (the settings, test data, demo pages) is copied to the build
 *   output, where the tests read it; the Snapshooter snapshots (`__snapshots__/`) stay next to their tests, where
 *   Snapshooter reads them.
 * - With Microsoft.Extensions.Configuration, `UserSecretsId` names the user secrets store of the project.
 */
import type { NuGetPackage } from '@fb/engine';
import type { CsLayout } from './layout.ts';

export interface CsprojInput {
  layout: CsLayout;
  packages: NuGetPackage[];
  has: Record<string, boolean>;
  /** Every output path generated so far (the repository-relative paths). */
  paths: Iterable<string>;
}

const byPath = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The project-relative paths of the files the build copies to its output. */
export function csContentFiles(layout: CsLayout, paths: Iterable<string>): string[] {
  const prefix = `${layout.testsDir}/`;
  const skip = new Set([`${layout.testsProject}.csproj`, '.runsettings']);
  return [...paths]
    .filter((p) => p.startsWith(prefix))
    .map((p) => p.slice(prefix.length))
    .filter((p) => !p.endsWith('.cs') && !skip.has(p) && !p.split('/').includes('__snapshots__'))
    .sort(byPath);
}

export function buildTestsCsproj({ layout, packages, has, paths }: CsprojInput): string {
  const lines = [
    '<Project Sdk="Microsoft.NET.Sdk">',
    '  <PropertyGroup>',
    `    <RootNamespace>${layout.name}</RootNamespace>`,
    '    <RunSettingsFilePath>$(MSBuildProjectDirectory)/.runsettings</RunSettingsFilePath>',
  ];
  if (has['ms-configuration']) lines.push(`    <UserSecretsId>${layout.name}.Tests</UserSecretsId>`);
  lines.push('  </PropertyGroup>', '  <ItemGroup>');
  for (const pkg of packages) lines.push(`    <PackageReference Include="${pkg.id}" />`);
  lines.push('  </ItemGroup>', '  <ItemGroup>', '    <Using Include="NUnit.Framework" />');
  if (has['awesome-assertions']) lines.push('    <Using Include="AwesomeAssertions" />');
  if (has['shouldly']) lines.push('    <Using Include="Shouldly" />');
  lines.push('  </ItemGroup>');
  const content = csContentFiles(layout, paths);
  if (content.length > 0) {
    lines.push('  <ItemGroup>');
    for (const file of content) lines.push(`    <None Update="${file}" CopyToOutputDirectory="PreserveNewest" />`);
    lines.push('  </ItemGroup>');
  }
  lines.push('</Project>', '');
  return lines.join('\n');
}
