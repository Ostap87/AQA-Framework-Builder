// The licence audit of the C# packages a pull request adds or re-versions (plan 10i, R-C23; .github/workflows/catalog-pr.yml).
// harness/nuget-licence-audit.mjs audits the graph of a generated project, so a package no combo uses was never audited.
// Here every new `id version` of catalog/csharp gets an empty project of its own per .NET version of the catalog (packages
// of one project could move each other's versions), `dotnet restore` resolves them, and the same audit runs on each graph.
//
// Only a restore runs: nothing is built, so no code of a package runs. Its nuget.config names nuget.org alone.
//
// Usage: node harness/nuget-catalog-audit.mjs [--catalog catalog/csharp] [--base <catalog/csharp of the target branch>] (--count | --out <new folder>)
//   --base   packages it already has at the same version, in the same options and for the same .NET versions, are left out (without it: every package)
//   --count  writes packages=<number of new packages> to GITHUB_OUTPUT and stops
//   --out    a folder that does not exist yet, for the projects
// HARNESS_DOTNET: the dotnet to use (default: the one on PATH). Exit code 1 when a package is not allowed or not restored.
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { catalogDotnetMajors, optionsWith } from '../packages/cli/src/freshness/check.ts';
import { loadOptionFiles } from '../packages/cli/src/fs-catalog.ts';
import { assetsPackagesFolder, auditAssets } from './nuget-licence-audit.mjs';

/**
 * The packages of `files` to audit: { id, version, optionIds }, sorted. A package is left out only when `baseFiles` has it
 * at the same version, every option that brings it brought it there too, and the .NET versions of the catalog are the same.
 */
export function newPackages(files, baseFiles) {
  const collect = (list) => {
    const found = new Map();
    for (const { option } of list) {
      for (const { id, version } of (option.versions ?? []).flatMap((v) => v.nuget ?? [])) {
        const key = `${id.toLowerCase()} ${version.toLowerCase()}`;
        const entry = found.get(key) ?? { id, version, optionIds: [] };
        if (!entry.optionIds.includes(option.id)) entry.optionIds.push(option.id);
        found.set(key, entry);
      }
    }
    return found;
  };
  const known = collect(baseFiles);
  const before = new Set(catalogDotnetMajors(baseFiles));
  const newDotnet = catalogDotnetMajors(files).some((major) => !before.has(major));
  const audited = (key, entry) => !newDotnet && entry.optionIds.every((id) => known.get(key)?.optionIds.includes(id));
  return [...collect(files)].filter(([key, entry]) => !audited(key, entry)).map(([, entry]) => entry).sort((a, b) => a.id.toLowerCase().localeCompare(b.id.toLowerCase()) || a.version.localeCompare(b.version));
}

/** The project that references one package at exactly its version. The values come from a pull request: checked first. */
export function auditProject({ id, version }, tfm) {
  if (!/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(id)) throw new Error(`${JSON.stringify(id)} is not a NuGet package id`);
  if (!/^\d+(\.\d+){1,3}(-[A-Za-z0-9.-]+)?$/.test(version)) throw new Error(`${JSON.stringify(version)} is not an exact NuGet version (${id})`);
  return `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <TargetFramework>${tfm}</TargetFramework>
  </PropertyGroup>
  <ItemGroup>
    <PackageReference Include="${id}" Version="[${version}]" />
  </ItemGroup>
</Project>
`;
}

/**
 * The problems of one package from its restored assets, one per target framework. A framework the package does not support
 * (NU1202) is left out as long as another one resolves; every other restore error is a problem.
 */
export function packageProblems(pkg, restored, chosen, packagesFolder) {
  const problems = [];
  let resolved = 0;
  for (const { tfm, assets } of restored) {
    if (assets === undefined) {
      problems.push(`${pkg.id} ${pkg.version} (${tfm}): not restored`);
      continue;
    }
    const errors = (assets.logs ?? []).filter((log) => log.level === 'Error');
    if (errors.length > 0) {
      const other = errors.filter((log) => log.code !== 'NU1202');
      problems.push(...other.map((log) => `${pkg.id} ${pkg.version} (${tfm}): ${log.code}: ${log.message}`));
      continue;
    }
    resolved += 1;
    problems.push(...auditAssets(assets, packagesFolder ?? assetsPackagesFolder(assets), tfm, chosen).problems.map((p) => `${pkg.id} ${pkg.version} (${tfm}): ${p}`));
  }
  if (resolved === 0 && problems.length === 0) problems.push(`${pkg.id} ${pkg.version} supports no .NET version of the catalog (${restored.map((r) => r.tfm).join(', ')})`);
  return problems;
}

