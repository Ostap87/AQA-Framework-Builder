import { describe, expect, it } from 'vitest';
import { httpDateToDay, httpMavenClient, parseMetadataVersions, parseRelocation, relocationTarget } from '../src/freshness/maven.ts';

const METADATA = `<?xml version="1.0" encoding="UTF-8"?>
<metadata>
  <groupId>io.rest-assured</groupId>
  <artifactId>rest-assured</artifactId>
  <versioning>
    <latest>7.0.0-RC1</latest>
    <release>7.0.0-RC1</release>
    <versions>
      <version>6.2.0</version>
      <version>6.3.0</version>
      <version>7.0.0-RC1</version>
    </versions>
  </versioning>
</metadata>`;

interface Call {
  url: string;
  method: string;
}

function fakeFetch(responses: ((call: Call) => Response | Error)[]): { fetch: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  const fn = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const call = { url: String(input), method: init?.method ?? 'GET' };
    calls.push(call);
    const next = responses.shift();
    if (next === undefined) throw new Error('unexpected request');
    const result = next(call);
    if (result instanceof Error) throw result;
    return result;
  };
  return { fetch: fn as typeof fetch, calls };
}

describe('maven helpers', () => {
  it('parses metadata versions in order', () => {
    expect(parseMetadataVersions(METADATA)).toEqual(['6.2.0', '6.3.0', '7.0.0-RC1']);
    expect(parseMetadataVersions('<metadata/>')).toEqual([]);
  });

  it('turns Last-Modified into a UTC day', () => {
    expect(httpDateToDay('Fri, 23 Oct 2026 23:30:00 GMT')).toBe('2026-10-23');
    expect(httpDateToDay(null)).toBeUndefined();
    expect(httpDateToDay('not a date')).toBeUndefined();
  });
});

describe('httpMavenClient', () => {
  it('reads metadata from the group path and caches it', async () => {
    const { fetch, calls } = fakeFetch([() => new Response(METADATA)]);
    const client = httpMavenClient({ fetch, baseUrl: 'https://repo.test/m2/', retryDelayMs: 0 });
    expect(await client.versions('io.rest-assured', 'rest-assured')).toEqual(['6.2.0', '6.3.0', '7.0.0-RC1']);
    expect(await client.versions('io.rest-assured', 'rest-assured')).toHaveLength(3);
    expect(calls).toEqual([{ url: 'https://repo.test/m2/io/rest-assured/rest-assured/maven-metadata.xml', method: 'GET' }]);
  });

  it('reads a Gradle plugin marker from the Gradle Plugin Portal', async () => {
    const { fetch, calls } = fakeFetch([() => new Response(METADATA), () => new Response(null, { headers: { 'last-modified': 'Mon, 7 Sep 2026 05:23:22 GMT' } })]);
    const client = httpMavenClient({ fetch, baseUrl: 'https://repo.test/m2/', retryDelayMs: 0 });
    await client.versions('org.gradle.test-retry', 'org.gradle.test-retry.gradle.plugin');
    expect(await client.releasedAt('org.gradle.test-retry', 'org.gradle.test-retry.gradle.plugin', '1.6.6')).toBe('2026-09-07');
    expect(calls.map((c) => c.url)).toEqual([
      'https://plugins.gradle.org/m2/org/gradle/test-retry/org.gradle.test-retry.gradle.plugin/maven-metadata.xml',
      'https://plugins.gradle.org/m2/org/gradle/test-retry/org.gradle.test-retry.gradle.plugin/1.6.6/org.gradle.test-retry.gradle.plugin-1.6.6.pom',
    ]);
  });

  it('reads the release date with HEAD on the POM', async () => {
    const { fetch, calls } = fakeFetch([
      () => new Response(null, { headers: { 'last-modified': 'Fri, 23 Oct 2026 10:00:00 GMT' } }),
    ]);
    const client = httpMavenClient({ fetch, retryDelayMs: 0 });
    expect(await client.releasedAt('org.example', 'lib', '1.2.3')).toBe('2026-10-23');
    expect(calls).toEqual([{ url: 'https://repo1.maven.org/maven2/org/example/lib/1.2.3/lib-1.2.3.pom', method: 'HEAD' }]);
  });

  it('retries 5xx and network errors, then succeeds', async () => {
    const { fetch, calls } = fakeFetch([
      () => new Response('busy', { status: 503 }),
      () => new Error('socket hang up'),
      () => new Response(METADATA),
    ]);
    const client = httpMavenClient({ fetch, retryDelayMs: 0 });
    expect(await client.versions('io.rest-assured', 'rest-assured')).toHaveLength(3);
    expect(calls).toHaveLength(3);
  });

  it('fails on 404 without retrying and after the last retry', async () => {
    const notFound = fakeFetch([() => new Response('', { status: 404 })]);
    await expect(httpMavenClient({ fetch: notFound.fetch, retryDelayMs: 0 }).versions('a.b', 'c')).rejects.toThrow(/HTTP 404/);
    expect(notFound.calls).toHaveLength(1);

    const down = fakeFetch([() => new Error('down'), () => new Error('down'), () => new Error('down')]);
    await expect(httpMavenClient({ fetch: down.fetch, retryDelayMs: 0 }).versions('a.b', 'c')).rejects.toThrow(/down/);
    expect(down.calls).toHaveLength(3);
  });

  it('keeps at most `concurrency` requests in flight', async () => {
    let active = 0;
    let peak = 0;
    const fetchFn = (async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
      return new Response(METADATA);
    }) as typeof fetch;
    const client = httpMavenClient({ fetch: fetchFn, concurrency: 2, retryDelayMs: 0 });
    await Promise.all(['a', 'b', 'c', 'd', 'e'].map((id) => client.versions('g', id)));
    expect(peak).toBe(2);
  });
});

