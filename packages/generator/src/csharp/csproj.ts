/**
 * The test project file `tests/<Name>.Tests/<Name>.Tests.csproj` (plan 10a), built from the resolved options and the
 * files the templates produced, never templated: the packages come from `Directory.Packages.props` (`<PackageReference>`
 * without a version), the shared properties from `Directory.Build.props`.
 *
 * - `RootNamespace` is the project name without `.Tests`, so the namespaces follow the folders (`<Name>.Pages`).
 * - Global usings: `NUnit.Framework` and, with AwesomeAssertions, `AwesomeAssertions`.
 * - `RunSettingsFilePath` points `dotnet test` and the IDEs to `.runsettings` next to the project file.
 * - Every produced file of the project that is not C# (the settings, test data, demo pages) is copied to the build
 *   output, where the tests read it; the `.proto` files are compiled instead (Grpc.Tools `<Protobuf>` items, with the
 *   client and server stubs when gRPC is chosen).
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
    .filter((p) => !p.endsWith('.cs') && !p.endsWith('.proto') && !skip.has(p))
    .sort(byPath);
}

/** The project-relative paths of the Protocol Buffers definitions the build compiles. */
export function csProtoFiles(layout: CsLayout, paths: Iterable<string>): string[] {
  const prefix = `${layout.testsDir}/`;
  return [...paths]
    .filter((p) => p.startsWith(prefix) && p.endsWith('.proto'))
    .map((p) => p.slice(prefix.length))
    .sort(byPath);
}

/** Build-time tools: their assets must not flow to projects that reference the tests project. */
const BUILD_ONLY_PACKAGES: ReadonlySet<string> = new Set(['Grpc.Tools']);

export function buildTestsCsproj({ layout, packages, has, paths }: CsprojInput): string {
  const lines = [
    '<Project Sdk="Microsoft.NET.Sdk">',
    '  <PropertyGroup>',
    `    <RootNamespace>${layout.name}</RootNamespace>`,
    '    <RunSettingsFilePath>$(MSBuildProjectDirectory)/.runsettings</RunSettingsFilePath>',
  ];
  if (has['ms-configuration']) lines.push(`    <UserSecretsId>${layout.name}.Tests</UserSecretsId>`);
  lines.push('  </PropertyGroup>', '  <ItemGroup>');
  for (const pkg of packages) {
    const privateAssets = BUILD_ONLY_PACKAGES.has(pkg.id) ? ' PrivateAssets="all"' : '';
    lines.push(`    <PackageReference Include="${pkg.id}"${privateAssets} />`);
  }
  lines.push('  </ItemGroup>', '  <ItemGroup>', '    <Using Include="NUnit.Framework" />');
  if (has['awesome-assertions']) lines.push('    <Using Include="AwesomeAssertions" />');
  lines.push('  </ItemGroup>');
  const all = [...paths];
  const protos = csProtoFiles(layout, all);
  if (protos.length > 0) {
    const services = has.grpc ? 'Both' : 'None';
    lines.push('  <ItemGroup>');
    for (const file of protos) lines.push(`    <Protobuf Include="${file}" GrpcServices="${services}" />`);
    lines.push('  </ItemGroup>');
  }
  const content = csContentFiles(layout, all);
  if (content.length > 0) {
    lines.push('  <ItemGroup>');
    for (const file of content) lines.push(`    <None Update="${file}" CopyToOutputDirectory="PreserveNewest" />`);
    lines.push('  </ItemGroup>');
  }
  lines.push('</Project>', '');
  return lines.join('\n');
}
