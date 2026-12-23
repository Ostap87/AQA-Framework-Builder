/**
 * The project files (plan 10a/10b), built from the resolved options and the files the templates produced, never
 * templated: the packages come from `Directory.Packages.props` (`<PackageReference>` without a version), the shared
 * properties from `Directory.Build.props`.
 *
 * - `RootNamespace` is the C# name of the project, so the namespaces follow the folders (`<Name>.Pages`) in every project.
 * - A test project: global usings of its runner (`NUnit.Framework`, `Xunit` or `Microsoft.VisualStudio.TestTools.UnitTesting`)
 *   and, with AwesomeAssertions, `AwesomeAssertions`; `RunSettingsFilePath` points `dotnet test` and the IDEs to
 *   `.runsettings` next to the project file; xUnit v3 test projects are executables (`OutputType` Exe).
 * - `multi`: the framework library gets the packages of the framework code, every test project the packages of the
 *   tests ({@link isTestPackage}) and a reference to the framework library.
 * - Every produced file of a project that is not C# (the settings, test data, demo pages) is copied to the build
 *   output, where the code reads it; a referencing test project copies the framework's files to its output too. The
 *   `.proto` files are compiled instead (Grpc.Tools `<Protobuf>` items, with the client and server stubs when gRPC is
 *   chosen) in the project that holds them: the framework library with `multi` (R-C32), whose generated types the
 *   test projects use through the project reference.
 * - With Microsoft.Extensions.Configuration, `UserSecretsId` names the user secrets store of the project with the settings.
 */
import type { NuGetPackage } from '@fb/engine';
import { csTestProjects } from './layout.ts';
import type { CsLayout, CsProject } from './layout.ts';

export interface CsprojInput {
  layout: CsLayout;
  packages: NuGetPackage[];
  has: Record<string, boolean>;
  /** Every output path generated so far (the repository-relative paths). */
  paths: Iterable<string>;
}

const byPath = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const RUNNER_USINGS: Record<string, string> = {
  nunit: 'NUnit.Framework',
  'xunit-v3': 'Xunit',
  mstest: 'Microsoft.VisualStudio.TestTools.UnitTesting',
};

/** The packages only the tests use (the runners, their Playwright adapters, Allure, assertions); `multi` splits on it. */
const TEST_PACKAGES =
  /^(nunit|nunit3testadapter|nunit\.analyzers|microsoft\.net\.test\.sdk|junitxml\.testlogger|xunit\..+|xretry\..+|mstest\..+|microsoft\.playwright\.(nunit|xunit\.v3|mstest\.v4)|allure\.nunit|awesomeassertions)$/i;

export const isTestPackage = (id: string): boolean => TEST_PACKAGES.test(id);

const PLAYWRIGHT_ADAPTER = /^microsoft\.playwright\./i;

/** The project-relative paths of the files the build of a project copies to its output. */
export function csContentFiles(project: CsProject, paths: Iterable<string>): string[] {
  const prefix = `${project.dir}/`;
  const skip = new Set([`${project.name}.csproj`, '.runsettings']);
  return [...paths]
    .filter((p) => p.startsWith(prefix))
    .map((p) => p.slice(prefix.length))
    .filter((p) => !p.endsWith('.cs') && !p.endsWith('.proto') && !skip.has(p))
    .sort(byPath);
}

/** The project-relative paths of the Protocol Buffers definitions the build of a project compiles. */
export function csProtoFiles(project: CsProject, paths: Iterable<string>): string[] {
  const prefix = `${project.dir}/`;
  return [...paths]
    .filter((p) => p.startsWith(prefix) && p.endsWith('.proto'))
    .map((p) => p.slice(prefix.length))
    .sort(byPath);
}

/** Build-time tools: their assets must not flow to projects that reference the project. */
const BUILD_ONLY_PACKAGES: ReadonlySet<string> = new Set(['Grpc.Tools']);