describe('POM relocation (plan 4b)', () => {
  const pom = (inner: string): string =>
    `<?xml version="1.0"?>\n<project><groupId>g</groupId><artifactId>a</artifactId><version>1</version>${inner}</project>`;

  it('finds no relocation without one, even in a comment', () => {
    expect(parseRelocation(pom(''))).toBeUndefined();
    expect(parseRelocation(pom('<!-- <distributionManagement><relocation><groupId>x</groupId></relocation></distributionManagement> -->'))).toBeUndefined();
    expect(parseRelocation(pom('<distributionManagement><site><id>s</id></site></distributionManagement>'))).toBeUndefined();
  });

  it('reads the given parts of a relocation and fills the target from the original', () => {
    const relocation = parseRelocation(
      pom(`<distributionManagement>
    <relocation>
      <groupId>io.qameta.allure</groupId>
      <artifactId> allure-jupiter </artifactId>
      <message>allure-junit5 has been renamed to allure-jupiter.</message>
    </relocation>
  </distributionManagement>`),
    );
    expect(relocation).toEqual({ groupId: 'io.qameta.allure', artifactId: 'allure-jupiter', message: 'allure-junit5 has been renamed to allure-jupiter.' });
    expect(relocationTarget('io.qameta.allure', 'allure-junit5', '2.35.6', relocation!)).toBe('io.qameta.allure:allure-jupiter:2.35.6');
    expect(parseRelocation(pom('<distributionManagement><relocation/></distributionManagement>'))).toEqual({});
  });

  it('GETs the POM, returns undefined on 404 and fails on other errors', async () => {
    const { fetch, calls } = fakeFetch([
      () => new Response('<project/>', { status: 200 }),
      () => new Response(null, { status: 404 }),
      () => new Response(null, { status: 403 }),
    ]);
    const client = httpMavenClient({ fetch, baseUrl: 'https://m.example/maven2', retryDelayMs: 0 });
    expect(await client.pom('io.rest-assured', 'rest-assured', '6.3.0')).toBe('<project/>');
    expect(calls[0]).toEqual({ url: 'https://m.example/maven2/io/rest-assured/rest-assured/6.3.0/rest-assured-6.3.0.pom', method: 'GET' });
    expect(await client.pom('g', 'missing', '1')).toBeUndefined();
    await expect(client.pom('g', 'forbidden', '1')).rejects.toThrow('HTTP 403');
  });
});
