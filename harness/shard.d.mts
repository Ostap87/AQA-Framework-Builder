export interface Shard {
  index: number;
  count: number;
}

/** The shard from HARNESS_SHARD (`k/n`, 1 <= k <= n), or undefined when it is unset or empty. */
export function parseShard(value: string | undefined): Shard | undefined;
/** The combos of `shard` among `names` (sorted first); all of them, unsorted, without a shard. */
export function shardCombos(names: readonly string[], shard: Shard | undefined): string[];
