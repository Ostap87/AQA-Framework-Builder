import { NugetNotFoundError } from '../src/freshness/nuget.ts';
import type { NugetClient, NugetDependencyGroup, NugetDeprecation, NugetDownloadsClient, NugetPackageInfo } from '../src/freshness/nuget.ts';
import { compareNugetVersions } from '../src/freshness/nuget-version.ts';
import type { NupkgReader } from '../src/freshness/nupkg.ts';

/** One release of a fake package: its publication date and, optionally, frameworks, dependencies, licence and files. */
export interface FakeNugetRelease {
  date?: string;
  unlisted?: true;
  deprecated?: NugetDeprecation;
  /** The target frameworks (default: `net8.0`); an empty list: the package declares none. */
  frameworks?: string[];
  /** Dependencies of every framework: id → range. */
  dependencies?: Record<string, string>;
  /** The licence elements of the nuspec (default: the MIT expression). */
  licence?: string;
  /** Files of the archive; an Error makes the archive fail. */
  files?: Record<string, string> | Error;
}

export interface FakeNugetPackage {
  releases: Record<string, string | FakeNugetRelease>;
  repo?: string;
  downloads?: number;
}

/**
 * A fake nuget.org (plan 10i), the NuGet counterpart of `fakePypi`: `id → package`, found in any letter case; an Error
 * value makes the package fail; a missing id answers 404. `calls` lists every request.
 */
export function fakeNuget(
  packages: Record<string, FakeNugetPackage | Error>,
  options: { downloadsError?: Error } = {},
): NugetClient & NugetDownloadsClient & { calls: string[] } {
  const calls: string[] = [];
  const byKey = new Map(Object.entries(packages).map(([id, p]) => [id.toLowerCase(), p]));
  const lookup = (id: string): FakeNugetPackage => {
    const entry = byKey.get(id.toLowerCase());
    if (entry === undefined) throw new NugetNotFoundError(id);
    if (entry instanceof Error) throw entry;
    return entry;
  };
  const release = (id: string, version: string): FakeNugetRelease | undefined => {
    const entry = byKey.get(id.toLowerCase());
    if (entry === undefined || entry instanceof Error) return undefined;
    const value = entry.releases[version];
    return typeof value === 'string' ? { date: value } : value;
  };
  return {
    calls,
    async package(id): Promise<NugetPackageInfo> {
      calls.push(`package ${id}`);
      const releases = Object.keys(lookup(id).releases).map((version) => {
        const r = release(id, version)!;
        const dependencies = Object.entries(r.dependencies ?? {}).map(([d, range]) => ({ id: d, range }));
        return {
          version,
          listed: r.unlisted !== true,
          ...(r.deprecated === undefined ? {} : { deprecation: r.deprecated }),
          ...(r.date === undefined ? {} : { publishedAt: r.date }),
          groups: (r.frameworks ?? ['net8.0']).map((framework): NugetDependencyGroup => ({ framework, dependencies })),
        };
      });
      return { id, releases: releases.sort((a, b) => compareNugetVersions(a.version, b.version)) };
    },
    async nuspec(id, version) {
      calls.push(`nuspec ${id} ${version}`);
      const r = release(id, version);
      if (r === undefined) return undefined;
      const repo = lookup(id).repo;
      return (
        `<?xml version="1.0"?><package><metadata><id>${id}</id><version>${version}</version>` +
        `${r.licence ?? '<license type="expression">MIT</license>'}` +
        `${repo === undefined ? '' : `<repository type="git" url="https://github.com/${repo}.git" commit="abc" />`}</metadata></package>`
      );
    },
    async archive(id, version): Promise<NupkgReader | undefined> {
      calls.push(`archive ${id} ${version}`);
      const files = release(id, version)?.files;
      if (files instanceof Error) throw files;
      if (files === undefined) return undefined;
      return { readText: (path) => files[path], nativeFiles: () => Object.keys(files).filter((f) => f.startsWith('runtimes/')).sort() };
    },
    async totalDownloads(ids) {
      calls.push(`downloads ${ids.join(',')}`);
      if (options.downloadsError !== undefined) throw options.downloadsError;
      const counts = new Map<string, number>();
      for (const id of ids) {
        const entry = byKey.get(id.toLowerCase());
        if (entry instanceof Error) throw entry;
        if (entry?.downloads !== undefined) counts.set(id, entry.downloads);
      }
      return counts;
    },
  };
}
