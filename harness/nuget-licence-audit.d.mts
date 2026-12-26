import type { LicenceVerdict } from '../packages/cli/src/nuget-licence.ts';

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
/** The runtimes/<rid>/native/ files of a package folder, with forward slashes, sorted. */
export function nativeFiles(folder: string): string[];
/** The packages of the resolved target of `tfm` in a project.assets.json, sorted by id. */
export function resolvedPackages(assets: unknown, tfm?: string): { id: string; version: string }[];
/** Audits every package of the resolved graph. */
export function auditAssets(
  assets: unknown,
  packagesFolder: string,
  tfm?: string,
  chosen?: ReadonlySet<string>,
): { packages: LicenceVerdict[]; problems: string[] };
/** The packages folder of an assets file: its first packageFolders entry. */
export function assetsPackagesFolder(assets: unknown): string;
