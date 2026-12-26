/**
 * Read-only access to nuget.org (plan 10i), the NuGet counterpart of `pypi.ts`; tests inject a fake (no network in unit
 * tests). The V3 API (https://learn.microsoft.com/nuget/api/overview) without a key: the service index, the package
 * metadata (registrations), the flat container (nuspec, nupkg) and the search service (total downloads).
 */
import { fetchBytesWithTimeout, fetchWithTimeout, REQUEST_TIMEOUT_MS, ResponseTooLargeError } from '../http-timeout.ts';
import { day, githubRepoOf, limiter, retryAfterMs } from './npm.ts';
import { compareNugetVersions, normalizeNugetVersion } from './nuget-version.ts';
import { openNupkg } from './nupkg.ts';
import type { NupkgReader } from './nupkg.ts';

/** A direct dependency of a release: the exact id and the version range as the package declares it. */
export interface NugetDependency {
  id: string;
  range?: string;
}

/** The dependencies of a release for one target framework (`net10.0`, `.NETStandard2.0`, empty: any framework). */
export interface NugetDependencyGroup {
  framework: string;
  dependencies: NugetDependency[];
}

export interface NugetDeprecation {
  /** `Legacy`, `CriticalBugs`, `Other`. */
  reasons: string[];
  message?: string;
  /** The id of the package to use instead. */
  alternate?: string;
}

/** One release of a package, from its registration. */
export interface NugetRelease {
  /** The normalised version (`normalizeNugetVersion`). */
  version: string;
  /** Unlisted: hidden from search by its owner, but still restorable. */
  listed: boolean;
  deprecation?: NugetDeprecation;
  /** `YYYY-MM-DD` (UTC); absent for an unlisted release (nuget.org writes the year 1900). */
  publishedAt?: string;
  /** Empty: the package declares no groups, so its target frameworks are unknown. */
  groups: NugetDependencyGroup[];
}

export interface NugetPackageInfo {
  id: string;
  releases: NugetRelease[];
}

export interface NugetClient {
  /** The package with every release; throws `NugetNotFoundError` when nuget.org does not know the id. */
  package(id: string): Promise<NugetPackageInfo>;
  /** The nuspec of a release; undefined when nuget.org has none (404). */
  nuspec(id: string, version: string): Promise<string | undefined>;
  /**
   * The package archive, for a licence text or a list of native files; undefined on 404. Throws
   * `NupkgUnreadableError` for an archive that is too large or broken (not a network failure).
   */
  archive(id: string, version: string): Promise<NupkgReader | undefined>;
}

export interface NugetDownloadsClient {
  /**
   * The downloads of all versions since each package was published (nuget.org's search service; it gives no weekly
   * number), keyed by the id as given. An id the search does not list (unlisted, unknown) is left out of the map.
   */
  totalDownloads(ids: string[]): Promise<Map<string, number>>;
}

/** `package()` of an id nuget.org does not know (404). */
export class NugetNotFoundError extends Error {
  constructor(id: string) {
    super(`NuGet package ${id} was not found`);
    this.name = 'NugetNotFoundError';
  }
}

/** A package archive that cannot be checked: larger than `MAX_NUPKG_BYTES`, or no plain ZIP file. */
export class NupkgUnreadableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NupkgUnreadableError';
  }
}

export const NUGET_INDEX = 'https://api.nuget.org/v3/index.json';
/** Where the total downloads come from: the search service the service index names. */
export const NUGET_DOWNLOADS_SOURCE = 'https://azuresearch-usnc.nuget.org/query';
/** The largest package archive that is downloaded (Magick.NET-Q8-AnyCPU 15.1.2 has 98 MiB). */
export const MAX_NUPKG_BYTES = 160 * 1024 * 1024;

/** Ids are case-insensitive: one key for `NUnit` and `nunit`. */
export const nugetKey = (id: string): string => id.toLowerCase();

const NUGET_ID = /^[A-Za-z0-9_](?:[A-Za-z0-9_.-]*[A-Za-z0-9_])?$/;

/** `owner/name` of the GitHub repository in a nuspec: `<repository url>`, else `<projectUrl>`; undefined when neither is on GitHub. */
export function nuspecGithubRepo(nuspec: string): string | undefined {
  const urls = [/<repository\b[^>]*?\burl\s*=\s*"([^"]*)"/i.exec(nuspec)?.[1], /<projectUrl>\s*([^<]*?)\s*<\/projectUrl>/i.exec(nuspec)?.[1]];
  for (const url of urls) {
    if (url === undefined || !/^(?:git\+)?(?:https?|git):\/\/(?:www\.)?github\.com\//i.test(url)) continue;
    const repo = githubRepoOf(url);
    if (repo !== undefined && !/^(sponsors|orgs|apps|marketplace)\//i.test(repo)) return repo;
  }
  return undefined;
}

type Json = Record<string, unknown>;
const list = (value: unknown): Json[] => (Array.isArray(value) ? value.filter((v): v is Json => typeof v === 'object' && v !== null) : []);
const str = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined);

