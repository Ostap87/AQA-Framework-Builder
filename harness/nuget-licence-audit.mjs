// The licence audit of a generated C# project (plan 10a, licence policy section 2, R-C12): every package of the
// resolved graph of the test project (obj/project.assets.json, the target of its TFM) must be allowed.
// - a denied id (engine/src/nuget.ts, exact id in any case, never a substring) fails;
// - a licence expression (<license type="expression">) passes when it is made of allowed SPDX ids (OR: one allowed side
//   is enough; AND/WITH: every id must be allowed);
// - a licence file (<license type="file">) passes only when its id and the SHA-256 of its normalised text are in
//   LICENCE_FILES; a changed text in a new version fails the audit instead of passing silently;
// - a package with neither (only a licence URL) fails unless its id and URL are in LICENCE_URLS, and, when the package
//   ships the text, that text has the hash LICENCE_URLS names.
// The graph is the TFM's resolved target, so a dependency group of another framework (the UAP10 group of
// MSTest.TestAdapter that lists Microsoft.Testing.Extensions.Retry) never counts: the packages section of the assets file
// lists the packages of every target and is not read.
//
// Usage: node harness/nuget-licence-audit.mjs <project.assets.json> [--packages <NuGet packages folder>]
//   The packages folder defaults to the assets file's packageFolders (NUGET_PACKAGES or ~/.nuget/packages).
// Exit code 1 when a package is not allowed.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { deniedNuGetPackage } from '../packages/engine/src/nuget.ts';

/** The SPDX ids of the OSI licences the policy allows (section 2.1). */
export const ALLOWED_SPDX = new Set([
  'MIT',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'MPL-2.0',
  'LGPL-2.1-only',
  'LGPL-2.1-or-later',
  'LGPL-3.0-only',
  'LGPL-3.0-or-later',
  'PostgreSQL',
  'MS-PL',
]);

/**
 * Packages whose nuspec carries a licence file instead of an SPDX expression: exact id (lower case) -> SHA-256 of the
 * normalised text (normaliseLicenceText) -> the SPDX id that text is.
 */
export const LICENCE_FILES = {
  'allure.net.commons': { f416ebb65e0ad27f515504530e43132b327b795e4fa8c320c3655a85801458c1: 'Apache-2.0' }, // 2.15.0
  'allure.nunit': { f416ebb65e0ad27f515504530e43132b327b795e4fa8c320c3655a85801458c1: 'Apache-2.0' }, // 2.15.0
  // Apache-2.0 followed by the notices of the permissive binaries it once bundled (Json.NET MIT, Castle Core Apache-2.0).
  'apache.avro': { '267ce075e4563aa07b918edbcdf5ec09bb9b199886cf778097b0b9241c48fc8a': 'Apache-2.0' }, // 1.12.2
  bogus: { '1fab9d14e83e0f391a1eb6e2de18e0c765eec61cf79e9c84fc45d71211f89e48': 'MIT' }, // 35.6.5
  dotnetenv: { '9ab3a3fef75e67f4181deacce686585dbc552cb80ed5c692ce86ce2344df5bf6': 'MIT' }, // 3.2.0
  // The native SQLite of EF Core Sqlite 11 on net11.0 (SQLitePCLRaw 3.x): public domain, the one exception (D-17).
  sqlite: { '17b02af7ea391c7f1ceb8d31388298b8e3f4b14b38b0a00af48eb960cdacf5a5': 'LicenseRef-public-domain' }, // 3.53.4
};

