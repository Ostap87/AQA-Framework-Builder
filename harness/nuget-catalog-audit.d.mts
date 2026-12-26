import type { CatalogFile } from '../packages/cli/src/freshness/targets.ts';

export interface NewPackage {
  id: string;
  version: string;
  optionIds: string[];
}
export function newPackages(files: readonly Pick<CatalogFile, 'option'>[], baseFiles: readonly Pick<CatalogFile, 'option'>[]): NewPackage[];
export function auditProject(pkg: { id: string; version: string }, tfm: string): string;
export function packageProblems(
  pkg: { id: string; version: string },
  restored: readonly { tfm: string; assets: unknown }[],
  chosen: ReadonlySet<string>,
  packagesFolder?: string,
): string[];
