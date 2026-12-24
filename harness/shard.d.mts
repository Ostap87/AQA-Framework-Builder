export interface Shard {
  index: number;
  count: number;
}

/** The shard from HARNESS_SHARD (`k/n`, 1 <= k <= n), or undefined when it is unset or empty. */
export function parseShard(value: string | undefined): Shard | undefined;
/** The combos of `shard` among `names` (sorted first); all of them, unsorted, without a shard. */
export function shardCombos(names: readonly string[], shard: Shard | undefined): string[];
/**
 * What to do when there is nothing to run: an error for an empty combo list, and for an empty shard with
 * HARNESS_REQUIRE_ALL=1; a note for an empty shard otherwise; undefined when there is something to run.
 */
export function nothingToRun(
  listed: readonly string[],
  names: readonly string[],
  shard: Shard | undefined,
  requireAll: boolean,
): { error: string } | { note: string } | undefined;
/** The combo names of HARNESS_COMBOS (separated by whitespace); none when it is unset or blank. */
export function combosFromEnv(value: string | undefined): string[];