/** The packages a project of the layout references. */
export function csProjectPackages(layout: CsLayout, project: CsProject, packages: NuGetPackage[], has: Record<string, boolean>): NuGetPackage[] {
  if (!layout.multi) return packages;
  if (project.role === 'framework') return packages.filter((p) => !isTestPackage(p.id));
  // The Playwright adapter only where a base test derives from it: browser tests, Playwright API tests.
  const playwright = (project.role === 'web' && has['playwright'] === true) || (project.role === 'api' && has['playwright-api'] === true);
  return packages.filter((p) => isTestPackage(p.id) && (playwright || !PLAYWRIGHT_ADAPTER.test(p.id)));
}

export function buildCsproj({ layout, packages, has, paths: produced }: CsprojInput, project: CsProject, runner: string): string {
  // Read twice (the .proto files, the copied files): an iterator would be empty the second time.
  const paths = [...produced];
  const framework = project.role === 'framework';
  const lines = ['<Project Sdk="Microsoft.NET.Sdk">', '  <PropertyGroup>'];
  if (!framework && runner === 'xunit-v3') lines.push('    <OutputType>Exe</OutputType>');
  lines.push(`    <RootNamespace>${layout.name}</RootNamespace>`);
  if (!framework) lines.push('    <RunSettingsFilePath>$(MSBuildProjectDirectory)/.runsettings</RunSettingsFilePath>');
  if (has['ms-configuration'] && project.dir === layout.frameworkDir) lines.push(`    <UserSecretsId>${layout.name}.Tests</UserSecretsId>`);
  lines.push('  </PropertyGroup>');
  const references = csProjectPackages(layout, project, packages, has);
  if (references.length > 0) {
    lines.push('  <ItemGroup>');
    for (const pkg of references) {
      const privateAssets = BUILD_ONLY_PACKAGES.has(pkg.id) ? ' PrivateAssets="all"' : '';
      lines.push(`    <PackageReference Include="${pkg.id}"${privateAssets} />`);
    }
    lines.push('  </ItemGroup>');
  }
  if (layout.multi && !framework) {
    const lib = layout.projects[0]!;
    lines.push('  <ItemGroup>', `    <ProjectReference Include="../../${lib.csproj}" />`, '  </ItemGroup>');
  }
  if (!framework) {
    const using = RUNNER_USINGS[runner];
    if (using === undefined) throw new Error(`No global using for the runner "${runner}".`);
    lines.push('  <ItemGroup>', `    <Using Include="${using}" />`);
    // `[RetryFact]` / `[RetryTheory]` of the xUnit retries.
    if (references.some((p) => /^xretry\./i.test(p.id))) lines.push('    <Using Include="xRetry.v3" />');
    if (has['awesome-assertions']) lines.push('    <Using Include="AwesomeAssertions" />');
    lines.push('  </ItemGroup>');
  }
  const protos = csProtoFiles(project, paths);
  if (protos.length > 0) {
    const services = has.grpc ? 'Both' : 'None';
    lines.push('  <ItemGroup>');
    for (const file of protos) lines.push(`    <Protobuf Include="${file}" GrpcServices="${services}" />`);
    lines.push('  </ItemGroup>');
  }
  const content = csContentFiles(project, paths);
  if (content.length > 0) {
    lines.push('  <ItemGroup>');
    for (const file of content) lines.push(`    <None Update="${file}" CopyToOutputDirectory="PreserveNewest" />`);
    lines.push('  </ItemGroup>');
  }
  lines.push('</Project>', '');
  return lines.join('\n');
}

/** Every project file of the layout, by its path. */
export function buildCsprojs(input: CsprojInput, runner: string): Map<string, string> {
  const paths = [...input.paths];
  const projects = input.layout.multi ? input.layout.projects : csTestProjects(input.layout);
  return new Map(projects.map((p) => [p.csproj, buildCsproj({ ...input, paths }, p, runner)]));
}