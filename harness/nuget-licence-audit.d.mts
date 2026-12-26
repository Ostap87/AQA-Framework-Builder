/** The SPDX ids the licence policy allows. */
export const ALLOWED_SPDX: Set<string>;
/** Allowed licence files: exact id (lower case) -> SHA-256 of the normalised text -> SPDX id. */
export const LICENCE_FILES: Record<string, Record<string, string>>;
/** Allowed licence URLs: exact id (lower case) -> the version read, its URL and SPDX id, and the shipped text's hash. */
export const LICENCE_URLS: Record<string, { version: string; url: string; spdx: string; file?: string; sha256?: string }>;
/** The non-OSI licence-file exceptions: exact id (lower case) -> the restrictive option that must be chosen. */
export const RESTRICTIVE_LICENCE_OPTIONS: Record<string, string>;
/** Reviewed native binaries: exact id (lower case) -> the version and its runtimes/<rid>/native/ files. */
export const NATIVE_FILES: Record<string, { version: string; files: string[] }>;
/** Why the native files of a package differ from NATIVE_FILES, or undefined. */
export function nativeFilesProblem(pkg: { id: string; version: string }, files: string[]): string | undefined;
/** The runtimes/<rid>/native/ files of a package folder, with forward slashes, sorted. */
export function nativeFiles(folder: string): string[];
/** The text of a licence file as hashed: LF line ends, no trailing spaces, no leading or trailing blank lines. */
export function normaliseLicenceText(text: string): string;
export function licenceTextSha256(text: string): string;
/** Why the SPDX expression is not allowed, or undefined. */
export function spdxExpressionProblem(expression: string): string | undefined;
/** Why a nuspec licence file path is unsafe (empty, absolute or leaving the package folder), or undefined. */
export function licenceFilePathProblem(path: string): string | undefined;
/** The licence of a nuspec, or undefined. */
export function nuspecLicence(nuspec: string): { type: 'expression' | 'file' | 'url'; value: string } | undefined;
/** The packages of the resolved target of `tfm` in a project.assets.json, sorted by id. */
export function resolvedPackages(assets: unknown, tfm?: string): { id: string; version: string }[];
/** The licence verdict of one package; `readFile` reads a file of the package folder (undefined when missing). */
export function auditPackage(
  pkg: { id: string; version: string },
  readFile: (relativePath: string) => string | undefined,
  listNative?: () => string[],
  chosen?: ReadonlySet<string>,
): { id: string; version: string; licence: string; problem?: string };
/** Audits every package of the resolved graph. */
export function auditAssets(
  assets: unknown,
  packagesFolder: string,
  tfm?: string,
  chosen?: ReadonlySet<string>,
): { packages: { id: string; version: string; licence: string; problem?: string }[]; problems: string[] };
/** The packages folder of an assets file: its first packageFolders entry. */
export function assetsPackagesFolder(assets: unknown): string;