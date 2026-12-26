export interface FreshnessMatrix {
  include: { shard: string; 'shard-id': string }[];
}
export function freshnessShards(
  changed: { java: boolean; typescript: boolean; python: boolean; csharp: boolean },
  names: readonly string[],
): { combos: string[]; matrix: FreshnessMatrix };