/** A release from the `catalogEntry` of a registration leaf; undefined without a version. */
export function nugetRelease(entry: Json): NugetRelease | undefined {
  const version = str(entry['version']);
  if (version === undefined) return undefined;
  const deprecation = entry['deprecation'] as Json | undefined;
  const published = day(entry['published']);
  const message = str(deprecation?.['message']);
  const alternate = str((deprecation?.['alternatePackage'] as Json | undefined)?.['id']);
  const reasons = deprecation?.['reasons'];
  return {
    version: normalizeNugetVersion(version),
    listed: entry['listed'] !== false,
    ...(typeof deprecation !== 'object' || deprecation === null
      ? {}
      : {
          deprecation: {
            reasons: (Array.isArray(reasons) ? reasons : [reasons]).filter((r): r is string => typeof r === 'string'),
            ...(message === undefined ? {} : { message }),
            ...(alternate === undefined ? {} : { alternate }),
          },
        }),
    ...(published === undefined || published < '2000' ? {} : { publishedAt: published }),
    groups: list(entry['dependencyGroups']).map((g) => ({
      framework: str(g['targetFramework']) ?? '',
      dependencies: list(g['dependencies']).flatMap((d) => {
        const id = str(d['id']);
        const range = str(d['range']);
        return id === undefined ? [] : [{ id, ...(range === undefined ? {} : { range }) }];
      }),
    })),
  };
}

export interface HttpNugetClientOptions {
  fetch?: typeof fetch;
  indexUrl?: string;
  concurrency?: number;
  retries?: number;
  /** Base of the exponential wait before a retry (never shorter than `Retry-After`); tests pass 0. */
  retryDelayMs?: number;
  /** The timeout of one request (default 30 s); a timeout is retried like a network error. */
  timeoutMs?: number;
  /** The timeout of one package archive (default 120 s). */
  archiveTimeoutMs?: number;
}

/** The service URLs of the index: the metadata and the packages on api.nuget.org, the search on hosts of nuget.org. */
interface Services {
  registrations: string;
  packages: string;
  search: string[];
}

