// The licence audit of the C# packages a pull request adds or re-versions (plan 10i, R-C23; .github/workflows/catalog-pr.yml).
// harness/nuget-licence-audit.mjs audits the graph of a generated project, so a package no combo uses was never audited.
// Here every new `id version` of catalog/csharp gets projects of its own, one per .NET version of the catalog and per test
// runner it can be chosen with. Next to the package they reference only what every generated project with it has too (the
// packages of the runner and of the options it always comes with, R-C419): these lift its old dependencies, so without them the
// graph is one no user ever gets. In the multi layout the framework library has no test packages, so a package that may be
// there gets a project without them too. `dotnet restore` resolves the projects, and the same audit runs on each graph.
//
// Only a restore runs: nothing is built, so no code of a package runs. Its nuget.config names nuget.org alone.
//
// Usage: node harness/nuget-catalog-audit.mjs [--catalog catalog/csharp] [--base <catalog/csharp of the target branch>] (--count | --out <new folder>)
//   --base   packages it already has at the same version, in the same options, for the same .NET versions and with the same
//            companions, are left out (without it: every package)
//   --count  writes packages=<number of new packages> to GITHUB_OUTPUT and stops
//   --out    a folder that does not exist yet, for the projects
// HARNESS_DOTNET: the dotnet to use (default: the one on PATH). Exit code 1 when a package is not allowed or not restored.
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { catalogDotnetMajors, optionsWith } from '../packages/cli/src/freshness/check.ts';
import { loadOptionFiles } from '../packages/cli/src/fs-catalog.ts';
import { isTestPackage } from '../packages/generator/src/csharp/csproj.ts';
import { assetsPackagesFolder, auditAssets } from './nuget-licence-audit.mjs';

/**
 * The packages of `files` to audit: { id, version, optionIds }, sorted. A package is left out only when `baseFiles` has it
 * at the same version, every option that brings it brought it there too, the .NET versions of the catalog are the same, and
 * so are its companions: without one of them an old dependency may come back.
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
  const withPackages = (list, entry) =>
    JSON.stringify(companions(list, entry).map(({ runner, chosen, packages }) => [runner, [...chosen].sort(), packages.map((p) => `${p.id} ${p.version}`.toLowerCase()).sort()]));
  const audited = (key, entry) => {
    const old = known.get(key);
    if (newDotnet || !entry.optionIds.every((id) => old?.optionIds.includes(id))) return false;
    try {
      return withPackages(files, entry) === withPackages(baseFiles, old);
    } catch {
      return false;
    }
  };
  return [...collect(files)].filter(([key, entry]) => !audited(key, entry)).map(([, entry]) => entry).sort((a, b) => a.id.toLowerCase().localeCompare(b.id.toLowerCase()) || a.version.localeCompare(b.version));
}

/** The options a project with the package has for certain, whichever of its options brings it. */
export function certainOptions(files, pkg) {
  const [first, ...rest] = pkg.optionIds.map((id) => optionsWith(files, id));
  return new Set([...(first ?? [])].filter((id) => rest.every((s) => s.has(id))));
}

/**
 * What a generated project has next to the package: one entry per test runner it can be chosen with (a project has exactly
 * one), and one without test packages for the framework library of the multi layout, unless the package is a test package itself:
 * { runner, chosen, packages }. `chosen` are the certain options and the runner, `packages` their packages. Only certain
 * ones: a package that comes with a choice of the user must not hide a dependency of a smaller project.
 */
