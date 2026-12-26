// The licence audit of a generated C# project (plan 10a, licence policy section 2, R-C12): every package of the
// resolved graph of the test project (obj/project.assets.json, the target of its TFM) must be allowed.
// - a denied id (engine/src/nuget.ts, exact id in any case, never a substring) fails;
// - a licence expression (<license type="expression">) passes when it is made of allowed SPDX ids (OR: one allowed side
//   is enough; AND/WITH: every id must be allowed);
// - a licence file (<license type="file">) passes only when its id and the SHA-256 of its normalised text are in
//   LICENCE_FILES; a changed text in a new version fails the audit instead of passing silently;
// - a package with neither (only a licence URL) fails unless its id, version and URL are in LICENCE_URLS, and, when the
//   package ships the text, that text has the hash LICENCE_URLS names;
// - a package of NATIVE_FILES (native binaries that bundle other libraries) fails unless it is the reviewed version
//   with exactly the reviewed runtimes/<rid>/native/ files.
// The graph is the TFM's resolved target, so a dependency group of another framework (the UAP10 group of
// MSTest.TestAdapter that lists Microsoft.Testing.Extensions.Retry) never counts: the packages section of the assets file
// lists the packages of every target and is not read.
//
// Usage: node harness/nuget-licence-audit.mjs <project.assets.json> [--packages <NuGet packages folder>]
//   The packages folder defaults to the assets file's packageFolders (NUGET_PACKAGES or ~/.nuget/packages).
// Exit code 1 when a package is not allowed.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { auditPackage } from '../packages/cli/src/nuget-licence.ts';

// The rules and their lists (ALLOWED_SPDX, LICENCE_FILES, LICENCE_URLS, NATIVE_FILES, RESTRICTIVE_LICENCE_OPTIONS) live in
// packages/cli/src/nuget-licence.ts (plan 10i): `fb freshness` checks a new version of a package with the same ones.
export {
  ALLOWED_SPDX,
  LICENCE_FILES,
  LICENCE_URLS,
  NATIVE_FILES,
  RESTRICTIVE_LICENCE_OPTIONS,
  auditPackage,
  licenceFilePathProblem,
  licenceTextSha256,
  nativeFilesProblem,
  normaliseLicenceText,
  nuspecLicence,
  spdxExpressionProblem,
} from '../packages/cli/src/nuget-licence.ts';

/** The packages ({ id, version }) of the resolved target of `tfm` in a project.assets.json (no runtime-specific target). */
export function resolvedPackages(assets, tfm) {
  const targets = assets?.targets ?? {};
  const keys = Object.keys(targets).filter((k) => !k.includes('/'));
  const key = tfm === undefined ? keys[0] : keys.find((k) => k === tfm || k.startsWith(`${tfm.replace(/^net/, '.NETCoreApp,Version=v')}`));
  if (key === undefined) throw new Error(`the assets file has no target${tfm ? ` for ${tfm}` : ''} (targets: ${keys.join(', ') || 'none'})`);
  return Object.entries(targets[key])
    .filter(([, entry]) => entry.type === 'package')
    .map(([name]) => {
      const slash = name.indexOf('/');
      return { id: name.slice(0, slash), version: name.slice(slash + 1) };
    })
    .sort((a, b) => a.id.toLowerCase().localeCompare(b.id.toLowerCase()));
}

/** Audits every package of the resolved graph; returns { packages, problems }. `chosen`: as in auditPackage. */
export function auditAssets(assets, packagesFolder, tfm, chosen) {
  const packages = resolvedPackages(assets, tfm).map((pkg) => {
    const folder = resolve(packagesFolder, pkg.id.toLowerCase(), pkg.version.toLowerCase());
    const readFile = (file) => {
      const path = resolve(folder, file);
      const inside = relative(folder, path);
      if (inside === '' || inside.split(/[\\/]/)[0] === '..' || isAbsolute(inside)) return undefined;
      return existsSync(path) ? readFileSync(path, 'utf8') : undefined;
    };
    return auditPackage(pkg, readFile, () => nativeFiles(folder), chosen);
  });
  return { packages, problems: packages.filter((p) => p.problem).map((p) => p.problem) };
}

/** The files under runtimes/<rid>/native/ of a package folder: relative paths with forward slashes, sorted. */
export function nativeFiles(folder) {
  const runtimes = join(folder, 'runtimes');
  if (!existsSync(runtimes)) return [];
  const files = [];
  for (const rid of readdirSync(runtimes, { withFileTypes: true }).filter((entry) => entry.isDirectory())) {
    const native = join(runtimes, rid.name, 'native');
    if (!existsSync(native)) continue;
    for (const file of readdirSync(native, { recursive: true, withFileTypes: true })) {
      if (!file.isFile()) continue;
      const path = relative(folder, join(file.parentPath ?? file.path, file.name));
      files.push(path.split(/[\\/]/).join('/'));
    }
  }
  return files.sort();
}

/** The packages folder of an assets file: its first packageFolders entry. */
export function assetsPackagesFolder(assets) {
  const folder = Object.keys(assets?.packageFolders ?? {})[0];
  if (!folder) throw new Error('the assets file names no packages folder');
  return folder;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--packages');
  const packagesArg = at >= 0 ? args.splice(at, 2)[1] : undefined;
  if (args.length !== 1) {
    process.stderr.write('Usage: node harness/nuget-licence-audit.mjs <project.assets.json> [--packages <folder>]\n');
    process.exit(64);
  }
  const assets = JSON.parse(readFileSync(resolve(args[0]), 'utf8'));
  const { packages, problems } = auditAssets(assets, packagesArg ? resolve(packagesArg) : assetsPackagesFolder(assets));
  for (const p of packages) console.log(`${p.problem ? 'DENY ' : 'ok   '} ${p.id} ${p.version}: ${p.licence}`);
  console.log(`${packages.length} packages, ${problems.length} not allowed`);
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(problems.length > 0 ? 1 : 0);
}