export function httpNugetClient(options: HttpNugetClientOptions = {}): NugetClient & NugetDownloadsClient {
  const doFetch = options.fetch ?? fetch;
  const indexUrl = options.indexUrl ?? NUGET_INDEX;
  const retries = options.retries ?? 3;
  const retryDelayMs = options.retryDelayMs ?? 1000;
  const limit = limiter(options.concurrency ?? 6);
  const archiveLimit = limiter(2);
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const cache = new Map<string, Promise<unknown>>();
  const headers = { 'user-agent': 'aqa-framework-builder-freshness' };

  /** `url` when it is HTTPS on api.nuget.org (`search`: on any host of nuget.org), whatever an answer names; else an error. */
  function allowed(url: unknown, search = false): string {
    const parsed = typeof url === 'string' && URL.canParse(url) ? new URL(url) : undefined;
    const host = parsed?.hostname ?? '';
    const ok = host === 'api.nuget.org' || (search && host.endsWith('.nuget.org'));
    if (parsed === undefined || !ok || parsed.protocol !== 'https:' || parsed.port !== '' || parsed.username !== '' || parsed.password !== '') {
      throw new Error(`nuget.org names an address that is not its own: ${String(url)}`);
    }
    return parsed.href;
  }

  /** The answer of `request`, or undefined on 404. Retries network errors and timeouts, 5xx and 429 with backoff. */
  async function retried<T extends { response: Response }>(url: string, request: () => Promise<T>): Promise<T | undefined> {
    for (let attempt = 0; ; attempt++) {
      let answer: T | undefined;
      let failure: unknown;
      try {
        answer = await request();
      } catch (error) {
        if (error instanceof ResponseTooLargeError) throw error;
        failure = error;
      }
      const status = answer?.response.status;
      const retryable = status === undefined || status >= 500 || status === 429;
      if (!retryable || attempt >= retries) {
        if (answer === undefined) throw new Error(`GET ${url}: ${String(failure)}`);
        if (status === 404) return undefined;
        if (!answer.response.ok) throw new Error(`GET ${url}: HTTP ${status}`);
        return answer;
      }
      const wait = answer === undefined ? undefined : retryAfterMs(answer.response.headers.get('retry-after'));
      const delay = retryDelayMs === 0 ? 0 : Math.max(wait ?? 0, retryDelayMs * 2 ** attempt);
      if (delay > 0) await new Promise((resolve) => setTimeout(resolve, Math.min(delay, 60_000)));
    }
  }

  const text = async (url: string): Promise<string | undefined> =>
    (await retried(url, () => limit(() => fetchWithTimeout(doFetch, url, headers, timeoutMs, 'error'))))?.text;
  const json = async (url: string): Promise<Json | undefined> => {
    const body = await text(url);
    return body === undefined ? undefined : (JSON.parse(body) as Json);
  };

  function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    let entry = cache.get(key) as Promise<T> | undefined;
    if (entry === undefined) {
      entry = load();
      cache.set(key, entry);
    }
    return entry;
  }

  const services = (): Promise<Services> =>
    cached('index', async () => {
      const index = await json(allowed(indexUrl));
      const resources = list(index?.['resources']);
      const named = (type: string): unknown[] => resources.filter((r) => r['@type'] === type).map((r) => r['@id']);
      const one = (type: string): string => {
        const [url] = named(type);
        if (url === undefined) throw new Error(`the service index of nuget.org has no ${type}`);
        return allowed(url).replace(/\/+$/, '');
      };
      const search = [...new Set([...named('SearchQueryService/3.5.0'), ...named('SearchQueryService')])];
      return { registrations: one('RegistrationsBaseUrl/3.6.0'), packages: one('PackageBaseAddress/3.0.0'), search: search.map((u) => allowed(u, true)) };
    });

  /** The path segment of an id or a version: checked, so catalog data can never build another URL. */
  function segment(id: string, version?: string): string {
    if (!NUGET_ID.test(id)) throw new Error(`"${id}" is not a NuGet package id`);
    if (version !== undefined && !/^[0-9][0-9A-Za-z.-]*$/.test(version)) throw new Error(`"${version}" is not a NuGet version`);
    return (version ?? id).toLowerCase();
  }
  const fileUrl = async (id: string, version: string, name: (id: string, version: string) => string): Promise<string> => {
    const normalized = normalizeNugetVersion(version);
    const [i, v] = [segment(id), segment(id, normalized)];
    return `${(await services()).packages}/${i}/${v}/${name(i, v)}`;
  };

  return {
    package(id) {
      return cached(`package ${nugetKey(id)}`, async () => {
        const index = await json(`${(await services()).registrations}/${segment(id)}/index.json`);
        if (index === undefined) throw new NugetNotFoundError(id);
        const pages = await Promise.all(
          list(index['items']).map(async (page) => (Array.isArray(page['items']) ? page : ((await json(allowed(page['@id']))) ?? {}))),
        );
        const releases = pages.flatMap((p) => list(p['items'])).flatMap((leaf) => nugetRelease((leaf['catalogEntry'] ?? {}) as Json) ?? []);
        return { id, releases: releases.sort((a, b) => compareNugetVersions(a.version, b.version)) };
      });
    },
    nuspec(id, version) {
      return cached(`nuspec ${nugetKey(id)} ${version}`, async () => text(await fileUrl(id, version, (i) => `${i}.nuspec`)));
    },
    async archive(id, version) {
      const url = await fileUrl(id, version, (i, v) => `${i}.${v}.nupkg`);
      const archiveTimeout = options.archiveTimeoutMs ?? 120_000;
      try {
        const answer = await retried(url, () => archiveLimit(() => fetchBytesWithTimeout(doFetch, url, headers, archiveTimeout, MAX_NUPKG_BYTES)));
        if (answer === undefined) return undefined;
        try {
          return openNupkg(answer.bytes ?? new Uint8Array());
        } catch (error) {
          throw new NupkgUnreadableError(error instanceof Error ? error.message : String(error));
        }
      } catch (error) {
        if (error instanceof ResponseTooLargeError) throw new NupkgUnreadableError(error.message);
        throw error;
      }
    },
    async totalDownloads(ids) {
      const { search } = await services();
      if (search.length === 0) throw new Error('the service index of nuget.org has no search service');
      const counts = new Map<string, number>();
      await Promise.all(
        [...new Set(ids)].map(async (id) => {
          const query = `?q=packageid:${encodeURIComponent(segment(id))}&prerelease=true&semVerLevel=2.0.0&take=1`;
          let body: Json | undefined;
          let failure: unknown;
          // The index names a second host for the time the first one is down.
          for (const url of search) {
            try {
              body = await cached(`downloads ${nugetKey(id)} ${url}`, () => json(`${url}${query}`));
              failure = undefined;
              break;
            } catch (error) {
              failure = error;
            }
          }
          if (failure !== undefined) throw failure;
          const found = list(body?.['data']).find((p) => typeof p['id'] === 'string' && nugetKey(p['id']) === nugetKey(id));
          const total = found?.['totalDownloads'];
          if (typeof total === 'number' && Number.isInteger(total) && total >= 0) counts.set(id, total);
        }),
      );
      return counts;
    },
  };
}