export function companions(files, pkg) {
  const options = new Map(files.map(({ option }) => [option.id, option]));
  const certain = certainOptions(files, pkg);
  const same = (id) => id.toLowerCase() === pkg.id.toLowerCase();
  const brings = (variant) => (variant.nuget ?? []).some((n) => same(n.id) && n.version === pkg.version);
  const runners = [...options.values()].filter((option) => option.step === 'runner').map((option) => option.id);
  // A requiresAnyOf that names a runner limits the runners; one that names other options says nothing about them.
  const allows = (ids, runner) => !ids?.some((id) => runners.includes(id)) || ids.includes(runner);
  const possible = runners.filter((runner) => {
    if (runners.some((id) => id !== runner && certain.has(id))) return false;
    return pkg.optionIds.some((id) => {
      const option = options.get(id);
      const constraints = option.constraints ?? [];
      return (
        constraints.every((c) => (c.type === 'requiresAnyOf' ? allows(c.options, runner) : c.type !== 'conflictsWith' || !c.options.includes(runner))) &&
        (option.versions ?? []).some((variant) => brings(variant) && allows(variant.requiresAnyOf, runner))
      );
    });
  });
  if (runners.length > 0 && possible.length === 0) throw new Error(`${pkg.id} ${pkg.version}: no test runner of the catalog can have it`);
  const sets = (possible.length > 0 ? possible : [undefined]).map((runner) => {
    const chosen = new Set(runner === undefined ? certain : [...certain, runner]);
    const packages = new Map();
    for (const id of chosen) {
      // Which version entry a project gets may be a choice of the user too: only what every possible one brings is certain.
      const entries = (options.get(id)?.versions ?? []).filter((v) => v.requiresAnyOf === undefined || v.requiresAnyOf.some((other) => chosen.has(other) || !runners.includes(other)));
      const own = pkg.optionIds.includes(id) ? entries.filter(brings) : [];
      const [first, ...rest] = own.length > 0 ? own : entries;
      const inAll = (n) => rest.every((v) => (v.nuget ?? []).some((m) => m.id.toLowerCase() === n.id.toLowerCase() && m.version === n.version));
      for (const n of first?.nuget ?? []) if (!same(n.id) && inAll(n)) packages.set(n.id.toLowerCase(), { id: n.id, version: n.version });
    }
    return { runner, chosen, packages: [...packages.values()] };
  });
  if (possible.length === 0 || isTestPackage(pkg.id)) return sets;
  const inEverySet = (p) => sets.every((s) => s.packages.some((other) => other.id === p.id && other.version === p.version));
  return [...sets, { runner: 'library', chosen: certain, packages: sets[0].packages.filter((p) => !isTestPackage(p.id) && inEverySet(p)) }];
}

/**
 * The project that references one package at exactly its version, and its companions. The values come from a pull request:
 * checked first.
 */
export function auditProject({ id, version }, tfm, others = []) {
  for (const pkg of [{ id, version }, ...others]) {
    if (!/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(pkg.id)) throw new Error(`${JSON.stringify(pkg.id)} is not a NuGet package id`);
    if (!/^\d+(\.\d+){1,3}(-[A-Za-z0-9.-]+)?$/.test(pkg.version)) throw new Error(`${JSON.stringify(pkg.version)} is not an exact NuGet version (${pkg.id})`);
  }
  return `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <TargetFramework>${tfm}</TargetFramework>
  </PropertyGroup>
  <ItemGroup>
    <PackageReference Include="${id}" Version="[${version}]" />
${others.map((o) => `    <PackageReference Include="${o.id}" Version="${o.version}" />\n`).join('')}  </ItemGroup>
</Project>
`;
}

/**
 * The problems of one package from its restored assets, one per project ({ tfm, runner?, assets, chosen? }). A framework the
 * package itself does not support (NU1202) is left out as long as another one resolves; every other restore error is a problem.
 */
export function packageProblems(pkg, restored, chosen, packagesFolder) {
  const problems = [];
  let resolved = 0;
  for (const { tfm, runner, assets, chosen: own } of restored) {
    const where = `${pkg.id} ${pkg.version} (${tfm}${runner === undefined ? '' : `, ${runner}`})`;
    if (assets === undefined) {
      problems.push(`${where}: not restored`);
      continue;
    }
    const errors = (assets.logs ?? []).filter((log) => log.level === 'Error');
    if (errors.length > 0) {
      const other = errors.filter((log) => log.code !== 'NU1202' || (log.libraryId ?? pkg.id).toLowerCase() !== pkg.id.toLowerCase());
      problems.push(...other.map((log) => `${where}: ${log.code}: ${log.message}`));
      continue;
    }
    resolved += 1;
    problems.push(...auditAssets(assets, packagesFolder ?? assetsPackagesFolder(assets), tfm, own ?? chosen).problems.map((p) => `${where}: ${p}`));
  }
  if (resolved === 0 && problems.length === 0) problems.push(`${pkg.id} ${pkg.version} supports no .NET version of the catalog (${[...new Set(restored.map((r) => r.tfm))].join(', ')})`);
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
  const projects = packages.flatMap((pkg, i) =>
    companions(files, pkg).flatMap(({ runner, chosen, packages: others }, k) => tfms.map((tfm) => ({ pkg, tfm, runner, chosen, others, name: `p${i}-${k}-${tfm}` }))),
  );
  for (const { pkg, tfm, others, name } of projects) {
    mkdirSync(join(out, name));
    writeFileSync(join(out, name, `${name}.csproj`), auditProject(pkg, tfm, others));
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
      .map(({ tfm, runner, chosen, name }) => {
        const path = join(out, name, 'obj', 'project.assets.json');
        return { tfm, runner, chosen, assets: existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : undefined };
      });
    const found = packageProblems(pkg, restored, certainOptions(files, pkg));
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
