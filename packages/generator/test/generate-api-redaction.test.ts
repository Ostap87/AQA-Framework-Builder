import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyRequiredDefaults, resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { readCombo } from '../../../harness/combo.mjs';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';

// Plan z1, finding 2: the REST Assured client of a Java project keeps credentials out of the Allure report and the
// REST Assured log. The behaviour itself is checked on generated projects (QA probe, see docs/decisions.md); these
// tests pin the wiring.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'java'));
const MAIN = 'src/main/java/com/example/allure3/api';

let catalog: Catalog;
let base: Selection;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'java'));
  base = readCombo(join(ROOT, 'harness', 'combos', 'allure3-junit6-single.json')).selection as Selection;
});
const tree = (choices: Record<string, string[]>): FileTree =>
  generate(
    resolve(catalog, applyRequiredDefaults(catalog, { ...base, choices: { ...base.choices, ...choices } })),
    TEMPLATES,
    { generatorVersion: '0.1.0' },
  );
const text = (files: FileTree, path: string): string => {
  const file = files.get(path);
  if (file === undefined || typeof file.content !== 'string') throw new Error(`missing ${path}`);
  return file.content;
};

describe('Java REST Assured client: credentials stay out of the log and the Allure report (plan z1, finding 2)', () => {
  it('with Allure: ApiClient uses the masking filter and the log configuration, never AllureRestAssured itself', () => {
    const files = tree({});
    const client = text(files, `${MAIN}/ApiClient.java`);
    expect(client).not.toContain('AllureRestAssured');
    expect(client).toContain('spec.addFilter(HttpRedaction.allureFilter());');
    expect(client).toContain('return HttpRedaction.config().httpClient(httpClientConfig()).objectMapperConfig(');
    const redaction = text(files, `${MAIN}/HttpRedaction.java`);
    for (const header of ['Authorization', 'Proxy-Authorization', 'Cookie', 'Set-Cookie', 'X-API-Key', 'Api-Key']) {
      expect(redaction, header).toContain(`"${header}"`);
    }
    // The log configuration of the user (RestAssured.config) is kept; the header list is added to it.
    expect(redaction).toContain('LogConfig log = global == null ? LogConfig.logConfig() : global.getLogConfig();');
    expect(redaction).toContain('return log.blacklistHeaders(hidden);');
    // AllureRestAssured reads a masked request and a masked copy of the response; the request is sent with its real
    // headers and cookies, and the test gets the real response. No dynamic proxy: REST Assured 5 calls methods of
    // its own classes on the request, which a proxy of the interface does not have.
    expect(redaction).toContain('private final AllureRestAssured allure = new AllureRestAssured();');
    expect(redaction).toMatch(/sending\.mask\(\);\n\s+Response attached = allure\.filter\(request, response, sending\);/);
    expect(redaction).toContain('copy.setHeaders(masked(real.getHeaders())).setCookies(masked(real.getDetailedCookies())).build()');
    expect(redaction).toMatch(/restore\(\);\n\s+Response real;\n\s+try \{\n\s+real = context\.next\(request, response\);\n\s+\} finally \{\n\s+mask\(\);/);
    expect(redaction).toMatch(/\} finally \{\n\s+sending\.restore\(\);/);
    expect(redaction).toContain('new ResponseBuilder().clone(real)');
    expect(redaction).not.toMatch(/java\.lang\.reflect/);
    expect(redaction).toContain('return sending.received == null ? attached : sending.received;');
    expect(redaction.split('\n').filter((line) => line.length > 120)).toEqual([]);
    expect(text(files, 'README.md')).toContain('Credentials stay out of the REST Assured log and the Allure report');
  });

  it('every JSON library keeps the log configuration next to its object mapper', () => {
    for (const json of ['jackson2', 'jackson3', 'gson']) {
      const client = text(tree({ api: ['rest-assured', json] }), `${MAIN}/ApiClient.java`);
      expect(client, json).toContain('return HttpRedaction.config().httpClient(httpClientConfig()).objectMapperConfig(');
      expect(client.match(/spec\.setConfig\(/g), json).toHaveLength(1);
    }
  });

  it('without Allure: the configuration only, no Allure import and no filter', () => {
    const files = tree({ reports: [] });
    const client = text(files, `${MAIN}/ApiClient.java`);
    expect(client).toContain('return HttpRedaction.config().httpClient(httpClientConfig())');
    expect(client).not.toContain('allureFilter');
    const redaction = text(files, `${MAIN}/HttpRedaction.java`);
    expect(redaction).not.toMatch(/qameta|ResponseBuilder|io\.restassured\.(http|filter)/i);
    expect(redaction).toContain('return log.blacklistHeaders(hidden);');
    expect(redaction.split('\n').filter((line) => line.length > 120)).toEqual([]);
    const readme = text(files, 'README.md');
    expect(readme).toContain('Credentials stay out of the REST Assured log: `api.HttpRedaction`');
  });

  it('a project without REST Assured has no HttpRedaction', () => {
    const files = tree({ api: ['okhttp'] });
    expect([...files.keys()].filter((path) => path.endsWith('HttpRedaction.java'))).toEqual([]);
    expect(text(files, 'README.md')).not.toContain('HttpRedaction');
  });
});
