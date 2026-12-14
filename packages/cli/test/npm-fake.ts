import type { NpmClient, NpmDownloadsClient, NpmManifest, NpmManifestClient, NpmVersionInfo } from '../src/freshness/npm.ts';
import { NpmNotFoundError } from '../src/freshness/npm.ts';

/** One published version of a fake package: its release date and, optionally, deprecation, engines and repository. */
export interface FakeRelease {
  date?: string;
  deprecated?: string;
  node?: string;
  repo?: string;
}

/** A fake package: its versions (a date string is a release on that date), dist-tags and weekly downloads. */
export interface FakePackage {
  versions: Record<string, string | FakeRelease>;
  tags?: Record<string, string>;
  downloads?: number;
}

/**
 * A fake npm registry and downloads API (plan 7i2), the npm counterpart of `fakeClient`: `name → package`; an Error
 * value makes the package fail; a missing name answers 404. `latest` defaults to the newest stable version given.
 */
export function fakeNpm(packages: Record<string, FakePackage | Error>): NpmClient & NpmManifestClient & NpmDownloadsClient & { calls: string[] } {
  const calls: string[] = [];
  const lookup = (name: string): FakePackage => {
    const entry = packages[name];
    if (entry === undefined) throw new NpmNotFoundError(name);
    if (entry instanceof Error) throw entry;
    return entry;
  };
  const release = (value: string | FakeRelease): FakeRelease => (typeof value === 'string' ? { date: value } : value);
  return {
    calls,
    async packument(name) {
      calls.push(`packument ${name}`);
      const p = lookup(name);
      const versions = Object.entries(p.versions).map(([version, value]): NpmVersionInfo => {
        const r = release(value);
        return { version, ...(r.deprecated === undefined ? {} : { deprecated: r.deprecated }), ...(r.node === undefined ? {} : { node: r.node }) };
      });
      const stable = Object.keys(p.versions).filter((v) => !v.includes('-'));
      const latest = stable[stable.length - 1];
      return { name, distTags: p.tags ?? (latest === undefined ? {} : { latest }), versions };
    },
    async releasedAt(name, version) {
      calls.push(`releasedAt ${name}@${version}`);
      const value = lookup(name).versions[version];
      return value === undefined ? undefined : release(value).date;
    },
    async manifest(name, version): Promise<NpmManifest | undefined> {
      calls.push(`manifest ${name}@${version}`);
      const entry = packages[name];
      if (entry === undefined) return undefined;
      if (entry instanceof Error) throw entry;
      const value = entry.versions[version];
      if (value === undefined) return undefined;
      const r = release(value);
      return { version, ...(r.deprecated === undefined ? {} : { deprecated: r.deprecated }), ...(r.repo === undefined ? {} : { githubRepo: r.repo }) };
    },
    async weeklyDownloads(names) {
      calls.push(`downloads ${names.join(',')}`);
      const counts = new Map<string, number>();
      for (const name of names) {
        const p = lookup(name);
        if (p.downloads === undefined) throw new Error(`GET downloads ${name}: HTTP 404`);
        counts.set(name, p.downloads);
      }
      return counts;
    },
  };
}
