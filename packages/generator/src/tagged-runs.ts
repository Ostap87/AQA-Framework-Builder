/**
 * Tagged runs (plan 7c3 TypeScript, plan 9b Python): the `taggedRuns` of the resolved variants name groups of tests the
 * default run leaves out (tests that start Docker containers, load tests...), each run on its own command. Shared by the
 * TypeScript (`test:<tag>` scripts) and the Python (pytest markers and `-m`) generators.
 */
import type { ResolvedProject } from '@fb/engine';

export const byName = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The tags of the tagged runs (`taggedRuns` of every resolved variant, each once, sorted; plan 7c3). */
export function taggedRunsOf(resolved: ResolvedProject): string[] {
  return [...new Set(resolved.options.flatMap(({ variant }) => variant.taggedRuns ?? []))].sort(byName);
}

/** The pytest marker expression that leaves `tags` out: `not docker`, `not (docker or perf)`; `''` without tags. */
export function taggedRunsDeselect(tags: string[]): string {
  if (tags.length === 0) return '';
  return tags.length === 1 ? `not ${tags[0]}` : `not (${tags.join(' or ')})`;
}
