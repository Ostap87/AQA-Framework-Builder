/**
 * The project files (plan 10a/10b), built from the resolved options and the files the templates produced, never
 * templated: the packages come from `Directory.Packages.props` (`<PackageReference>` without a version), the shared
 * properties from `Directory.Build.props`.
 *
 * - `RootNamespace` is the C# name of the project, so the namespaces follow the folders (`<Name>.Pages`) in every project.
 * - A test project: global usings of its runner (`NUnit.Framework`, `Xunit` or `Microsoft.VisualStudio.TestTools.UnitTesting`)
 *   and, with AwesomeAssertions or Shouldly, `AwesomeAssertions` / `Shouldly`; `RunSettingsFilePath` points `dotnet test` and the IDEs to
 *   `.runsettings` next to the project file; xUnit v3 test projects are executables (`OutputType` Exe).
 * - `multi`: the framework library gets the packages of the framework code, every test project the packages of the
 *   tests ({@link isTestPackage}) and a reference to the framework library; the analyzers go to every project.
 * - Every produced file of a project that is not C# (the settings, test data, demo pages) is copied to the build
 *   output, where the code reads it; a referencing test project copies the framework's files to its output too. The
 *   `.proto` files are compiled instead (Grpc.Tools `<Protobuf>` items, with the client and server stubs when gRPC is
 *   chosen) in the project that holds them: the framework library with `multi` (R-C32), whose generated types the
 *   test projects use through the project reference. A `.proto` without a `service` compiles to messages only
 *   (`GrpcServices="None"`); one with a service gets the client stub, and the server base classes too only in the
 *   project that hosts the example stub server (`Protocols/GrpcStubServer.cs`, R-C41).
 *   The Snapshooter snapshots (`__snapshots__/`) stay next to their tests, where Snapshooter reads them.
 * - The project that hosts an in-process HTTP server (the demo application, the protocol stub server) references the
 *   ASP.NET Core shared framework for Kestrel (R-C37); there it does not reference the packages that framework already
 *   contains for the target framework (NU1510, as R-C29 for the .NET shared framework).
 * - A package of an example server (Grpc.AspNetCore.Server) is referenced only by the project that hosts the server;
 *   `Directory.Packages.props` lists only the packages some project references ({@link csReferencedPackages}).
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
  /** The major version of .NET the projects target (10 for `net10.0`). */
  runtimeVersion: number;
  /** The paths of the generated `.proto` files that declare a `service`. */
  serviceProtos?: ReadonlySet<string>;
}

/** The files of a project that host an in-process Kestrel server: the project references the ASP.NET Core shared framework. */
export const KESTREL_HOST_FILES: readonly string[] = ['DemoSut/DemoServer.cs', 'Protocols/StubHttpServer.cs'];

/**
 * The packages of the ASP.NET Core shared framework (`Microsoft.AspNetCore.App`, its `PackageOverrides.txt`) the catalog
 * may add, beyond the .NET shared framework ones (`SHARED_FRAMEWORK_PACKAGES`, which no option may add). A project with
 * the framework reference does not reference them when the framework is at least as new as the package: the SDK prunes
 * them and reports NU1510 (an error with `-warnaserror`); on an older framework (net10.0 with an 11.0 package) the
 * package is newer and stays.
 */
export const ASPNETCORE_SHARED_PACKAGES: readonly string[] = [
  'Microsoft.Extensions.Caching.Memory',
  'Microsoft.Extensions.Configuration',
  'Microsoft.Extensions.Configuration.Binder',
  'Microsoft.Extensions.Configuration.CommandLine',
  'Microsoft.Extensions.Configuration.EnvironmentVariables',
  'Microsoft.Extensions.Configuration.FileExtensions',
  'Microsoft.Extensions.Configuration.Ini',
  'Microsoft.Extensions.Configuration.Json',
  'Microsoft.Extensions.Configuration.UserSecrets',
  'Microsoft.Extensions.Configuration.Xml',
  'Microsoft.Extensions.DependencyInjection',
  'Microsoft.Extensions.Diagnostics',
  'Microsoft.Extensions.FileProviders.Composite',
  'Microsoft.Extensions.FileProviders.Physical',
  'Microsoft.Extensions.FileSystemGlobbing',
  'Microsoft.Extensions.Hosting',
  'Microsoft.Extensions.Http',
  'Microsoft.Extensions.Logging',
  'Microsoft.Extensions.Logging.Configuration',
  'Microsoft.Extensions.Logging.Console',
  'Microsoft.Extensions.Logging.Debug',
  'Microsoft.Extensions.Logging.EventLog',
  'Microsoft.Extensions.Logging.EventSource',
  'Microsoft.Extensions.Logging.TraceSource',
  'Microsoft.Extensions.Options.ConfigurationExtensions',
  'Microsoft.Extensions.Options.DataAnnotations',
];

