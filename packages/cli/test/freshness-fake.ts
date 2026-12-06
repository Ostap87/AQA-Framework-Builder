import type { MavenClient } from '../src/freshness/maven.ts';

/** A fake Maven Central: `coordinate → { version: release date }`; an Error value makes the coordinate fail. */
export function fakeClient(releases: Record<string, Record<string, string | undefined> | Error>): MavenClient & { calls: string[] } {
  const calls: string[] = [];
  const lookup = (g: string, a: string): Record<string, string | undefined> => {
    const entry = releases[`${g}:${a}`];
    if (entry === undefined) throw new Error('HTTP 404');
    if (entry instanceof Error) throw entry;
    return entry;
  };
  return {
    calls,
    async versions(g, a) {
      calls.push(`versions ${g}:${a}`);
      return Object.keys(lookup(g, a));
    },
    async releasedAt(g, a, v) {
      calls.push(`releasedAt ${g}:${a}:${v}`);
      return lookup(g, a)[v];
    },
  };
}
