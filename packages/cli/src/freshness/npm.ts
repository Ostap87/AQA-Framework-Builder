/**
 * Read-only access to the npm registry and the npm downloads API (plan 7i2); tests inject a fake (no network in unit
 * tests). https://github.com/npm/registry/blob/main/docs/REGISTRY-API.md,
 * https://github.com/npm/registry/blob/main/docs/responses/package-metadata.md, https://github.com/npm/registry/blob/main/docs/download-counts.md
 */

/** One published version of a package, from the abbreviated metadata. */
export interface NpmVersionInfo {
  version: string;
  /** The deprecation message; absent when the version is not deprecated. */
  deprecated?: string;
  /** `engines.node` of the version's package.json; absent when it declares none. */
  node?: string;
}

/** The abbreviated metadata (`Accept: application/vnd.npm.install-v1+json`) of a package. */
export interface NpmPackument {
  name: string;
  distTags: Record<string, string>;
  versions: NpmVersionInfo[];
}

/** The parts of one version's manifest (`GET /<name>/<version>`) that `fb status` and `fb metrics` read. */
export interface NpmManifest {
  version: string;
  deprecated?: string;
  /** `owner/name` of the GitHub repository in the manifest's `repository` field; absent when not on GitHub. */
  githubRepo?: string;
}

export interface NpmClient {
  /** Every published version; throws `NpmNotFoundError` when the registry does not know the package. */
  packument(name: string): Promise<NpmPackument>;
  /** The publication date (`YYYY-MM-DD`, UTC) of one version: `time[<version>]` of the full metadata. */
  releasedAt(name: string, version: string): Promise<string | undefined>;
}

export interface NpmManifestClient {
  /** The manifest of one version; `undefined` when the registry answers 404 (package or version not found). */
  manifest(name: string, version: string): Promise<NpmManifest | undefined>;
}

export interface NpmDownloadsClient {
  /**
   * Downloads of the last 7 days (`/downloads/point/last-week/<names>`) of every name. Throws when one is unavailable.
   * Unscoped names go in bulk requests (up to 128 a request), scoped ones one by one: the API rate-limits hard.
   */
  weeklyDownloads(names: string[]): Promise<Map<string, number>>;
}

/** The most names of one bulk downloads request (https://github.com/npm/registry/blob/main/docs/download-counts.md). */
export const DOWNLOADS_BULK_MAX = 128;

/** `packument()` of a name the registry does not know (404). */
export class NpmNotFoundError extends Error {
  constructor(name: string) {
    super(`npm package ${name} was not found`);
    this.name = 'NpmNotFoundError';
  }
}

export const NPM_REGISTRY = 'https://registry.npmjs.org';
export const NPM_DOWNLOADS_API = 'https://api.npmjs.org';
export const ABBREVIATED_METADATA = 'application/vnd.npm.install-v1+json';

/**
 * The npm package a `packageManager` value (`pnpm@12.29.0`, `yarn@4.19.0`) is published as (R-T603): pnpm as
 * `pnpm`; Yarn 2+ (Berry, which Corepack installs) as `@yarnpkg/cli-dist` (`yarn` on npm is Yarn 1).
 */
export const PACKAGE_MANAGER_PACKAGES: Record<string, string> = { pnpm: 'pnpm', yarn: '@yarnpkg/cli-dist' };

/** The URL path of a package name: a scoped name keeps its `@` and encodes its slash (`@scope%2Fname`). */
export function encodePackageName(name: string): string {
  return name.replace('/', '%2F');
}

/**
 * `owner/name` of a GitHub repository URL or npm `repository` shorthand; undefined when it is not on GitHub or not a
 * valid owner and name. The host is anchored (github.com or www.github.com, after an optional scheme and user, or
 * scp-like `git@github.com:`); the owner is letters, digits and hyphens; the name is no `.` or `..` (plan 9i, security
 * review RN3-8: PyPI project URLs and npm manifests feed it, and the result goes into GitHub API paths).
 */
