import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyRequiredDefaults, resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { readCombo } from '../../../harness/combo.mjs';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import { mergeLines } from '../src/upgrade/diff3.ts';

// Plan w3: timeouts of the Java API clients, the rules of AuthClient and the credential mask of Karate. The behaviour is
// checked on generated projects (AuthClientSmokeTest, harness/probes); these tests pin the wiring.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'java'));

let catalog: Catalog;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'java'));
});
const tree = (combo: string, choices: Record<string, string[]> = {}): FileTree => {
  const base = readCombo(join(ROOT, 'harness', 'combos', `${combo}.json`)).selection as Selection;
  const selection = applyRequiredDefaults(catalog, { ...base, choices: { ...base.choices, ...choices } });
  return generate(resolve(catalog, selection), TEMPLATES, { generatorVersion: '0.1.0' });
};
/** The text of the only file whose path ends with `name`. */
const text = (files: FileTree, name: string): string => {
  const paths = [...files.keys()].filter((path) => path.endsWith(`/${name}`) || path === name);
  expect(paths, name).toHaveLength(1);
  const content = files.get(paths[0]!)!.content;
  if (typeof content !== 'string') throw new Error(`${name} is binary`);
  return content;
};
/** The quoted strings between `start` and `end`. */
const quoted = (source: string, start: string, end: string): string[] => {
  const from = source.indexOf(start);
  expect(from, start).toBeGreaterThanOrEqual(0);
  return [...source.slice(from, source.indexOf(end, from)).matchAll(/["']([A-Za-z-]+)["']/g)].map((match) => match[1]!);
};

describe('Java API clients: timeouts (plan w3)', () => {
  it('every client takes both timeouts from ApiTarget', () => {
    const files = tree('api-clients-junit6-multi');
    for (const client of ['ApiClient', 'RetrofitUserService', 'OkHttpUserService', 'HttpClientUserService']) {
      const source = text(files, `${client}.java`);
      expect(source, client).toContain('ApiTarget.connectTimeout()');
      expect(source, client).toContain('ApiTarget.readTimeout()');
    }
    expect(text(files, 'RetrofitUserService.java')).toContain('.client(client)');
    // A request with a config of its own keeps the timeouts, and every text points to that method.
    expect(text(files, 'ApiClient.java')).toContain('public static RestAssuredConfig config()');
    expect(text(files, 'HttpRedaction.java')).toContain('{@link ApiClient#config()}, which has the timeouts too');
    expect(files.get('README.md')!.content).toContain('must start it from `ApiClient.config()`');
    // HttpRequest.timeout ends with the response headers: the whole call needs its own limit.
    expect(text(files, 'HttpClientUserService.java')).toContain('call.get(ApiTarget.readTimeout().toMillis(), TimeUnit.MILLISECONDS)');
    expect(text(tree('playwright-api-junit6-multi'), 'PlaywrightUserService.java')).toContain(
      '.setTimeout(ApiTarget.readTimeout().toMillis())',
    );
  });

  it('the defaults are 10 and 30 seconds in the code and in every kind of configuration file, and documented', () => {
    for (const [config, file, equals] of [
      [[], 'dev.properties', '='],
      [['typesafe-config'], 'dev.conf', ' = '],
    ] as const) {
      const files = tree('api-clients-junit6-multi', { config: [...config] });
      expect(text(files, file)).toContain(`api.connect.timeout.seconds${equals}10\napi.read.timeout.seconds${equals}30\n`);
      const source = text(files, 'Config.java');
      expect(source).toContain('positiveSeconds("api.connect.timeout.seconds", 10)');
      expect(source).toContain('positiveSeconds("api.read.timeout.seconds", 30)');
      expect(files.get('README.md')!.content).toContain('`API_READ_TIMEOUT_SECONDS`');
    }
  });

  it('fb upgrade adds the timeouts next to any changed value without a conflict', () => {
    // diff3 reports a conflict when an added block touches a line the user changed, so the block must stand apart from
    // every value that users edit. Only env.name names the file itself.
    for (const [config, file] of [
      [[], 'dev.properties'],
      [['typesafe-config'], 'dev.conf'],
    ] as const) {
      for (const combo of ['api-only-multi', 'playwright-api-junit6-multi']) {
        const theirs = text(tree(combo, { config: [...config] }), file).split('\n');
        const comment = theirs.findIndex((line) => line.startsWith('# API clients: seconds'));
        const read = theirs.findIndex((line) => line.startsWith('api.read.timeout.seconds'));
        expect(comment, file).toBeGreaterThan(0);
        // An empty line around the block belongs to it.
        const start = theirs[comment - 1] === '' ? comment - 1 : comment;
        const base = theirs.filter((_, i) => i < start || i > read + (theirs[read + 1] === '' && start < comment ? 1 : 0));
        const values = base.flatMap((line, i) => (/^[a-z][\w.]* ?=/.test(line) && !line.startsWith('env.name') ? [i] : []));
        expect(values.length, file).toBeGreaterThan(3);
        for (const changed of values) {
          const ours = base.map((line, i) => (i === changed ? `${line.split('=')[0]}= changed` : line));
          const merged = mergeLines(base, ours, theirs);
          expect(merged.conflicts, `${combo} ${file}: ${base[changed]}`).toBe(0);
        }
      }
    }
  });

  it('fb upgrade adds the timeouts and the Karate logger next to a changed line without a conflict', () => {
    // Below baseUrl() the diff would join the new methods to its `return` line, which users change.
    const target = text(tree('api-only-multi'), 'ApiTarget.java');
    expect(target.indexOf('Duration readTimeout()')).toBeLessThan(target.indexOf('String baseUrl()'));
    const karate = (logging: string) => tree('karate-junit6-single', { logging: [logging], api: ['rest-assured', 'karate'] });
    const cases: [FileTree, string, RegExp, RegExp][] = [
      [karate('slf4j-logback'), 'logback-test.xml', / *<!-- At TRACE[^\n]*\n[^\n]*karatelabs[^\n]*\n\n?/, /<logger name="com\./],
      [karate('log4j2'), 'log4j2-test.xml', /\n? *<!-- At TRACE[^\n]*\n[^\n]*karatelabs[^\n]*\n/, /<Logger name="com\.|<Root level/],
    ];
    for (const [files, file, block, edited] of cases) {
      const now = text(files, file);
      expect(now, file).toMatch(block);
      const base = now.replace(block, '').split('\n');
      const changed = base.flatMap((line, i) => (edited.test(line) ? [i] : []));
      expect(changed.length, file).toBeGreaterThan(0);
      for (const at of changed) {
        // The line changed, and a line of the user's own below it.
        const ours = base.flatMap((line, i) => (i === at ? [`${line} `, '    own'] : [line]));
        expect(mergeLines(base, ours, now.split('\n')).conflicts, `${file}: ${base[at]}`).toBe(0);
      }
    }
  });

  it('a project without an API client has no API timeouts', () => {
    const files = tree('api-clients-junit6-multi', { api: [], web: ['playwright'] });
    expect(text(files, 'Config.java')).not.toContain('apiReadTimeoutSeconds');
    expect(text(files, 'dev.properties')).not.toContain('api.read.timeout.seconds');
  });
});

describe('Java AuthClient (plan w3)', () => {
  it('checks the placeholders and the token type, and limits the whole call', () => {
    const files = tree('infra-playwright-server-auth0-junit5-java25-multi');
    const client = text(files, 'AuthClient.java');
    expect(client).toContain('settings.checkPlaceholders();');
    expect(client).toContain('"bearer".equalsIgnoreCase(type)');
    expect(client).toContain('call.get(TIMEOUT.toMillis(), TimeUnit.MILLISECONDS)');
    expect(client).not.toContain('http.send(');
    // SpotBugs refuses an increment of a volatile field (VO_VOLATILE_INCREMENT).
    expect(client).not.toMatch(/volatile (int|long)/);
    const smoke = text(files, 'AuthClientSmokeTest.java');
    for (const name of ['shortLivedTokenIsCached', 'parallelTestsShareOneToken', 'placeholdersAreRefused', 'tokenTypeMustBeBearer']) {
      expect(smoke, name).toContain(`void ${name}()`);
    }
  });
});

describe('Karate: credentials stay out of the log and the reports (plan w3)', () => {
  it('karate-config.js masks the headers of HttpRedaction and the token fields, and takes the timeouts of the runner', () => {
    const files = tree('karate-junit6-single');
    const config = text(files, 'karate-config.js');
    const masked = quoted(config, 'headers: [', ']');
    const headers = quoted(text(files, 'HttpRedaction.java'), 'HEADERS = Set.of(', ');');
    expect(headers.length).toBeGreaterThan(10);
    expect(masked).toEqual(headers);
    for (const field of ['access_token', 'refresh_token', 'id_token', 'client_secret', 'client_assertion', 'password']) {
      expect(config, field).toContain(`'$..${field}'`);
    }
    const runner = text(files, 'UsersKarateTest.java');
    for (const [property, method] of [['connectTimeout', 'connectTimeout'], ['readTimeout', 'readTimeout']]) {
      expect(config).toContain(`karate.properties['${property}']`);
      expect(runner).toContain(`.systemProperty("${property}", String.valueOf(ApiTarget.${method}().toMillis()))`);
    }
  });

  it.each([
    ['slf4j-logback', 'logback-test.xml', '<logger name="io.karatelabs.js" level="INFO"/>'],
    ['log4j2', 'log4j2-test.xml', '<Logger name="io.karatelabs.js" level="INFO"/>'],
  ])('%s keeps the expression trace of Karate off', (logging, file, line) => {
    expect(text(tree('karate-junit6-single', { logging: [logging] }), file)).toContain(line);
    expect(text(tree('karate-junit6-single', { logging: [logging], api: ['rest-assured'] }), file)).not.toContain('karatelabs');
  });
});