const aspNetCoreShared = new Set(ASPNETCORE_SHARED_PACKAGES.map((id) => id.toLowerCase()));

/** The packages of an example server, by the file of the server: only the project that holds the file references them. */
const SERVER_PACKAGES: Record<string, string> = { 'grpc.aspnetcore.server': 'Protocols/GrpcStubServer.cs' };

/** The project-relative paths of the files of a project. */
const filesOf = (project: CsProject, paths: Iterable<string>): Set<string> => {
  const prefix = `${project.dir}/`;
  return new Set([...paths].filter((p) => p.startsWith(prefix)).map((p) => p.slice(prefix.length)));
};

/** Whether the project hosts an in-process Kestrel server and so references the ASP.NET Core shared framework. */
export const hostsKestrel = (project: CsProject, paths: Iterable<string>): boolean => {
  const files = filesOf(project, paths);
  return KESTREL_HOST_FILES.some((f) => files.has(f));
};

const major = (version: string): number => Number(version.split('.')[0]);

const byPath = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const RUNNER_USINGS: Record<string, string> = {
  nunit: 'NUnit.Framework',
  'xunit-v3': 'Xunit',
  mstest: 'Microsoft.VisualStudio.TestTools.UnitTesting',
};

/** The packages only the tests use (the runners, their Playwright adapters, Reqnroll, the reporters, assertions, test doubles); `multi` splits on it. */
const TEST_PACKAGES =
  /^(nunit|nunit3testadapter|nunit\.analyzers|microsoft\.net\.test\.sdk|junitxml\.testlogger|xunit\..+|xretry\..+|mstest\..+|microsoft\.playwright\.(nunit|xunit\.v3|mstest\.v4)|reqnroll(\..+)?|allure\.(nunit|reqnroll)|awesomeassertions|shouldly|snapshooter\..+|reportportal\..+|qase\..+|nsubstitute(\..+)?|microsoft\.extensions\.timeprovider\.testing)$/i;

export const isTestPackage = (id: string): boolean => TEST_PACKAGES.test(id);

/** Roslyn analyzers check the code of the project that references them, so every project of `multi` references them. */
const ANALYZER_PACKAGES = /^(stylecop\.analyzers|roslynator\..+|microsoft\.codeanalysis\.netanalyzers)$/i;

const PLAYWRIGHT_ADAPTER = /^microsoft\.playwright\./i;

