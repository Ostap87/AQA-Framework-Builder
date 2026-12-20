/**
 * Read-only access to PyPI and pypistats.org (plan 9i, N3), the PyPI counterpart of `npm.ts`; tests inject a fake (no
 * network in unit tests). https://docs.pypi.org/api/json/, https://docs.pypi.org/api/index-api/ (PEP 691, PEP 792
 * project status), https://pypistats.org/api/
 */
import { day, githubRepoOf, limiter, retryAfterMs } from './npm.ts';

/** One release of a project, from the `releases` of the JSON API. */
export interface PypiRelease {
  version: string;
  /** Every file of the release is yanked (PEP 592); a release without files is not yanked. */
  yanked: boolean;
  yankedReason?: string;
  /** Whether the release has files at all: a release without files cannot be installed. */
  hasFiles: boolean;
  /** `Requires-Python` of the release's files (the first one that declares it). */
  requiresPython?: string;
  /** The first upload of the release (`YYYY-MM-DD`, UTC). */
  uploadedAt?: string;
}

/** The parts of a project (`GET /pypi/<name>/json`) that `fb freshness`, `fb status` and `fb metrics` read. */
export interface PypiProject {
  name: string;
  releases: PypiRelease[];
  /** `owner/name` of the GitHub repository among the project URLs of the newest release; absent when none. */
  githubRepo?: string;
}

/** The PEP 792 status of a project (`active`, `archived`, `quarantined`, `deprecated`), from the Index API. */
export interface PypiProjectStatus {
  status: string;
  reason?: string;
}

export interface PypiClient {
  /** The project with every release; throws `PypiNotFoundError` when PyPI does not know it. */
  project(name: string): Promise<PypiProject>;
}

export interface PypiStatusClient {
  /** The PEP 792 status of the project; `undefined` when PyPI answers 404. Without the field the project is active. */
  projectStatus(name: string): Promise<PypiProjectStatus | undefined>;
}

export interface PypiDownloadsClient {
  /**
   * Downloads of the last week (pypistats.org `recent?period=week`) of every name, keyed by the name as given. A name
   * pypistats.org has no count for (404, no `last_week`) is left out of the map: `fb metrics` then falls back for that
   * project only. Throws when the service is unavailable (rate limit or 5xx after the retries, network error, a body
   * that is no JSON): `fb metrics` then falls back for every project.
   */
  weeklyDownloads(names: string[]): Promise<Map<string, number>>;
}

/** `project()` of a name PyPI does not know (404). */
export class PypiNotFoundError extends Error {
  constructor(name: string) {
    super(`PyPI project ${name} was not found`);
    this.name = 'PypiNotFoundError';
  }
}

export const PYPI_URL = 'https://pypi.org';
export const PYPISTATS_API = 'https://pypistats.org/api';
export const SIMPLE_JSON = 'application/vnd.pypi.simple.v1+json';

/**
 * The PyPI project a `packageManager` value (`uv@0.13.15`, `poetry@2.5.3`, `pip@26.3.1`) is published as (plan 9i,
 * N3): each under its own name.
 */
export const PYPI_PACKAGE_MANAGER_PACKAGES: Record<string, string> = { uv: 'uv', poetry: 'poetry', pip: 'pip' };

/** The PEP 503 normalised name (`Typing_Extensions` → `typing-extensions`), the key of every PyPI URL. */
export function normalizePypiName(name: string): string {
  return name.toLowerCase().replace(/[-_.]+/g, '-');
}

/** The project URL labels that name the source repository, most specific first. */
const SOURCE_LABELS = ['source', 'source code', 'repository', 'code', 'github', 'homepage', 'home'];