/**
 * Packages with only a licence URL: exact id (lower case) -> URL -> the SPDX id, or { spdx, file, sha256 } when the
 * package ships the text: then that file must have the hash of the text that was read (see LICENCE_FILES), so a changed
 * text fails. Each text was read: Fare, JmesPath.Net and SimMetrics.Net are dependencies of WireMock.Net.Minimal (no
 * text in the package). librdkafka.redist, the native client of Confluent.Kafka, is BSD-2-Clause (LICENSES.txt: the
 * sources it bundles are MIT, BSD, zlib, ISC, Apache-2.0 or public domain). Its native binaries also bundle OpenSSL 3
 * (Apache-2.0), curl (curl licence), zlib and zstd (BSD-3-Clause), and on Windows the Microsoft Visual C++ runtime
 * (msvcp140, vcruntime140: free to redistribute, not an OSI licence). An accepted exception, as for the Python option
 * kafka (confluent-kafka bundles the same librdkafka); the C# option kafka says so in its licence note.
 */
export const LICENCE_URLS = {
  fare: { 'https://github.com/moodmosaic/Fare/blob/master/LICENSE': 'MIT' }, // 2.2.1
  'jmespath.net.parser': { 'https://github.com/jdevillard/JmesPath.Net/blob/master/LICENSE': 'Apache-2.0' }, // 1.1.0
  'librdkafka.redist': {
    'https://github.com/confluentinc/librdkafka/blob/master/LICENSES.txt': {
      spdx: 'BSD-2-Clause',
      file: 'LICENSES.txt',
      sha256: 'a9f8eb48f2a1a9d59f205abace0038707b9fafff3f58399be3c4958f9737cbdd',
    },
  }, // 2.16.0
  'simmetrics.net': { 'https://raw.githubusercontent.com/StefH/SimMetrics.Net/master/LICENSE': 'MIT' }, // 1.0.5
};
/** The text of a licence file as hashed: LF line ends, no trailing spaces, no leading or trailing blank lines. */
export function normaliseLicenceText(text) {
  return String(text)
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();
}

export function licenceTextSha256(text) {
  return createHash('sha256').update(normaliseLicenceText(text), 'utf8').digest('hex');
}

/** Why the SPDX expression is not allowed, or undefined. Parentheses group; OR needs one allowed side, AND every side. */
export function spdxExpressionProblem(expression) {
  const tokens = String(expression).replace(/([()])/g, ' $1 ').trim().split(/\s+/).filter(Boolean);
  let at = 0;
  const parseOr = () => {
    let allowed = parseAnd();
    while (tokens[at]?.toUpperCase() === 'OR') {
      at += 1;
      const right = parseAnd();
      allowed = allowed || right;
    }
    return allowed;
  };
  const parseAnd = () => {
    let allowed = parseWith();
    while (tokens[at]?.toUpperCase() === 'AND') {
      at += 1;
      const right = parseWith();
      allowed = allowed && right;
    }
    return allowed;
  };
  const parseWith = () => {
    const allowed = parseAtom();
    if (tokens[at]?.toUpperCase() === 'WITH') at += 2;
    return allowed;
  };
  const parseAtom = () => {
    const token = tokens[at];
    at += 1;
    if (token === '(') {
      const allowed = parseOr();
      if (tokens[at] !== ')') throw new Error(`unbalanced parentheses in "${expression}"`);
      at += 1;
      return allowed;
    }
    if (token === undefined) throw new Error(`incomplete licence expression "${expression}"`);
    return ALLOWED_SPDX.has(token.replace(/\+$/, ''));
  };
  try {
    if (tokens.length === 0) return 'an empty licence expression';
    const allowed = parseOr();
    if (at !== tokens.length) return `cannot read the licence expression "${expression}"`;
    return allowed ? undefined : `licence ${expression} is not an allowed OSI licence`;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

const decode = (text) =>
  text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** The licence of a nuspec: { type: 'expression' | 'file', value } from <license>, or { type: 'url', value }, or undefined. */
export function nuspecLicence(nuspec) {
  const licence = /<license\b([^>]*)>([\s\S]*?)<\/license>/.exec(nuspec);
  if (licence) {
    const type = /\btype\s*=\s*"([^"]*)"/.exec(licence[1])?.[1];
    if (type === 'expression' || type === 'file') return { type, value: decode(licence[2].trim()) };
  }
  const url = /<licenseUrl>([\s\S]*?)<\/licenseUrl>/.exec(nuspec);
  return url ? { type: 'url', value: decode(url[1].trim()) } : undefined;
}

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

