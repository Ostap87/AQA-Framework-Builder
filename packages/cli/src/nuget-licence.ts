/**
 * The licence rules of NuGet packages (plan 10a, licence policy section 2, R-C12, R-C23), used by
 * `harness/nuget-licence-audit.mjs` for the resolved graph of a generated C# project and by `fb freshness` for a new
 * version of a catalog package (plan 10i). The rules read nothing themselves: the caller passes the readers.
 */
import { createHash } from 'node:crypto';
import { isAbsolute } from 'node:path';
import { deniedNuGetPackage } from '@fb/engine';

export interface PackageRef {
  id: string;
  version: string;
}

export interface NuspecLicence {
  type: 'expression' | 'file' | 'url';
  value: string;
}

export interface LicenceVerdict extends PackageRef {
  licence: string;
  /** Why the package is not allowed; absent when it is. */
  problem?: string;
}

/** The SPDX ids of the OSI licences the policy allows (section 2.1). */
export const ALLOWED_SPDX = new Set<string>([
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
export const LICENCE_FILES: Record<string, Record<string, string>> = {
  'allure.net.commons': { f416ebb65e0ad27f515504530e43132b327b795e4fa8c320c3655a85801458c1: 'Apache-2.0' }, // 2.15.0
  'allure.nunit': { f416ebb65e0ad27f515504530e43132b327b795e4fa8c320c3655a85801458c1: 'Apache-2.0' }, // 2.15.0
  'allure.reqnroll': { f416ebb65e0ad27f515504530e43132b327b795e4fa8c320c3655a85801458c1: 'Apache-2.0' }, // 2.15.0
  'appium.webdriver': { '283ea6cc2997a1a70da0049e09adf9317bb60ca1b51279b65196b83a69e1996b': 'Apache-2.0' }, // 9.1.0
  // Apache-2.0 followed by the notices of the permissive binaries it once bundled (Json.NET MIT, Castle Core Apache-2.0).
  'apache.avro': { '267ce075e4563aa07b918edbcdf5ec09bb9b199886cf778097b0b9241c48fc8a': 'Apache-2.0' }, // 1.12.2
  // Azure.Storage.Blobs: the Apache License 2.0 and a FlatBuffers notice under the same licence.
  'apache.arrow': { c5ef729c88c86a308dc10edf8942d6f110fabe2cd8896e79764a761bed197999: 'Apache-2.0' }, // 22.1.0
  // OPCFoundation.NetStandard.Opc.Ua: its in-memory cache.
  'bitfaster.caching': { fa13bb6ca4a74cdce026bfaae8ac74e11ea128fe83a622f4caeac769b53f5c07: 'MIT' }, // 2.6.1
  bogus: { '1fab9d14e83e0f391a1eb6e2de18e0c765eec61cf79e9c84fc45d71211f89e48': 'MIT' }, // 35.6.5
  dotnetenv: { '9ab3a3fef75e67f4181deacce686585dbc552cb80ed5c692ce86ce2344df5bf6': 'MIT' }, // 3.2.0
  // Free, not OSI: only the restrictive (non-default, licence-noted) db options bring these.
  // The native Windows SNI of Microsoft.Data.SqlClient 8 (option mssql): Microsoft Software License Terms.
  'microsoft.data.sqlclient.sni.runtime': {
    '581a363f21a2f1befe12f91ab0c72cd38d3da2509b1081a2e99c17428f84e642': 'LicenseRef-Microsoft-SNI', // 8.0.0
  },
  // Oracle Free Distribution, Hosting, and Use Terms and Conditions v1.0 (option oracle).
  'oracle.entityframeworkcore': {
    '610bf6afc461c955e59d9664ab6babaa2773e72e24899890ccda790f14cae50a': 'LicenseRef-Oracle-Free-Distribution-Hosting-Use', // 10.23.26400
  },
  'oracle.manageddataaccess.core': {
    '610bf6afc461c955e59d9664ab6babaa2773e72e24899890ccda790f14cae50a': 'LicenseRef-Oracle-Free-Distribution-Hosting-Use', // 23.26.401
  },
  mqttnet: { '01a613e51d4ba57ad429bf47d32d2a9736bd1c990f15bf01204b9a0391b726c0': 'MIT' }, // 5.2.0.1603
  'mqttnet.server': { '01a613e51d4ba57ad429bf47d32d2a9736bd1c990f15bf01204b9a0391b726c0': 'MIT' }, // 5.2.0.1603
  nmodbus: { '7d15d39dea4b2a77678af77569496ca6ab6e53d29014f4b7fe90e64729ca6f32': 'MIT' }, // 3.0.83
  // NUnit.Engine.Api comes with Qase.NUnit.Reporter (plan 10e).
  'nunit.engine.api': { cdf85295e2d578e0f1cc34ae512706f2b106d55b34ff662bb26b04236abd646f: 'MIT' }, // 3.15.0
  'qase.apiclient.v1': { '283ea6cc2997a1a70da0049e09adf9317bb60ca1b51279b65196b83a69e1996b': 'Apache-2.0' }, // 2.5.1
  'qase.apiclient.v2': { '283ea6cc2997a1a70da0049e09adf9317bb60ca1b51279b65196b83a69e1996b': 'Apache-2.0' }, // 2.5.1
  'qase.csharp.commons': { '283ea6cc2997a1a70da0049e09adf9317bb60ca1b51279b65196b83a69e1996b': 'Apache-2.0' }, // 2.5.1
  'qase.nunit.reporter': { '283ea6cc2997a1a70da0049e09adf9317bb60ca1b51279b65196b83a69e1996b': 'Apache-2.0' }, // 2.5.1
  // The native SQLite of EF Core Sqlite 11 on net11.0 (SQLitePCLRaw 3.x): public domain, the one exception (D-17).
  sqlite: { '17b02af7ea391c7f1ceb8d31388298b8e3f4b14b38b0a00af48eb960cdacf5a5': 'LicenseRef-public-domain' }, // 3.53.4
};

/**
 * The licence-file exceptions that are not OSI (plan 10d): exact id (lower case) -> the restrictive option that must
 * be chosen. A combo that brings such a package without that option fails, so a non-restrictive option can never pull
 * it in silently.
 */
export const RESTRICTIVE_LICENCE_OPTIONS: Record<string, string> = {
  'microsoft.data.sqlclient.sni.runtime': 'mssql',
  'oracle.entityframeworkcore': 'oracle',
  'oracle.manageddataaccess.core': 'oracle',
};

/**
 * Packages with only a licence URL: exact id (lower case) -> { version, url, spdx }, plus { file, sha256 } when the
 * package ships the text: then that file must have the hash of the text that was read (see LICENCE_FILES), so a changed
 * text fails. An entry holds for the one version whose licence was read: these URLs point at the master branch of their
 * repositories, so the text behind them may change without a new package and the offline audit cannot hash it; another
 * version fails until its licence is read again.
 * - Fare 2.2.1 (MIT, Nikos Baxevanis), JmesPath.Net.Parser 1.1.0 (Apache-2.0) and SimMetrics.Net 1.0.5 (MIT, Stef
 *   Heyenrath; a port of SimMetricsCore, MIT) come with WireMock.Net.Minimal and ship no text. Fare 2.2.2 declares MIT as
 *   an SPDX expression, but WireMock's dependencies (Handlebars.Net.Helpers.Xeger, RandomDataGenerator.Net) resolve
 *   2.2.1, and lifting it would take a direct reference in every WireMock project only for the metadata.
 * - librdkafka.redist 2.16.0, the native client of Confluent.Kafka, is BSD-2-Clause (LICENSES.txt: the sources it
 *   bundles are MIT, BSD, zlib, ISC, Apache-2.0 or public domain). Its native binaries also bundle libraries whose
 *   licences LICENSES.txt does not carry: OpenSSL 3 (Apache-2.0), curl (curl licence), zlib (Zlib), zstd (BSD-3-Clause
 *   OR GPL-2.0) and, on Windows, the Microsoft Visual C++ runtime (msvcp140, vcruntime140: proprietary, redistributable
 *   free of charge); the Linux builds may link further libraries statically. An accepted exception, as for the Python
 *   option kafka (confluent-kafka bundles the same librdkafka); the C# option kafka says so in its licence note, and
 *   NATIVE_FILES pins the binaries that were reviewed.
 * - system.security.cryptography.protecteddata 4.5.0 (plan 10h): Azure.Identity reaches it through
 *   Microsoft.Identity.Client.Extensions.Msal; the URL is the MIT licence of the archived dotnet/corefx repository, and
 *   the package ships that text as LICENSE.TXT.
 * - Microsoft.Extensions.Logging.Abstractions 2.0.0: MongoDB.Driver brings it in a .NET 10 project without another package
 *   that lifts it. The package ships no text; the URL is the Apache-2.0 notice of aspnet/Home at the tag 2.0.0.
 */
export const LICENCE_URLS: Record<string, { version: string; url: string; spdx: string; file?: string; sha256?: string }> = {
  fare: { version: '2.2.1', url: 'https://github.com/moodmosaic/Fare/blob/master/LICENSE', spdx: 'MIT' },
  'jmespath.net.parser': {
    version: '1.1.0',
    url: 'https://github.com/jdevillard/JmesPath.Net/blob/master/LICENSE',
    spdx: 'Apache-2.0',
  },
  'librdkafka.redist': {
    version: '2.16.0',
    url: 'https://github.com/confluentinc/librdkafka/blob/master/LICENSES.txt',
    spdx: 'BSD-2-Clause',
    file: 'LICENSES.txt',
    sha256: 'a9f8eb48f2a1a9d59f205abace0038707b9fafff3f58399be3c4958f9737cbdd',
  },
  'microsoft.extensions.logging.abstractions': {
    version: '2.0.0',
    url: 'https://raw.githubusercontent.com/aspnet/Home/2.0.0/LICENSE.txt',
    spdx: 'Apache-2.0',
  },
  'simmetrics.net': {
    version: '1.0.5',
    url: 'https://raw.githubusercontent.com/StefH/SimMetrics.Net/master/LICENSE',
    spdx: 'MIT',
  },
  'system.security.cryptography.protecteddata': {
    version: '4.5.0',
    url: 'https://github.com/dotnet/corefx/blob/master/LICENSE.TXT',
    spdx: 'MIT',
    file: 'LICENSE.TXT',
    sha256: 'ae48df11a335dc1a615f4f938b69cba73bcf4485c4f97af49b38efb0f216353b',
  },
};

/**
 * Packages that ship native binaries the licence review covered: exact id (lower case) -> { version, files }, the files
 * under runtimes/<rid>/native/ of that version (forward slashes, sorted). Any other version, or a file added or
 * missing, fails: a new binary may bring a library (and a licence) nobody read.
 * - librdkafka.redist: librdkafka with OpenSSL, curl, zlib, zstd and the Visual C++ runtime (see LICENCE_URLS).
 * - Magick.NET-Q8-AnyCPU: ImageMagick with its delegate libraries (LGPL, MPL, BSD and similar; the Notice.txt of the
 *   package lists them, the licence note of the C# option visual-comparator names them).
 * - PactNet: pact_ffi, the Rust core of Pact (MIT); the Rust crates it links statically are not visible to this audit.
 */
export const NATIVE_FILES: Record<string, { version: string; files: string[] }> = {
  'librdkafka.redist': {
    version: '2.16.0',
    files: [
      'runtimes/linux-arm64/native/alpine-librdkafka.so',
      'runtimes/linux-arm64/native/librdkafka.so',
      'runtimes/linux-s390x/native/librdkafka.so',
      'runtimes/linux-x64/native/alpine-librdkafka.so',
      'runtimes/linux-x64/native/centos8-librdkafka.so',
      'runtimes/linux-x64/native/librdkafka.so',
      'runtimes/osx-arm64/native/librdkafka.dylib',
      'runtimes/osx-x64/native/librdkafka.dylib',
      'runtimes/win-x64/native/libcrypto-3-x64.dll',
      'runtimes/win-x64/native/libcurl.dll',
      'runtimes/win-x64/native/librdkafka.dll',
      'runtimes/win-x64/native/librdkafkacpp.dll',
      'runtimes/win-x64/native/libssl-3-x64.dll',
      'runtimes/win-x64/native/msvcp140.dll',
      'runtimes/win-x64/native/vcruntime140.dll',
      'runtimes/win-x64/native/z.dll',
      'runtimes/win-x64/native/zstd.dll',
      'runtimes/win-x86/native/libcrypto-3.dll',
      'runtimes/win-x86/native/libcurl.dll',
      'runtimes/win-x86/native/librdkafka.dll',
      'runtimes/win-x86/native/librdkafkacpp.dll',
      'runtimes/win-x86/native/libssl-3.dll',
      'runtimes/win-x86/native/msvcp140.dll',
      'runtimes/win-x86/native/vcruntime140.dll',
      'runtimes/win-x86/native/z.dll',
      'runtimes/win-x86/native/zstd.dll',
    ],
  },
  'magick.net-q8-anycpu': {
    version: '15.1.2',
    files: [
      'runtimes/linux-arm64/native/Magick.Native-Q8-arm64.dll.so',
      'runtimes/linux-musl-arm64/native/Magick.Native-Q8-arm64.dll.so',
      'runtimes/linux-musl-x64/native/Magick.Native-Q8-x64.dll.so',
      'runtimes/linux-x64/native/Magick.Native-Q8-x64.dll.so',
      'runtimes/osx-arm64/native/Magick.Native-Q8-arm64.dll.dylib',
      'runtimes/win-arm64/native/Magick.Native-Q8-arm64.dll',
      'runtimes/win-x64/native/Magick.Native-Q8-x64.dll',
      'runtimes/win-x86/native/Magick.Native-Q8-x86.dll',
    ],
  },
  pactnet: {
    version: '5.1.0',
    files: [
      'runtimes/linux-arm64/native/libpact_ffi.so',
      'runtimes/linux-x64/native/libpact_ffi.so',
      'runtimes/osx-arm64/native/libpact_ffi.dylib',
      'runtimes/osx-x64/native/libpact_ffi.dylib',
      'runtimes/win-x64/native/pact_ffi.dll',
    ],
  },
};

/** Why the native files of a package differ from the reviewed ones (NATIVE_FILES), or undefined. */
export function nativeFilesProblem({ id, version }: PackageRef, files: string[]): string | undefined {
  const reviewed = NATIVE_FILES[id.toLowerCase()];
  if (reviewed === undefined) return undefined;
  if (reviewed.version !== version) {
    return `${id} ${version}: native files not reviewed (NATIVE_FILES covers ${reviewed.version} only)`;
  }
  const actual = new Set(files);
  const added = files.filter((file) => !reviewed.files.includes(file));
  const missing = reviewed.files.filter((file) => !actual.has(file));
  if (added.length === 0 && missing.length === 0) return undefined;
  const parts = [...(added.length ? [`new ${added.join(', ')}`] : []), ...(missing.length ? [`missing ${missing.join(', ')}`] : [])];
  return `${id} ${version}: native files differ from the reviewed ones (${parts.join('; ')})`;
}

/** The text of a licence file as hashed: LF line ends, no trailing spaces, no leading or trailing blank lines. */
export function normaliseLicenceText(text: string): string {
  return text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();
}

export function licenceTextSha256(text: string): string {
  return createHash('sha256').update(normaliseLicenceText(text), 'utf8').digest('hex');
}

/** Why the SPDX expression is not allowed, or undefined. Parentheses group; OR needs one allowed side, AND every side. */
export function spdxExpressionProblem(expression: string): string | undefined {
  const tokens = expression.replace(/([()])/g, ' $1 ').trim().split(/\s+/).filter(Boolean);
  let at = 0;
  const parseOr = (): boolean => {
    let allowed = parseAnd();
    while (tokens[at]?.toUpperCase() === 'OR') {
      at += 1;
      const right = parseAnd();
      allowed = allowed || right;
    }
    return allowed;
  };
  const parseAnd = (): boolean => {
    let allowed = parseWith();
    while (tokens[at]?.toUpperCase() === 'AND') {
      at += 1;
      const right = parseWith();
      allowed = allowed && right;
    }
    return allowed;
  };
  const parseWith = (): boolean => {
    const allowed = parseAtom();
    if (tokens[at]?.toUpperCase() === 'WITH') at += 2;
    return allowed;
  };
  const parseAtom = (): boolean => {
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

const decode = (text: string): string =>
  text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** The licence of a nuspec: { type: 'expression' | 'file', value } from <license>, or { type: 'url', value }, or undefined. */
export function nuspecLicence(nuspec: string): NuspecLicence | undefined {
  const licence = /<license\b([^>]*)>([\s\S]*?)<\/license>/.exec(nuspec);
  if (licence) {
    const type = /\btype\s*=\s*"([^"]*)"/.exec(licence[1]!)?.[1];
    if (type === 'expression' || type === 'file') return { type, value: decode(licence[2]!.trim()) };
  }
  const url = /<licenseUrl>([\s\S]*?)<\/licenseUrl>/.exec(nuspec);
  return url ? { type: 'url', value: decode(url[1]!.trim()) } : undefined;
}

/**
 * Why a <license type="file"> path may not be read, or undefined: it must be a relative path inside the package folder
 * (no drive, no root, no ".." segment), so a nuspec can never make the audit read another file.
 */
export function licenceFilePathProblem(path: string): string | undefined {
  if (path.trim() === '') return 'an empty licence file path';
  if (isAbsolute(path) || /^[a-z]:/i.test(path) || /^[\\/]/.test(path)) return `the licence file path ${path} is absolute`;
  if (path.split(/[\\/]/).includes('..')) return `the licence file path ${path} leaves the package folder`;
  return undefined;
}

/**
 * The licence verdict of one package: { id, version, licence, problem? }. `readFile(relativePath)` reads a file of the
 * package folder (undefined when missing); `listNative()` lists its runtimes/<rid>/native/ files (see NATIVE_FILES).
 * `chosen` (the chosen option ids) checks RESTRICTIVE_LICENCE_OPTIONS; without it (the command line) that check is skipped.
 */
export function auditPackage(
  pkg: PackageRef,
  readFile: (relativePath: string) => string | undefined,
  listNative: () => string[] = () => [],
  chosen?: ReadonlySet<string>,
): LicenceVerdict {
  const verdict = licenceVerdict(pkg, readFile, chosen);
  if (verdict.problem) return verdict;
  const problem = nativeFilesProblem(pkg, NATIVE_FILES[pkg.id.toLowerCase()] ? listNative() : []);
  return problem ? { ...verdict, problem } : verdict;
}

function licenceVerdict({ id, version }: PackageRef, readFile: (relativePath: string) => string | undefined, chosen: ReadonlySet<string> | undefined): LicenceVerdict {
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
    const option = RESTRICTIVE_LICENCE_OPTIONS[id.toLowerCase()];
    if (spdx && option && chosen && !chosen.has(option)) {
      return { id, version, licence: `${spdx} (file)`, problem: `${id} ${version}: ${spdx} is allowed only with the restrictive option ${option}, which is not chosen` };
    }
    return spdx
      ? { id, version, licence: `${spdx} (file)` }
      : { id, version, licence: 'file', problem: `${id} ${version}: licence file ${licence.value} (SHA-256 ${sha256}) is not in the allow-list` };
  }
  const known = LICENCE_URLS[id.toLowerCase()];
  if (known === undefined || known.url !== licence.value) {
    return { id, version, licence: 'URL', problem: `${id} ${version}: only a licence URL (${licence.value}), not in the allow-list` };
  }
  if (known.version !== version) {
    return { id, version, licence: 'URL', problem: `${id} ${version}: licence URL read for ${known.version} only (LICENCE_URLS)` };
  }
  if (known.file === undefined) return { id, version, licence: `${known.spdx} (URL)` };
  const text = readFile(known.file);
  if (text === undefined) return { id, version, licence: 'URL', problem: `${id} ${version}: licence text ${known.file} is missing` };
  const sha256 = licenceTextSha256(text);
  return sha256 === known.sha256
    ? { id, version, licence: `${known.spdx} (URL, ${known.file})` }
    : { id, version, licence: 'URL', problem: `${id} ${version}: licence text ${known.file} (SHA-256 ${sha256}) is not the one read` };
}