/** `owner/name` of the GitHub repository among `project_urls` and `home_page`; undefined when none is on GitHub. */
export function pypiGithubRepo(info: Record<string, unknown>): string | undefined {
  const urls = Object.entries((info['project_urls'] ?? {}) as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === 'string');
  if (typeof info['home_page'] === 'string') urls.push(['home', info['home_page']]);
  const rank = (label: string): number => {
    const i = SOURCE_LABELS.indexOf(label.toLowerCase().replace(/[-_.]+/g, ' ').trim());
    return i === -1 ? SOURCE_LABELS.length : i;
  };
  for (const [, url] of urls.sort((a, b) => rank(a[0]) - rank(b[0]))) {
    if (!/^https?:\/\/(www\.)?github\.com\//i.test(url)) continue;
    const repo = githubRepoOf(url);
    if (repo !== undefined && !/^(sponsors|orgs|apps|marketplace)\//i.test(repo)) return repo;
  }
  return undefined;
}

/** The releases of a JSON API body (`releases`: version → files). */
export function pypiReleases(body: Record<string, unknown>): PypiRelease[] {
  const releases = (body['releases'] ?? {}) as Record<string, Record<string, unknown>[]>;
  return Object.entries(releases).map(([version, files]): PypiRelease => {
    const list = Array.isArray(files) ? files : [];
    const uploads = list.map((f) => day(f['upload_time_iso_8601'] ?? f['upload_time'])).filter((d): d is string => d !== undefined).sort();
    const requires = list.map((f) => f['requires_python']).find((r): r is string => typeof r === 'string' && r.trim() !== '');
    const yanked = list.length > 0 && list.every((f) => f['yanked'] === true);
    const reason = list.map((f) => f['yanked_reason']).find((r): r is string => typeof r === 'string' && r !== '');
    return {
      version,
      yanked,
      ...(yanked && reason !== undefined ? { yankedReason: reason } : {}),
      hasFiles: list.length > 0,
      ...(requires === undefined ? {} : { requiresPython: requires.trim() }),
      ...(uploads[0] === undefined ? {} : { uploadedAt: uploads[0] }),
    };
  });
}

export interface HttpPypiClientOptions {
  fetch?: typeof fetch;
  pypiUrl?: string;
  statsUrl?: string;
  concurrency?: number;
  retries?: number;
  /** Base of the exponential wait before a retry (never shorter than `Retry-After`); tests pass 0. */
  retryDelayMs?: number;
  /** Pause between two pypistats.org requests, which rate-limits hard (default 1 s); tests pass 0. */
  statsIntervalMs?: number;
}

export function httpPypiClient(options: HttpPypiClientOptions = {}): PypiClient & PypiStatusClient & PypiDownloadsClient {
  const doFetch = options.fetch ?? fetch;
  const pypi = (options.pypiUrl ?? PYPI_URL).replace(/\/+$/, '');
  const stats = (options.statsUrl ?? PYPISTATS_API).replace(/\/+$/, '');
  const retries = options.retries ?? 3;
  const retryDelayMs = options.retryDelayMs ?? 1000;
  const limit = limiter(options.concurrency ?? 6);
  const statsLimit = limiter(1);
  const statsIntervalMs = options.statsIntervalMs ?? 1000;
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

  const paced = async <T>(task: () => Promise<T>): Promise<T> =>
    statsLimit(async () => {
      try {
        return await task();
      } finally {
        if (statsIntervalMs > 0) await new Promise((resolve) => setTimeout(resolve, statsIntervalMs));
      }
    });

  return {
    project(name) {
      return cached(`project ${normalizePypiName(name)}`, async () => {
        const body = await get(`${pypi}/pypi/${normalizePypiName(name)}/json`);
        if (body === undefined) throw new PypiNotFoundError(name);
        const info = (body['info'] ?? {}) as Record<string, unknown>;
        const githubRepo = pypiGithubRepo(info);
        return { name, releases: pypiReleases(body), ...(githubRepo === undefined ? {} : { githubRepo }) };
      });
    },
    projectStatus(name) {
      return cached(`status ${normalizePypiName(name)}`, async () => {
        const body = await get(`${pypi}/simple/${normalizePypiName(name)}/`, SIMPLE_JSON);
        if (body === undefined) return undefined;
        const status = body['project-status'] as Record<string, unknown> | undefined;
        if (typeof status !== 'object' || status === null || typeof status['status'] !== 'string') return { status: 'active' };
        const reason = status['reason'];
        return { status: status['status'], ...(typeof reason === 'string' && reason !== '' ? { reason } : {}) };
      });
    },
    async weeklyDownloads(names) {
      const counts = new Map<string, number>();
      for (const name of [...new Set(names)]) {
        const count = await cached(`downloads ${normalizePypiName(name)}`, async () => {
          const url = `${stats}/packages/${normalizePypiName(name)}/recent?period=week`;
          const body = await get(url, 'application/json', paced);
          if (body === undefined) return undefined;
          const value = ((body['data'] ?? {}) as Record<string, unknown>)['last_week'];
          return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined;
        });
        if (count !== undefined) counts.set(name, count);
      }
      return counts;
    },
  };
}