/** Below the 15 minutes of the workflow step, so the run ends with a message of its own. */
const RESTORE_TIMEOUT_MS = 14 * 60_000;

const NUGET_CONFIG = `<?xml version="1.0" encoding="utf-8"?>
<configuration>
  <packageSources>
    <clear />
    <add key="nuget.org" value="https://api.nuget.org/v3/index.json" protocolVersion="3" />
  </packageSources>
</configuration>
`;

async function main() {
  const { values } = parseArgs({ options: { catalog: { type: 'string', default: 'catalog/csharp' }, base: { type: 'string' }, count: { type: 'boolean' }, out: { type: 'string' } } });
  if (!values.count && values.out === undefined) throw new Error('--count or --out <new folder> is needed');
  const files = await loadOptionFiles(resolve(values.catalog));
  // A target branch without a C# catalog: every package is new.
  const base = values.base !== undefined && existsSync(join(values.base, 'catalog.json')) ? await loadOptionFiles(resolve(values.base)) : [];
  const packages = newPackages(files, base);
  console.log(`${packages.length} new or re-versioned NuGet package(s)${packages.length > 0 ? `: ${packages.map((p) => `${p.id} ${p.version}`).join(', ')}` : ''}`);
  if (values.count) {
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `packages=${packages.length}\n`);
    return 0;
  }
  if (packages.length === 0) return 0;

  const out = resolve(values.out);
  mkdirSync(out);
  const tfms = catalogDotnetMajors(files).map((major) => `net${major}.0`);
  if (tfms.length === 0) throw new Error('the catalog has no .NET version');
  const projects = packages.flatMap((pkg, i) => tfms.map((tfm) => ({ pkg, tfm, name: `p${i}-${tfm}` })));
  for (const { pkg, tfm, name } of projects) {
    mkdirSync(join(out, name));
    writeFileSync(join(out, name, `${name}.csproj`), auditProject(pkg, tfm));
  }
  writeFileSync(join(out, 'nuget.config'), NUGET_CONFIG);
  // Nothing of a parent folder may take part.
  for (const file of ['Directory.Build.props', 'Directory.Build.targets', 'Directory.Packages.props']) writeFileSync(join(out, file), '<Project />\n');
  writeFileSync(join(out, 'audit.slnx'), `<Solution>\n${projects.map(({ name }) => `  <Project Path="${name}/${name}.csproj" />\n`).join('')}</Solution>\n`);

  // Exit code 1 is normal here (a package without net10.0 support): each assets file says what happened.
  const { error, stdout, stderr, status } = spawnSync(process.env.HARNESS_DOTNET || 'dotnet', ['restore', 'audit.slnx', '--disable-build-servers'], { cwd: out, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: RESTORE_TIMEOUT_MS });
  if (error) throw error;
  const problems = [];
  for (const pkg of packages) {
    const restored = projects
      .filter((p) => p.pkg === pkg)
      .map(({ tfm, name }) => {
        const path = join(out, name, 'obj', 'project.assets.json');
        return { tfm, assets: existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : undefined };
      });
    // The restrictive options a project with this package has for certain, whichever option brings it.
    const [first, ...rest] = pkg.optionIds.map((id) => optionsWith(files, id));
    const found = packageProblems(pkg, restored, new Set([...first].filter((id) => rest.every((s) => s.has(id)))));
    console.log(`${found.length > 0 ? 'DENY ' : 'ok   '} ${pkg.id} ${pkg.version}`);
    problems.push(...found);
  }
  if (problems.length > 0) {
    if (problems.some((p) => p.endsWith('not restored'))) console.error(`dotnet restore ended with ${status}:\n${`${stdout}\n${stderr}`.trim().slice(-4000)}`);
    for (const problem of problems) console.error(`  ${problem}`);
  }
  console.log(`${packages.length} package(s), ${problems.length} problem(s)`);
  return problems.length > 0 ? 1 : 0;
}

if (import.meta.main) process.exitCode = await main();