export function githubRepoOf(repository: unknown): string | undefined {
  const url = typeof repository === 'string' ? repository : typeof repository === 'object' && repository !== null ? (repository as { url?: unknown }).url : undefined;
  if (typeof url !== 'string') return undefined;
  const full = /^(?:[A-Za-z][A-Za-z0-9+.-]*:\/\/(?:[^@/\s]+@)?|[^@/\s:]+@)?(?:www\.)?github\.com[/:]([^/#?\s]+)\/([^/#?\s]+?)(?:[/#?].*)?$/.exec(url);
  const m = full ?? /^(?:github:)?([^/#?\s:]+)\/([^/#?\s:]+)$/.exec(url);
  if (m === null) return undefined;
  const owner = m[1]!;
  const name = m[2]!.replace(/\.git$/, '');
  if (!/^[A-Za-z0-9-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(name) || name === '.' || name === '..') return undefined;
  return `${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
}

export interface HttpNpmClientOptions {
  fetch?: typeof fetch;
  registryUrl?: string;
  downloadsUrl?: string;
  concurrency?: number;
  retries?: number;
  /** Base of the exponential wait before a retry (never shorter than `Retry-After`); tests pass 0. */
  retryDelayMs?: number;
  /** Pause between two requests to the downloads API, which rate-limits hard (default 500 ms); tests pass 0. */
  downloadsIntervalMs?: number;
}

/** Runs at most `concurrency` tasks at a time (shared with the PyPI client, plan 9i). */
export function limiter(concurrency: number): <T>(task: () => Promise<T>) => Promise<T> {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (active >= concurrency) await new Promise<void>((resolve) => waiting.push(resolve));
    active++;
    try {
      return await task();
    } finally {
      active--;
      waiting.shift()?.();
    }
  };
}

/** The UTC day (`YYYY-MM-DD`) of a timestamp; undefined when unreadable. */
export const day = (timestamp: unknown): string | undefined => {
  if (typeof timestamp !== 'string') return undefined;
  const time = Date.parse(timestamp);
  return Number.isNaN(time) ? undefined : new Date(time).toISOString().slice(0, 10);
};

/** Seconds of a `Retry-After` header (seconds or an HTTP date); undefined when missing or unreadable. */
export function retryAfterMs(header: string | null, now: number = Date.now()): number | undefined {
  if (header === null) return undefined;
  if (/^\d+$/.test(header.trim())) return Number(header.trim()) * 1000;
  const time = Date.parse(header);
  return Number.isNaN(time) ? undefined : Math.max(0, time - now);
}

export function httpNpmClient(options: HttpNpmClientOptions = {}): NpmClient & NpmManifestClient & NpmDownloadsClient {
  const doFetch = options.fetch ?? fetch;
  const registry = (options.registryUrl ?? NPM_REGISTRY).replace(/\/+$/, '');
  const downloads = (options.downloadsUrl ?? NPM_DOWNLOADS_API).replace(/\/+$/, '');
  const retries = options.retries ?? 3;
  const retryDelayMs = options.retryDelayMs ?? 1000;
  const limit = limiter(options.concurrency ?? 6);
  const downloadsLimit = limiter(1);
  const downloadsIntervalMs = options.downloadsIntervalMs ?? 500;
  const cache = new Map<string, Promise<unknown>>();

  /** The JSON body, or `undefined` on 404. Retries network errors, 5xx and 429 (rate limit) with backoff. */
  async function get(url: string, accept?: string, run = limit): Promise<Record<string, unknown> | undefined> {
    const headers: Record<string, string> = { 'user-agent': 'aqa-framework-builder-freshness', ...(accept ? { accept } : {}) };
    for (let attempt = 0; ; attempt++) {
      let response: Response | undefined;
      let failure: unknown;
      try {
        response = await run(() => doFetch(url, { headers }));
      } catch (error) {
        failure = error;
      }
      const retryable = response === undefined || response.status >= 500 || response.status === 429;
      if (!retryable || attempt >= retries) {
        if (response === undefined) throw new Error(`GET ${url}: ${String(failure)}`);
        if (response.status === 404) return undefined;
        if (!response.ok) throw new Error(`GET ${url}: HTTP ${response.status}`);
        return (await response.json()) as Record<string, unknown>;
      }
      const wait = response === undefined ? undefined : retryAfterMs(response.headers.get('retry-after'));
      const delay = retryDelayMs === 0 ? 0 : Math.max(wait ?? 0, retryDelayMs * 2 ** attempt);
      if (delay > 0) await new Promise((resolve) => setTimeout(resolve, Math.min(delay, 60_000)));
    }
  }

  function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    let entry = cache.get(key) as Promise<T> | undefined;
    if (entry === undefined) {
      entry = load();
      cache.set(key, entry);
    }
    return entry;
  }

  const packageUrl = (name: string): string => `${registry}/${encodePackageName(name)}`;

  return {
    packument(name) {
      return cached(`abbreviated ${name}`, async () => {
        const body = await get(packageUrl(name), ABBREVIATED_METADATA);
        if (body === undefined) throw new NpmNotFoundError(name);
        const versions = Object.values((body['versions'] ?? {}) as Record<string, Record<string, unknown>>).map((v): NpmVersionInfo => {
          const engines = v['engines'];
          const node = typeof engines === 'object' && engines !== null ? (engines as Record<string, unknown>)['node'] : undefined;
          return {
            version: String(v['version']),
            ...(typeof v['deprecated'] === 'string' && v['deprecated'] !== '' ? { deprecated: v['deprecated'] } : {}),
            ...(typeof node === 'string' ? { node } : {}),
          };
        });
        return { name, distTags: (body['dist-tags'] ?? {}) as Record<string, string>, versions };
      });
    },
    releasedAt(name, version) {
      // The full metadata is the only document with `time`; it can be large (tens of MB), so it is read once per name.
      const time = cached(`full ${name}`, async () => {
        const body = await get(packageUrl(name));
        if (body === undefined) throw new NpmNotFoundError(name);
        return (body['time'] ?? {}) as Record<string, unknown>;
      });
      return time.then((t) => day(t[version]));
    },
    manifest(name, version) {
      return cached(`manifest ${name}@${version}`, async () => {
        const body = await get(`${packageUrl(name)}/${encodeURIComponent(version)}`);
        if (body === undefined) return undefined;
        const githubRepo = githubRepoOf(body['repository']);
        const deprecated = body['deprecated'];
        return {
          version: String(body['version']),
          ...(typeof deprecated === 'string' && deprecated !== '' ? { deprecated } : {}),
          ...(githubRepo === undefined ? {} : { githubRepo }),
        };
      });
    },
    async weeklyDownloads(names) {
      const counts = new Map<string, number>();
      const paced = async <T>(task: () => Promise<T>): Promise<T> =>
        downloadsLimit(async () => {
          try {
            return await task();
          } finally {
            if (downloadsIntervalMs > 0) await new Promise((resolve) => setTimeout(resolve, downloadsIntervalMs));
          }
        });
      const read = (url: string, body: Record<string, unknown> | null | undefined, name: string): void => {
        const count = body?.['downloads'];
        if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) throw new Error(`GET ${url}: no download count for ${name}`);
        counts.set(name, count);
      };
      const unique = [...new Set(names)];
      const unscoped = unique.filter((n) => !n.startsWith('@'));
      for (let i = 0; i < unscoped.length; i += DOWNLOADS_BULK_MAX) {
        const chunk = unscoped.slice(i, i + DOWNLOADS_BULK_MAX);
        const url = `${downloads}/downloads/point/last-week/${chunk.join(',')}`;
        const body = await get(url, undefined, paced);
        if (body === undefined) throw new Error(`GET ${url}: HTTP 404`);
        // One name answers with its own object; several answer with an object per name (null for an unknown one).
        for (const name of chunk) read(url, chunk.length === 1 ? body : (body[name] as Record<string, unknown> | null | undefined), name);
      }
      for (const name of unique.filter((n) => n.startsWith('@'))) {
        const url = `${downloads}/downloads/point/last-week/${name}`;
        const body = await get(url, undefined, paced);
        if (body === undefined) throw new Error(`GET ${url}: HTTP 404`);
        read(url, body, name);
      }
      return counts;
    },
  };
}