/**
 * Why a <license type="file"> path may not be read, or undefined: it must be a relative path inside the package folder
 * (no drive, no root, no ".." segment), so a nuspec can never make the audit read another file.
 */
export function licenceFilePathProblem(path) {
  if (path.trim() === '') return 'an empty licence file path';
  if (isAbsolute(path) || /^[a-z]:/i.test(path) || /^[\\/]/.test(path)) return `the licence file path ${path} is absolute`;
  if (path.split(/[\\/]/).includes('..')) return `the licence file path ${path} leaves the package folder`;
  return undefined;
}

/**
 * The licence verdict of one package: { id, version, licence, problem? }. `readFile(relativePath)` reads a file of the
 * package folder (undefined when missing).
 */
export function auditPackage({ id, version }, readFile) {
  const denied = deniedNuGetPackage(id);
  if (denied) return { id, version, licence: 'denied', problem: `${id} is denied: ${denied}` };
  const nuspec = readFile(`${id.toLowerCase()}.nuspec`);
  if (nuspec === undefined) return { id, version, licence: 'unknown', problem: `${id} ${version}: no nuspec in the packages folder` };
  const licence = nuspecLicence(nuspec);
  if (licence === undefined) return { id, version, licence: 'none', problem: `${id} ${version} declares no licence` };
  if (licence.type === 'expression') {
    const problem = spdxExpressionProblem(licence.value);
    return { id, version, licence: licence.value, ...(problem ? { problem: `${id} ${version}: ${problem}` } : {}) };
  }
  if (licence.type === 'file') {
    const pathProblem = licenceFilePathProblem(licence.value);
    if (pathProblem) return { id, version, licence: 'file', problem: `${id} ${version}: ${pathProblem}` };
    const text = readFile(licence.value);
    if (text === undefined) return { id, version, licence: 'file', problem: `${id} ${version}: licence file ${licence.value} is missing` };
    const sha256 = licenceTextSha256(text);
    const spdx = LICENCE_FILES[id.toLowerCase()]?.[sha256];
    return spdx
      ? { id, version, licence: `${spdx} (file)` }
      : { id, version, licence: 'file', problem: `${id} ${version}: licence file ${licence.value} (SHA-256 ${sha256}) is not in the allow-list` };
  }
  const known = LICENCE_URLS[id.toLowerCase()]?.[licence.value];
  if (known === undefined) {
    return { id, version, licence: 'URL', problem: `${id} ${version}: only a licence URL (${licence.value}), not in the allow-list` };
  }
  if (typeof known === 'string') return { id, version, licence: `${known} (URL)` };
  const text = readFile(known.file);
  if (text === undefined) return { id, version, licence: 'URL', problem: `${id} ${version}: licence text ${known.file} is missing` };
  const sha256 = licenceTextSha256(text);
  return sha256 === known.sha256
    ? { id, version, licence: `${known.spdx} (URL, ${known.file})` }
    : { id, version, licence: 'URL', problem: `${id} ${version}: licence text ${known.file} (SHA-256 ${sha256}) is not the one read` };
}

/** Audits every package of the resolved graph; returns { packages, problems }. */
export function auditAssets(assets, packagesFolder, tfm) {
  const packages = resolvedPackages(assets, tfm).map((pkg) =>
    auditPackage(pkg, (file) => {
      const folder = resolve(packagesFolder, pkg.id.toLowerCase(), pkg.version.toLowerCase());
      const path = resolve(folder, file);
      const inside = relative(folder, path);
      if (inside === '' || inside.split(/[\\/]/)[0] === '..' || isAbsolute(inside)) return undefined;
      return existsSync(path) ? readFileSync(path, 'utf8') : undefined;
    }),
  );
  return { packages, problems: packages.filter((p) => p.problem).map((p) => p.problem) };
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
