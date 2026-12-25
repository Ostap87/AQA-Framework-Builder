import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadCatalogFromDir } from '@fb/cli';
import { catalogs, CONTENT_SECURITY_POLICY, readCatalogs, withPolicy } from '../vite/catalogs.ts';

const ROOT = join(import.meta.dirname, '..', '..', '..');

describe('catalogs as JSON files (plan w1)', () => {
  it('each file holds exactly the catalog the CLI reads from disk, in the order of the picker', async () => {
    const built = readCatalogs(join(ROOT, 'catalog'));
    expect(built.map((c) => c.info.language)).toEqual(['java', 'typescript', 'python', 'csharp']);
    for (const { info, json } of built) {
      expect(JSON.parse(json), info.language).toEqual(await loadCatalogFromDir(join(ROOT, 'catalog', info.language)));
    }
  });
});

describe('the plugin on a folder of its own (plan w1)', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'fb-catalogs-'));
    for (const language of ['java', 'python']) {
      mkdirSync(join(root, language, 'steps'), { recursive: true });
      writeFileSync(join(root, language, 'catalog.json'), JSON.stringify({ catalogVersion: '1', language }));
    }
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('a broken file stops the build with its path in the message', () => {
    writeFileSync(join(root, 'python', 'steps', 'a.yaml'), 'id: "a\n');
    expect(() => readCatalogs(root)).toThrow(/python.steps.a\.yaml/);
    rmSync(join(root, 'python', 'steps', 'a.yaml'));
    writeFileSync(join(root, 'java', 'catalog.json'), '{');
    expect(() => readCatalogs(root)).toThrow(/java.catalog\.json/);
    rmSync(join(root, 'java', 'catalog.json'));
    expect(() => readCatalogs(root)).toThrow('catalog/java/catalog.json: the file is missing.');
  });

  it('a change of the catalog reloads the page of the dev server, a change elsewhere does not', () => {
    const watcher = Object.assign(new EventEmitter(), { add: vi.fn() });
    const module = {};
    const graph = { getModuleById: vi.fn(() => module), invalidateModule: vi.fn() };
    const send = vi.fn();
    const server = { watcher, middlewares: { use: vi.fn() }, environments: { client: { moduleGraph: graph, hot: { send } } } };
    (catalogs(root).configureServer as (server: unknown) => void)(server);
    expect(watcher.add).toHaveBeenCalledWith(root);
    watcher.emit('change', join(root, '..', 'other.yaml'));
    expect(send).not.toHaveBeenCalled();
    for (const event of ['add', 'change', 'unlink']) watcher.emit(event, join(root, 'java', 'steps', 'b.yaml'));
    expect(graph.invalidateModule).toHaveBeenCalledWith(module);
    expect(send).toHaveBeenCalledTimes(3);
    expect(send).toHaveBeenCalledWith({ type: 'full-reload' });
  });
});

describe('Content-Security-Policy (plan w1)', () => {
  const html = readFileSync(join(import.meta.dirname, '..', 'index.html'), 'utf8');

  it('stands right after the charset, before anything it applies to', () => {
    const page = withPolicy(html);
    expect(page).toMatch(/<meta charset="UTF-8" \/>\s*<meta http-equiv="Content-Security-Policy" content="[^"]+" \/>/);
    expect(page.indexOf('Content-Security-Policy')).toBeLessThan(page.indexOf('<script'));
    expect(() => withPolicy('<head></head>')).toThrow();
  });

  it('allows the own site only, and no inline script or style', () => {
    const rules = new Map(CONTENT_SECURITY_POLICY.split('; ').map((rule) => [rule.split(' ')[0]!, rule.split(' ').slice(1)] as const));
    expect(rules.get('default-src')).toEqual(["'none'"]);
    // The generator compiles its templates in the browser (Handlebars), which needs 'unsafe-eval'.
    expect(rules.get('script-src')).toEqual(["'self'", "'unsafe-eval'"]);
    expect(rules.get('style-src')).toEqual(["'self'"]);
    expect(rules.get('connect-src')).toEqual(["'self'"]);
    for (const rule of ['base-uri', 'form-action']) expect(rules.get(rule)).toEqual(["'none'"]);
    expect(CONTENT_SECURITY_POLICY).not.toMatch(/unsafe-inline|https?:|\*/);
  });
});
