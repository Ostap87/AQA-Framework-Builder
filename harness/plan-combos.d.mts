export type PathClass = 'docs' | 'app' | 'tests' | 'combo' | 'output' | 'harness-input' | 'unknown';
export interface Changed {
  status: string;
  path: string;
}
export interface MatrixEntry {
  os: string;
  shard: string;
  'shard-id': string;
}
export interface Plan {
  mode: 'all' | 'some' | 'none';
  combos: string[];
  reasons: string[];
  affected?: string[];
  deleted?: string[];
  warning?: boolean;
}
export interface PrePlanInput {
  event: string;
  baseRef: string;
  defaultBranch: string | undefined;
  mergeCommit: { ok: boolean; problem?: string; base?: string };
  changed: readonly Changed[];
  headCombos: readonly string[];
}
export interface Generated {
  headCombos: readonly string[];
  baseCombos: readonly string[];
  changedJson: readonly string[];
  baseFailed: readonly string[];
  differing: readonly { name: string; why: string }[];
}

/** A defect of the head commit: the plan job fails instead of answering. */
export class HeadDefect extends Error {
  constructor(message: string, details?: string);
  details: string | undefined;
}
export const OSES: string[];
export const COMBOS_PER_SHARD: number;
export const MAX_SHARDS: number;
export const HARNESS_INPUT: RegExp[];
/** The class of a changed path; the most conservative match wins. */
export function classifyPath(path: string): PathClass;
/** The matrix of the harness job for a plan. */
export function matrixFor(mode: Plan['mode'], count: number): { include: MatrixEntry[] };
/** What can be decided without generating; throws a HeadDefect for a head without combos or with an unsafe combo name. */
export function prePlan(input: PrePlanInput): Plan | { mode: 'compare'; deleted: string[] };
/** The plan from the two generations. */
export function selectAffected(pre: { deleted?: string[] }, data: Generated): Plan;
export function changedFiles(root: string, from: string, to: string): Changed[];
export function mergeCommitOf(root: string, prHeadSha: string | undefined): { ok: boolean; problem?: string; base?: string };
export function generateCombos(root: string, outDir: string, jobs?: number): Promise<{ names: string[]; failed: { name: string; output: string }[] }>;
/** Why the generated tree of a combo differs, or undefined. */
export function treeDifference(baseDir: string, headDir: string): string | undefined;
/** Throws unless `root` runs its own @fb/* packages. */
export function ownPackages(root: string): void;
export function plan(input: {
  headRoot: string;
  baseRoot?: string;
  baseRev: string | undefined;
  event: string;
  baseRef: string;
  defaultBranch: string | undefined;
  mergeCommit: { ok: boolean; problem?: string; base?: string };
  workDir: string;
  log?: (line: string) => void;
}): Promise<Plan>;