/** The project-relative paths of the files the build of a project copies to its output. */
export function csContentFiles(project: CsProject, paths: Iterable<string>): string[] {
  const prefix = `${project.dir}/`;
  const skip = new Set([`${project.name}.csproj`, '.runsettings']);
  return [...paths]
    .filter((p) => p.startsWith(prefix))
    .map((p) => p.slice(prefix.length))
    // Reqnroll's build turns the features into code; they are not copied.
    .filter((p) => !p.endsWith('.cs') && !p.endsWith('.feature') && !p.endsWith('.proto') && !skip.has(p) && !p.split('/').includes('__snapshots__'))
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
export function csProjectPackages(
  layout: CsLayout,
  project: CsProject,
  packages: NuGetPackage[],
  has: Record<string, boolean>,
  paths: Iterable<string> = [],
  runtimeVersion = Number.POSITIVE_INFINITY,
): NuGetPackage[] {
  const files = filesOf(project, paths);
  const kestrel = KESTREL_HOST_FILES.some((f) => files.has(f));
  const hosted = (p: NuGetPackage): boolean => {
    const server = SERVER_PACKAGES[p.id.toLowerCase()];
    if (server !== undefined && !files.has(server)) return false;
    return !(kestrel && aspNetCoreShared.has(p.id.toLowerCase()) && runtimeVersion >= major(p.version));
  };
  if (!layout.multi) return packages.filter(hosted);
  if (project.role === 'framework') return packages.filter((p) => !isTestPackage(p.id) && hosted(p));
  // The Playwright adapter only where a base test derives from it (browser tests, Playwright API tests) or, with Reqnroll,
  // in its test project, whose output then has playwright.ps1.
  const usesPlaywright = has['playwright'] === true || has['playwright-api'] === true;
  const playwright =
    (project.role === 'web' && has['playwright'] === true) ||
    (project.role === 'api' && has['playwright-api'] === true) ||
    (project.role === 'tests' && has['reqnroll'] === true && usesPlaywright);
  return packages.filter((p) => ANALYZER_PACKAGES.test(p.id) || (isTestPackage(p.id) && (playwright || !PLAYWRIGHT_ADAPTER.test(p.id))));
}

/** `GrpcServices` of a `.proto` file: messages only, the client stub, or the client and the server base classes. */
function grpcServicesOf(path: string, files: Set<string>, input: CsprojInput): 'None' | 'Client' | 'Both' {
  if (input.has['grpc'] !== true || input.serviceProtos?.has(path) !== true) return 'None';
  return files.has(SERVER_PACKAGES['grpc.aspnetcore.server']!) ? 'Both' : 'Client';
}

export function buildCsproj(input: CsprojInput, project: CsProject, runner: string): string {
  const { layout, packages, has, paths: produced, runtimeVersion } = input;
  // Read more than once (the .proto files, the copied files): an iterator would be empty the second time.
  const paths = [...produced];
  const files = filesOf(project, paths);
  const framework = project.role === 'framework';
  const lines = ['<Project Sdk="Microsoft.NET.Sdk">', '  <PropertyGroup>'];
  if (!framework && runner === 'xunit-v3') lines.push('    <OutputType>Exe</OutputType>');
  lines.push(`    <RootNamespace>${layout.name}</RootNamespace>`);
  if (!framework) lines.push('    <RunSettingsFilePath>$(MSBuildProjectDirectory)/.runsettings</RunSettingsFilePath>');
  if (has['ms-configuration'] && project.dir === layout.frameworkDir) lines.push(`    <UserSecretsId>${layout.name}.Tests</UserSecretsId>`);
  lines.push('  </PropertyGroup>');
  // A test project of `multi` declares the framework of the library it references too: NuGet prunes the shared
  // packages by the project's own framework references, so without it a transitive floor (DotNetEnv ->
  // Microsoft.Extensions.Configuration 1.1.2) would resolve where the library dropped the package (net11.0).
  const library = layout.multi && !framework ? layout.projects[0]! : project;
  if (hostsKestrel(library, paths)) {
    lines.push('  <ItemGroup>', '    <FrameworkReference Include="Microsoft.AspNetCore.App" />', '  </ItemGroup>');
  }
  const references = csProjectPackages(layout, project, packages, has, paths, runtimeVersion);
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
    if (has['shouldly']) lines.push('    <Using Include="Shouldly" />');
    lines.push('  </ItemGroup>');
  }
  const protos = csProtoFiles(project, paths);
  if (protos.length > 0) {
    lines.push('  <ItemGroup>');
    for (const file of protos) {
      lines.push(`    <Protobuf Include="${file}" GrpcServices="${grpcServicesOf(`${project.dir}/${file}`, files, input)}" />`);
    }
    lines.push('  </ItemGroup>');
  }
  // The file helpers read any file a user adds to TestData/, so the whole folder is copied, not only the generated files.
  const dataFolder = project.dir === layout.frameworkDir && (has['data-csv'] || has['data-yaml'] || has['data-excel']);
  const content = csContentFiles(project, paths).filter((file) => !dataFolder || !file.startsWith('TestData/'));
  if (dataFolder) content.push('TestData/**');
  if (content.length > 0) {
    lines.push('  <ItemGroup>');
    for (const file of content) lines.push(`    <None Update="${file}" CopyToOutputDirectory="PreserveNewest" />`);
    lines.push('  </ItemGroup>');
  }
  lines.push('</Project>', '');
  return lines.join('\n');
}

const projectsOf = (layout: CsLayout): CsProject[] => (layout.multi ? layout.projects : csTestProjects(layout));

/** Every project file of the layout, by its path. */
export function buildCsprojs(input: CsprojInput, runner: string): Map<string, string> {
  const paths = [...input.paths];
  return new Map(projectsOf(input.layout).map((p) => [p.csproj, buildCsproj({ ...input, paths }, p, runner)]));
}

/**
 * The packages some project of the layout references: `Directory.Packages.props` lists exactly these, so a package no
 * project needs (the gRPC server without the example stub server, a package the ASP.NET Core shared framework already
 * contains) is not listed either.
 */
export function csReferencedPackages(input: CsprojInput): NuGetPackage[] {
  const paths = [...input.paths];
  const ids = new Set(
    projectsOf(input.layout).flatMap((project) =>
      csProjectPackages(input.layout, project, input.packages, input.has, paths, input.runtimeVersion).map((p) => p.id),
    ),
  );
  return input.packages.filter((p) => ids.has(p.id));
}