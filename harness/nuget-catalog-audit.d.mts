import type { CatalogFile } from '../packages/cli/src/freshness/targets.ts';

export interface NewPackage {
  id: string;
  version: string;
  optionIds: string[];
}
export function newPackages(files: readonly Pick<CatalogFile, 'option'>[], baseFiles: readonly Pick<CatalogFile, 'option'>[]): NewPackage[];
export function certainOptions(files: readonly Pick<CatalogFile, 'option'>[], pkg: NewPackage): Set<string>;
export interface Companions {
  runner: string | undefined;
  chosen: Set<string>;
  packages: { id: string; version: string }[];
}
export function companions(files: readonly Pick<CatalogFile, 'option'>[], pkg: NewPackage): Companions[];
export function auditProject(pkg: { id: string; version: string }, tfm: string, others?: readonly { id: string; version: string }[]): string;
export function packageProblems(
  pkg: { id: string; version: string },
  restored: readonly { tfm: string; runner?: string; assets: unknown; chosen?: ReadonlySet<string> }[],
  chosen: ReadonlySet<string>,
  packagesFolder?: string,
): string[];
