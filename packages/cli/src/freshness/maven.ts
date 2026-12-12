/** Read-only access to Maven Central; tests inject a fake (no network in unit tests). */
export interface MavenClient {
  /** Every version listed in the artifact's `maven-metadata.xml`, pre-releases included. Throws when unavailable. */
  versions(groupId: string, artifactId: string): Promise<string[]>;
  /** The release date (`YYYY-MM-DD`, UTC) of one version: the `Last-Modified` header of its POM. */
  releasedAt(groupId: string, artifactId: string, version: string): Promise<string | undefined>;
}

/** POM access for the status check (plan 4b); separate from `MavenClient` so the freshness fakes stay small. */
export interface PomClient {
  /** The POM text of one version; `undefined` when Maven Central answers 404. */
  pom(groupId: string, artifactId: string, version: string): Promise<string | undefined>;
}

/** The parts of `<distributionManagement><relocation>` a POM gives (missing parts keep the original value). */
export interface Relocation {
  groupId?: string;
  artifactId?: string;
  version?: string;
  message?: string;
}

export interface HttpMavenClientOptions {
  fetch?: typeof fetch;
  baseUrl?: string;
  /** Repository of the Gradle plugin markers (default: the Gradle Plugin Portal). */
  pluginPortalUrl?: string;
  concurrency?: number;
  retries?: number;
  /** Wait before retry `n` (1-based); tests pass 0. */
  retryDelayMs?: number;
}

export const MAVEN_CENTRAL = 'https://repo1.maven.org/maven2';
/** The Maven repository of the Gradle Plugin Portal, which holds the plugin markers (`<id>:<id>.gradle.plugin`). */
export const GRADLE_PLUGIN_PORTAL = 'https://plugins.gradle.org/m2';

export function artifactUrl(baseUrl: string, groupId: string, artifactId: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/${groupId.split('.').join('/')}/${artifactId}`;
}

/** Whether a coordinate is a Gradle plugin marker, read from the Gradle Plugin Portal instead of Maven Central. */
export function isPluginMarker(artifactId: string): boolean {
  return artifactId.endsWith('.gradle.plugin');
}

/** The versions of `<versioning><versions>` in document order. */
export function parseMetadataVersions(xml: string): string[] {
  const block = /<versions>([\s\S]*?)<\/versions>/.exec(xml);
  if (block === null) return [];
  return [...block[1]!.matchAll(/<version>\s*([^<\s]+)\s*<\/version>/g)].map((m) => m[1]!);
}

/** The relocation of a POM (https://maven.apache.org/guides/mini/guide-relocation.html); undefined when it has none. */
export function parseRelocation(xml: string): Relocation | undefined {
  const text = xml.replace(/<!--[\s\S]*?-->/g, '');
  const management = /<distributionManagement>([\s\S]*?)<\/distributionManagement>/.exec(text);
  if (management === null) return undefined;
  if (/<relocation\s*\/>/.test(management[1]!)) return {};
  const block = /<relocation>([\s\S]*?)<\/relocation>/.exec(management[1]!);
  if (block === null) return undefined;
  const relocation: Relocation = {};
  for (const key of ['groupId', 'artifactId', 'version', 'message'] as const) {
    const value = new RegExp(`<${key}>([\\s\\S]*?)</${key}>`).exec(block[1]!)?.[1]?.trim();
    if (value !== undefined && value !== '') relocation[key] = value;
  }
  return relocation;
}

/** `groupId:artifactId:version` a relocation points to. */
export function relocationTarget(groupId: string, artifactId: string, version: string, relocation: Relocation): string {
  return `${relocation.groupId ?? groupId}:${relocation.artifactId ?? artifactId}:${relocation.version ?? version}`;
}

/** `Last-Modified` (an HTTP date) → `YYYY-MM-DD` in UTC; undefined when missing or unreadable. */
export function httpDateToDay(header: string | null): string | undefined {
  if (header === null) return undefined;
  const time = Date.parse(header);
  return Number.isNaN(time) ? undefined : new Date(time).toISOString().slice(0, 10);
}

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

export function httpMavenClient(options: HttpMavenClientOptions = {}): MavenClient & PomClient {
  const doFetch = options.fetch ?? fetch;
  const baseUrl = options.baseUrl ?? MAVEN_CENTRAL;
  const pluginPortalUrl = options.pluginPortalUrl ?? GRADLE_PLUGIN_PORTAL;
  const urlOf = (groupId: string, artifactId: string): string =>
    artifactUrl(isPluginMarker(artifactId) ? pluginPortalUrl : baseUrl, groupId, artifactId);
  const retries = options.retries ?? 2;
  const retryDelayMs = options.retryDelayMs ?? 1000;
  const limit = limiter(options.concurrency ?? 8);
  const cache = new Map<string, Promise<unknown>>();

  /** The response; with `allowNotFound`, a 404 response is returned instead of thrown. */
  async function request(url: string, method: 'GET' | 'HEAD', allowNotFound = false): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      let response: Response | undefined;
      let failure: unknown;
      try {
        response = await limit(() => doFetch(url, { method, headers: { 'user-agent': 'aqa-framework-builder-freshness' } }));
      } catch (error) {
        failure = error;
      }
      const retryable = response === undefined || response.status >= 500;
      if (!retryable || attempt >= retries) {
        if (response === undefined) throw new Error(`${method} ${url}: ${String(failure)}`);
        if (!response.ok && !(allowNotFound && response.status === 404)) throw new Error(`${method} ${url}: HTTP ${response.status}`);
        return response;
      }
      if (retryDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, retryDelayMs * (attempt + 1)));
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

  return {
    versions(groupId, artifactId) {
      const url = `${urlOf(groupId, artifactId)}/maven-metadata.xml`;
      return cached(url, async () => parseMetadataVersions(await (await request(url, 'GET')).text()));
    },
    releasedAt(groupId, artifactId, version) {
      const url = `${urlOf(groupId, artifactId)}/${version}/${artifactId}-${version}.pom`;
      return cached(url, async () => httpDateToDay((await request(url, 'HEAD')).headers.get('last-modified')));
    },
    pom(groupId, artifactId, version) {
      const url = `${urlOf(groupId, artifactId)}/${version}/${artifactId}-${version}.pom`;
      return cached(`GET ${url}`, async () => {
        const response = await request(url, 'GET', true);
        return response.status === 404 ? undefined : await response.text();
      });
    },
  };
}
