/** Relative POSIX paths of every file under `root`, sorted. */
export function listFiles(root: string): string[];
/** The catalogVersion of the shallowest framework-builder.json under `root`, or undefined. */
export function catalogVersionOf(root: string, files?: string[]): string | undefined;
/** `text` with the catalogVersion token `version` replaced in its two printed forms only. */
export function normaliseCatalogVersion(text: string, version: string | undefined): string;
/** Compares two generated trees (see compare-trees.mjs). */
export function compareTrees(
  dirA: string,
  dirB: string,
): {
  removed: string[];
  added: string[];
  different: string[];
  catalogVersionOnly: string[];
  versionA: string | undefined;
  versionB: string | undefined;
  files: number;
};
