import type { PypiClient, PypiDownloadsClient, PypiProject, PypiProjectStatus, PypiRelease, PypiStatusClient } from '../src/freshness/pypi.ts';
import { PypiNotFoundError } from '../src/freshness/pypi.ts';

/** One release of a fake project: its upload date and, optionally, yank, Requires-Python and missing files. */
export interface FakePypiRelease {
  date?: string;
  yanked?: string | true;
  requiresPython?: string;
  noFiles?: boolean;
}

/** A fake PyPI project: its releases (a date string is a release on that date), status, repository and downloads. */
export interface FakePypiProject {
  releases: Record<string, string | FakePypiRelease>;
  status?: PypiProjectStatus;
  repo?: string;
  downloads?: number;
}

/**
 * A fake PyPI, Index API and pypistats.org (plan 9i, N3), the PyPI counterpart of `fakeNpm`: `name → project`; an Error
 * value makes the project fail; a missing name answers 404. `downloadsError` makes every download request fail (a
 * pypistats.org outage or rate limit); a project without `downloads` has no pypistats.org count (left out of the map).
 */
export function fakePypi(
  projects: Record<string, FakePypiProject | Error>,
  options: { downloadsError?: Error } = {},
): PypiClient & PypiStatusClient & PypiDownloadsClient & { calls: string[] } {
  const calls: string[] = [];
  const lookup = (name: string): FakePypiProject => {
    const entry = projects[name];
    if (entry === undefined) throw new PypiNotFoundError(name);
    if (entry instanceof Error) throw entry;
    return entry;
  };
  return {
    calls,
    async project(name): Promise<PypiProject> {
      calls.push(`project ${name}`);
      const p = lookup(name);
      const releases = Object.entries(p.releases).map(([version, value]): PypiRelease => {
        const r = typeof value === 'string' ? { date: value } : value;
        const yanked = r.yanked !== undefined && r.noFiles !== true;
        return {
          version,
          yanked,
          ...(typeof r.yanked === 'string' ? { yankedReason: r.yanked } : {}),
          hasFiles: r.noFiles !== true,
          ...(r.requiresPython === undefined ? {} : { requiresPython: r.requiresPython }),
          ...(r.date === undefined ? {} : { uploadedAt: r.date }),
        };
      });
      return { name, releases, ...(p.repo === undefined ? {} : { githubRepo: p.repo }) };
    },
    async projectStatus(name) {
      calls.push(`status ${name}`);
      const entry = projects[name];
      if (entry === undefined) return undefined;
      if (entry instanceof Error) throw entry;
      return entry.status ?? { status: 'active' };
    },
    async weeklyDownloads(names) {
      calls.push(`downloads ${names.join(',')}`);
      if (options.downloadsError !== undefined) throw options.downloadsError;
      const counts = new Map<string, number>();
      for (const name of names) {
        const entry = projects[name];
        if (entry instanceof Error) throw entry;
        if (entry?.downloads !== undefined) counts.set(name, entry.downloads);
      }
      return counts;
    },
  };
}
