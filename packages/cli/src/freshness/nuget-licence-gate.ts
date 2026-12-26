/**
 * The licence gate of `fb freshness` for NuGet (plan 10i, R-C23): a new version is judged by the rules of the harness
 * audit (`auditPackage` in `../nuget-licence.ts`), with the files read from nuget.org instead of a restored folder.
 */
import { deniedNuGetPackage } from '@fb/engine';
import { auditPackage, LICENCE_FILES, LICENCE_URLS, NATIVE_FILES } from '../nuget-licence.ts';
import type { LicenceVerdict, PackageRef } from '../nuget-licence.ts';
import { nearestFramework, rangeMinimum } from './nuget-version.ts';
import { nugetKey, NupkgUnreadableError } from './nuget.ts';
import type { NugetClient, NugetRelease } from './nuget.ts';
import type { NupkgReader } from './nupkg.ts';

/** Thrown by the readers of a first pass: the verdict needs a file of the package archive. */
class NeedsArchive extends Error {}

/**
 * The licence verdict of one release. The nuspec decides most packages; the archive is downloaded only when the rules
 * read a licence text or list the native files. A package that cannot be read is not allowed; a network failure throws.
 */
export async function nugetLicence(client: NugetClient, pkg: PackageRef, chosen: ReadonlySet<string>): Promise<LicenceVerdict> {
  const denied = deniedNuGetPackage(pkg.id) !== undefined;
  const nuspec = denied ? undefined : await client.nuspec(pkg.id, pkg.version);
  const audit = (archive?: NupkgReader): LicenceVerdict =>
    auditPackage(
      pkg,
      (path) => {
        if (path === `${pkg.id.toLowerCase()}.nuspec`) return nuspec;
        if (archive === undefined) throw new NeedsArchive();
        return archive.readText(path);
      },
      () => {
        // Another version than the reviewed one fails by its number alone: no archive is needed for that.
        if (NATIVE_FILES[nugetKey(pkg.id)]?.version !== pkg.version) return [];
        if (archive === undefined) throw new NeedsArchive();
        return archive.nativeFiles();
      },
      chosen,
    );
  try {
    return audit();
  } catch (error) {
    if (!(error instanceof NeedsArchive)) throw error;
  }
  const unreadable = (why: string): LicenceVerdict => ({ ...pkg, licence: 'unknown', problem: `${pkg.id} ${pkg.version}: ${why}` });
  let archive: NupkgReader | undefined;
  try {
    archive = await client.archive(pkg.id, pkg.version);
  } catch (error) {
    if (error instanceof NupkgUnreadableError) return unreadable(error.message);
    throw error;
  }
  if (archive === undefined) return unreadable('no package archive on nuget.org');
  try {
    return audit(archive);
  } catch (error) {
    return unreadable(error instanceof Error ? error.message : String(error));
  }
}

/** Whether the rules name the id: denied, or allowed for one text, one URL or one set of native files only. */
const namedByRules = (id: string): boolean =>
  deniedNuGetPackage(id) !== undefined || [LICENCE_FILES, LICENCE_URLS, NATIVE_FILES].some((rules) => Object.hasOwn(rules, nugetKey(id)));

/**
 * The verdict of a new version of a catalog package: its own licence, then its direct dependencies for the catalog's
 * .NET versions that the rules name (a denied id, a pinned licence text or native binary), in the lowest version the
 * range allows, the one NuGet restores. The whole resolved graph is audited by the harness run of the weekly check.
 */
export async function releaseLicence(
  client: NugetClient,
  id: string,
  release: NugetRelease,
  dotnetMajors: number[],
  chosen: ReadonlySet<string>,
): Promise<LicenceVerdict> {
  const own = await nugetLicence(client, { id, version: release.version }, chosen);
  if (own.problem !== undefined) return own;
  const frameworks = release.groups.map((g) => g.framework);
  const used = new Set(dotnetMajors.map((major) => nearestFramework(frameworks, major)));
  for (const dependency of release.groups.filter((g) => used.has(g.framework)).flatMap((g) => g.dependencies)) {
    if (!namedByRules(dependency.id)) continue;
    const version = rangeMinimum(dependency.range ?? '');
    const verdict: LicenceVerdict =
      version === undefined && deniedNuGetPackage(dependency.id) === undefined
        ? { id: dependency.id, version: dependency.range ?? '', licence: 'unknown', problem: `${dependency.id}: no lowest version in the range "${dependency.range ?? ''}"` }
        : await nugetLicence(client, { id: dependency.id, version: version ?? '' }, chosen);
    if (verdict.problem !== undefined) return { ...own, problem: `${id} ${release.version} depends on a package that is not allowed: ${verdict.problem}` };
  }
  return own;
}
