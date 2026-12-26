import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  LICENCE_FILES,
  LICENCE_URLS,
  NATIVE_FILES,
  RESTRICTIVE_LICENCE_OPTIONS,
  auditPackage,
  licenceFilePathProblem,
  licenceTextSha256,
  nativeFiles,
  normaliseLicenceText,
  nuspecLicence,
  resolvedPackages,
  spdxExpressionProblem,
} from '../../../harness/nuget-licence-audit.mjs';

// Plan 10a (licence policy section 2, R-C12): the licence audit of the resolved NuGet graph of a generated C# project.

const nuspec = (licence: string) =>
  `<?xml version="1.0" encoding="utf-8"?><package><metadata><id>X</id><version>1.0.0</version>${licence}</metadata></package>`;
const files = (entries: Record<string, string>) => (path: string) => entries[path];

describe('harness/nuget-licence-audit.mjs', () => {
  it('reads only the target of the project TFM, so a dependency group of another framework never counts', () => {
    // MSTest.TestAdapter lists Microsoft.Testing.Extensions.Retry in its UAP10 group: it is in the libraries section but
    // not in the net10.0 target.
    const assets = {
      targets: {
        '.NETCoreApp,Version=v10.0': {
          'MSTest.TestAdapter/4.0.2': { type: 'package' },
          'Acme.Tests/1.0.0': { type: 'project' },
          'AwesomeAssertions/9.3.0': { type: 'package' },
        },
        '.NETCoreApp,Version=v10.0/win-x64': { 'Microsoft.Testing.Extensions.Retry/2.0.0': { type: 'package' } },
      },
      libraries: { 'Microsoft.Testing.Extensions.Retry/2.0.0': { type: 'package' } },
    };
    expect(resolvedPackages(assets, 'net10.0')).toEqual([
      { id: 'AwesomeAssertions', version: '9.3.0' },
      { id: 'MSTest.TestAdapter', version: '4.0.2' },
    ]);
    expect(() => resolvedPackages(assets, 'net11.0')).toThrow(/no target for net11.0/);
  });

  it('denies an id of the deny-list in any case, and only the exact id', () => {
    const mit = files({ 'fluentassertions.nuspec': nuspec('<license type="expression">MIT</license>') });
    expect(auditPackage({ id: 'fluentassertions', version: '8.0.0' }, mit).problem).toMatch(/fluentassertions is denied: Xceed/);
    expect(auditPackage({ id: 'Moq', version: '4.20.72' }, () => undefined).problem).toMatch(/Moq is denied/);
    const web = files({ 'fluentassertions.web.nuspec': nuspec('<license type="expression">MIT</license>') });
    expect(auditPackage({ id: 'FluentAssertions.Web', version: '1.0.0' }, web).problem).toBeUndefined();
  });

  it('denies the GPL MySQL packages of Oracle (plan 10d), but not MySqlConnector', () => {
    const gpl = files({ 'mysql.data.nuspec': nuspec('<license type="expression">GPL-2.0-only WITH Universal-FOSS-exception-1.0</license>') });
    expect(auditPackage({ id: 'MySql.Data', version: '9.5.0' }, gpl).problem).toMatch(/MySql\.Data is denied: GPL-2\.0-only/);
    expect(auditPackage({ id: 'mysql.entityframeworkcore', version: '10.0.0' }, () => undefined).problem).toMatch(/is denied: GPL/);
    const mit = files({ 'mysqlconnector.nuspec': nuspec('<license type="expression">MIT</license>') });
    expect(auditPackage({ id: 'MySqlConnector', version: '2.5.0' }, mit).problem).toBeUndefined();
  });

  it('allows SPDX expressions of allowed licences: OR needs one allowed side, AND every side', () => {
    expect(spdxExpressionProblem('MIT')).toBeUndefined();
    expect(spdxExpressionProblem('MIT OR GPL-3.0-only')).toBeUndefined();
    expect(spdxExpressionProblem('(Apache-2.0 AND MIT) OR AGPL-3.0-only')).toBeUndefined();
    expect(spdxExpressionProblem('Apache-2.0 WITH LLVM-exception')).toBeUndefined();
    expect(spdxExpressionProblem('MIT AND GPL-3.0-only')).toMatch(/not an allowed OSI licence/);
    expect(spdxExpressionProblem('AGPL-3.0-only')).toMatch(/not an allowed OSI licence/);
    expect(spdxExpressionProblem('(MIT')).toMatch(/unbalanced/);
    expect(spdxExpressionProblem('')).toBe('an empty licence expression');
  });

  it('allows a licence file only with the hash of its known text, so a changed text fails', () => {
    const [sha256, spdx] = Object.entries(LICENCE_FILES.bogus!)[0]!;
    expect(spdx).toBe('MIT');
    const known = 'some text';
    expect(licenceTextSha256(known)).not.toBe(sha256);
    const pkg = { id: 'Bogus', version: '35.6.5' };
    const changed = files({ 'bogus.nuspec': nuspec('<license type="file">LICENSE</license>'), LICENSE: known });
    expect(auditPackage(pkg, changed).problem).toMatch(/licence file LICENSE \(SHA-256 [0-9a-f]{64}\) is not in the allow-list/);
    const missing = files({ 'bogus.nuspec': nuspec('<license type="file">LICENSE</license>') });
    expect(auditPackage(pkg, missing).problem).toMatch(/licence file LICENSE is missing/);
  });

  it('allows a non-OSI licence file only with its restrictive option chosen (QA 10d L-5)', () => {
    const id = 'microsoft.data.sqlclient.sni.runtime';
    expect(RESTRICTIVE_LICENCE_OPTIONS[id]).toBe('mssql');
    const terms = 'MICROSOFT SOFTWARE LICENSE TERMS (test)';
    const known = LICENCE_FILES[id]! as Record<string, string>;
    known[licenceTextSha256(terms)] = 'LicenseRef-Microsoft-SNI';
    try {
      const sni = files({ [`${id}.nuspec`]: nuspec('<license type="file">LICENSE.txt</license>'), 'LICENSE.txt': terms });
      const pkg = { id: 'Microsoft.Data.SqlClient.SNI.runtime', version: '8.0.0' };
      expect(auditPackage(pkg, sni, () => [], new Set(['dapper', 'mssql'])).problem).toBeUndefined();
      expect(auditPackage(pkg, sni, () => [], new Set(['dapper', 'postgresql'])).problem).toBe(
        'Microsoft.Data.SqlClient.SNI.runtime 8.0.0: LicenseRef-Microsoft-SNI is allowed only with the restrictive option mssql, which is not chosen',
      );
      expect(auditPackage(pkg, sni).problem).toBeUndefined();
    } finally {
      delete known[licenceTextSha256(terms)];
    }
  });

  it('reads a licence file only inside the package folder (QA 10a L-5)', () => {
    for (const path of ['LICENSE', 'docs/LICENSE.txt', 'docs\\LICENSE.md', 'my..licence']) expect(licenceFilePathProblem(path), path).toBeUndefined();
    for (const path of ['/etc/passwd', '\\\\server\\share\\LICENSE', 'C:\\Windows\\win.ini', 'c:LICENSE']) {
      expect(licenceFilePathProblem(path), path).toMatch(/is absolute/);
    }
    for (const path of ['../LICENSE', 'docs/../../x', '..\\..\\LICENSE']) expect(licenceFilePathProblem(path), path).toMatch(/leaves the package folder/);
    expect(licenceFilePathProblem(' ')).toBe('an empty licence file path');
    let read = false;
    const reader = (path: string) => {
      if (path !== 'bogus.nuspec') read = true;
      return path === 'bogus.nuspec' ? nuspec('<license type="file">../other/LICENSE</license>') : 'MIT';
    };
    expect(auditPackage({ id: 'Bogus', version: '35.6.5' }, reader).problem).toBe(
      'Bogus 35.6.5: the licence file path ../other/LICENSE leaves the package folder',
    );
    expect(read).toBe(false);
  });

  it('hashes the normalised text: line ends, trailing spaces and outer blank lines do not count', () => {
    expect(normaliseLicenceText('\uFEFF\r\n MIT License  \r\n\r\nText\t\r\n\r\n')).toBe('MIT License\n\nText');
    expect(licenceTextSha256('MIT License\r\n')).toBe(licenceTextSha256('\nMIT License'));
  });

  it('fails a package with only a licence URL or no licence at all', () => {
    const url = files({ 'microsoft.extensions.primitives.nuspec': nuspec('<licenseUrl>http://go.microsoft.com/fwlink/?LinkId=329770</licenseUrl>') });
    expect(auditPackage({ id: 'Microsoft.Extensions.Primitives', version: '1.1.1' }, url).problem).toMatch(
      /only a licence URL \(http:\/\/go.microsoft.com\/fwlink\/\?LinkId=329770\), not in the allow-list/,
    );
    const none = files({ 'x.nuspec': nuspec('') });
    expect(auditPackage({ id: 'X', version: '1.0.0' }, none).problem).toMatch(/declares no licence/);
    expect(auditPackage({ id: 'X', version: '1.0.0' }, () => undefined).problem).toMatch(/no nuspec/);
  });

  it('allows a known licence URL whose package ships the text only with the hash of that text (QA 10c M-3)', () => {
    const known = LICENCE_URLS['librdkafka.redist']!;
    expect(known).toMatchObject({ spdx: 'BSD-2-Clause', file: 'LICENSES.txt', sha256: expect.stringMatching(/^[0-9a-f]{64}$/) });
    const file = 'LICENSES.txt';
    const pkg = { id: 'librdkafka.redist', version: known.version };
    const read = (text?: string) =>
      files({ 'librdkafka.redist.nuspec': nuspec(`<licenseUrl>${known.url}</licenseUrl>`), ...(text === undefined ? {} : { [file]: text }) });
    expect(auditPackage(pkg, read('changed text')).problem).toMatch(/licence text LICENSES.txt \(SHA-256 [0-9a-f]{64}\) is not the one read/);
    expect(auditPackage(pkg, read()).problem).toMatch(/licence text LICENSES.txt is missing/);
  });

  it('allows a licence URL only for the version whose licence was read (expert 10c S2)', () => {
    const { version, url } = LICENCE_URLS['fare']!;
    const read = files({ 'fare.nuspec': nuspec(`<licenseUrl>${url}</licenseUrl>`) });
    expect(auditPackage({ id: 'Fare', version }, read)).toEqual({ id: 'Fare', version, licence: 'MIT (URL)' });
    expect(auditPackage({ id: 'Fare', version: '9.9.9' }, read).problem).toBe(`Fare 9.9.9: licence URL read for ${version} only (LICENCE_URLS)`);
  });

  it('fails a package with native binaries unless they are exactly the reviewed ones (expert 10c S3)', () => {
    const { version, files: reviewed } = NATIVE_FILES['pactnet']!;
    const pkg = { id: 'PactNet', version };
    const read = files({ 'pactnet.nuspec': nuspec('<license type="expression">MIT</license>') });
    expect(auditPackage(pkg, read, () => [...reviewed]).problem).toBeUndefined();
    expect(auditPackage(pkg, read, () => [...reviewed, 'runtimes/win-x64/native/extra.dll']).problem).toBe(
      `PactNet ${version}: native files differ from the reviewed ones (new runtimes/win-x64/native/extra.dll)`,
    );
    expect(auditPackage(pkg, read, () => reviewed.slice(1)).problem).toMatch(/native files differ .*\(missing runtimes\/linux-arm64/);
    expect(auditPackage({ id: 'PactNet', version: '9.9.9' }, read, () => [...reviewed]).problem).toBe(
      `PactNet 9.9.9: native files not reviewed (NATIVE_FILES covers ${version} only)`,
    );
    expect(NATIVE_FILES['librdkafka.redist']!.files).toEqual(expect.arrayContaining(['runtimes/win-x64/native/z.dll']));
  });

  it('lists the runtimes/<rid>/native files of a package folder', () => {
    const folder = mkdtempSync(join(process.cwd(), '.native-files-'));
    try {
      for (const file of ['runtimes/win-x64/native/a.dll', 'runtimes/linux-x64/native/sub/b.so', 'runtimes/win-x64/lib/c.dll', 'lib/d.dll']) {
        mkdirSync(dirname(join(folder, file)), { recursive: true });
        writeFileSync(join(folder, file), '');
      }
      expect(nativeFiles(folder)).toEqual(['runtimes/linux-x64/native/sub/b.so', 'runtimes/win-x64/native/a.dll']);
      expect(nativeFiles(join(folder, 'missing'))).toEqual([]);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it('allows a licence URL only for the version read and with the hash of the text it ships (10h fix F12)', () => {
    const known = LICENCE_URLS['system.security.cryptography.protecteddata']!;
    expect(known).toMatchObject({ version: '4.5.0', spdx: 'MIT', file: 'LICENSE.TXT' });
    const mit = 'The MIT License (MIT)\n\nCopyright (c) .NET Foundation and Contributors';
    const pkg = (text: string | undefined) =>
      files({
        'system.security.cryptography.protecteddata.nuspec': nuspec(`<licenseUrl>${known.url}</licenseUrl>`),
        ...(text === undefined ? {} : { 'LICENSE.TXT': text }),
      });
    const id = 'System.Security.Cryptography.ProtectedData';
    const shipped = { ...LICENCE_URLS };
    try {
      LICENCE_URLS['system.security.cryptography.protecteddata'] = { ...known, sha256: licenceTextSha256(mit) };
      expect(auditPackage({ id, version: '4.5.0' }, pkg(`${mit}\r\n`))).toEqual({ id, version: '4.5.0', licence: 'MIT (URL, LICENSE.TXT)' });
      expect(auditPackage({ id, version: '4.5.0' }, pkg('changed text')).problem).toMatch(
        /licence text LICENSE.TXT \(SHA-256 [0-9a-f]{64}\) is not the one read/,
      );
      expect(auditPackage({ id, version: '4.5.0' }, pkg(undefined)).problem).toMatch(/licence text LICENSE.TXT is missing/);
      expect(auditPackage({ id, version: '4.7.0' }, pkg(mit)).problem).toMatch(/licence URL read for 4.5.0 only/);
    } finally {
      Object.assign(LICENCE_URLS, shipped);
    }
  });

  it('prefers <license> to <licenseUrl> and decodes XML entities', () => {
    expect(nuspecLicence(nuspec('<license type="expression">MIT</license><licenseUrl>https://x</licenseUrl>'))).toEqual({
      type: 'expression',
      value: 'MIT',
    });
    expect(nuspecLicence(nuspec('<licenseUrl>https://x?a=1&amp;b=2</licenseUrl>'))).toEqual({ type: 'url', value: 'https://x?a=1&b=2' });
  });
});