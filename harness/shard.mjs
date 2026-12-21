// Plan 9i (R-P642): HARNESS_SHARD=k/n runs only shard k of n of the combo list, so CI can split a long harness job
// over several runners. The split is deterministic: the combo list is sorted and combo i goes to shard (i mod n) + 1,
// so the combos of one language (ts-*, py-*), which sort next to each other, spread over all shards.

/** The shard from HARNESS_SHARD (`k/n`, 1 <= k <= n), or undefined when it is unset or empty. */
export function parseShard(value) {
  const text = value?.trim();
  if (!text) return undefined;
  const match = /^(\d+)\/(\d+)$/.exec(text);
  const index = match ? Number(match[1]) : NaN;
  const count = match ? Number(match[2]) : NaN;
  if (!match || index < 1 || count < 1 || index > count) {
    throw new Error(`HARNESS_SHARD must be k/n with 1 <= k <= n (for example 1/2), got "${value}"`);
  }
  return { index, count };
}

/** The combos of `shard` among `names` (sorted first); all of them, unsorted, without a shard. */
export function shardCombos(names, shard) {
  if (!shard) return names;
  return [...names].sort().filter((_, i) => i % shard.count === shard.index - 1);
}
