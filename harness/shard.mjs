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

/**
 * Review R-4 (R-P668): what to do when there is nothing to run. An empty combo list is an error (a moved combo
 * directory or a broken checkout must not pass CI); an empty shard (more shards than combos) is a note locally, but an
 * error with HARNESS_REQUIRE_ALL=1 (CI), where it means a wrong matrix. Undefined when there is something to run.
 */
export function nothingToRun(listed, names, shard, requireAll) {
  if (listed.length === 0) return { error: 'no combo to run: harness/combos has no combo file' };
  if (names.length > 0 || !shard) return undefined;
  const what = `shard ${shard.index}/${shard.count} has no combo (more shards than combos)`;
  return requireAll ? { error: `${what}; HARNESS_REQUIRE_ALL=1 makes this an error` } : { note: `Nothing to run: ${what}` };
}

/** Z3-10: the combo names of HARNESS_COMBOS (separated by whitespace); none when it is unset or blank. */
export function combosFromEnv(value) {
  return (value ?? '').split(/\s+/).filter((name) => name !== '');
}
