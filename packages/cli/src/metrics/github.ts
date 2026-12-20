import { fetchWithTimeout, REQUEST_TIMEOUT_MS } from '../http-timeout.ts';

/** Read-only access to the GitHub REST API (plan 3f2); tests inject a fake (no network in unit tests). */
export interface GithubClient {
  /** `GET /repos/{owner}/{repo}`; GitHub follows renames, so `fullName` may differ from the requested name. */
  repository(fullName: string): Promise<GithubRepository>;
  /** `GET /repos/{owner}/{repo}/releases/latest` (no pre-releases or drafts); `null` on 404 (no release). */
  latestRelease(fullName: string): Promise<{ tag: string; publishedAt: string } | null>;
  /**
   * The commit SHA of a tag: `GET /repos/{owner}/{repo}/git/ref/tags/{tag}` (an exact match), following an annotated tag
   * (`GET /repos/{owner}/{repo}/git/tags/{sha}`) to its commit; `null` when the tag does not exist (plan 9i, N3: the
   * setup-uv pin of the Python generator, security review RN3-3). Optional: without it a commit pin is not checked.
   */
  tagCommit?(fullName: string, tag: string): Promise<string | null>;
}

export interface GithubRepository {
  fullName: string;
  url: string;
  stars: number;
  archived: boolean;
  /** GitHub disabled the repository (plan 4b); missing in fakes means `false`. */
  disabled?: boolean;
  /** `YYYY-MM-DD` (UTC). */
  pushedAt: string;
}

/** `repository()` of a name GitHub does not know (404): a status finding in `fb status`, a failure in `fb metrics` (for a
 * repository only a package manifest names, plan 7i2: left out, the package gets `repository: null`). */
export class GithubNotFoundError extends Error {
  constructor(fullName: string) {
    super(`GitHub repository ${fullName} was not found`);
    this.name = 'GithubNotFoundError';
  }
}

export interface HttpGithubClientOptions {
  fetch?: typeof fetch;
  baseUrl?: string;
  /** A token raises the rate limit from 60 to 5,000 requests per hour; no scopes are needed for public repositories. */
  token?: string;
  concurrency?: number;
  retries?: number;
  retryDelayMs?: number;
  /** The timeout of one request (default 30 s); a timeout is retried like a network error. */
  timeoutMs?: number;
}

export const GITHUB_API = 'https://api.github.com';

function limiter(concurrency: number): <T>(task: () => Promise<T>) => Promise<T> {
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

const day = (timestamp: string): string => new Date(Date.parse(timestamp)).toISOString().slice(0, 10);

export function httpGithubClient(options: HttpGithubClientOptions = {}): GithubClient {
  const doFetch = options.fetch ?? fetch;
  const baseUrl = (options.baseUrl ?? GITHUB_API).replace(/\/+$/, '');
  const retries = options.retries ?? 2;
  const retryDelayMs = options.retryDelayMs ?? 1000;
  const limit = limiter(options.concurrency ?? 4);
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const headers: Record<string, string> = {
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
    'user-agent': 'aqa-framework-builder-metrics',
    ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
  };

  /** The JSON body, or `undefined` on 404. */
  async function get(path: string): Promise<Record<string, unknown> | undefined> {
    const url = `${baseUrl}${path}`;
    for (let attempt = 0; ; attempt++) {
      let response: Response | undefined;
      let text: string | undefined;
      let failure: unknown;
      try {
        ({ response, text } = await limit(() => fetchWithTimeout(doFetch, url, headers, timeoutMs)));
      } catch (error) {
        failure = error;
        response = undefined;
      }
      const retryable = response === undefined || response.status >= 500;
      if (!retryable || attempt >= retries) {
        if (response === undefined) throw new Error(`GET ${url}: ${String(failure)}`);
        if (response.status === 404) return undefined;
        if (!response.ok) throw new Error(`GET ${url}: HTTP ${response.status}`);
        return JSON.parse(text ?? '') as Record<string, unknown>;
      }
      if (retryDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, retryDelayMs * (attempt + 1)));
    }
  }

  return {
    async repository(fullName) {
      const body = await get(`/repos/${fullName}`);
      if (body === undefined) throw new GithubNotFoundError(fullName);
      return {
        fullName: String(body['full_name']),
        url: String(body['html_url']),
        stars: Number(body['stargazers_count']),
        archived: body['archived'] === true,
        disabled: body['disabled'] === true,
        pushedAt: day(String(body['pushed_at'])),
      };
    },
    async latestRelease(fullName) {
      const body = await get(`/repos/${fullName}/releases/latest`);
      if (body === undefined) return null;
      return { tag: String(body['tag_name']), publishedAt: day(String(body['published_at'])) };
    },
    async tagCommit(fullName, tag) {
      let body = await get(`/repos/${fullName}/git/ref/tags/${encodeURIComponent(tag)}`);
      for (let depth = 0; body !== undefined; depth++) {
        const object = (body['object'] ?? {}) as { type?: unknown; sha?: unknown };
        if (typeof object.sha !== 'string' || !/^[0-9a-f]{40}$/.test(object.sha)) return null;
        if (object.type === 'commit') return object.sha;
        if (object.type !== 'tag' || depth >= 4) return null;
        body = await get(`/repos/${fullName}/git/tags/${object.sha}`);
      }
      return null;
    },
  };
}
