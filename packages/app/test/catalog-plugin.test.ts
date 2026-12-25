import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadCatalogFromDir } from '@fb/cli';
import { CONTENT_SECURITY_POLICY, readCatalogs, withPolicy } from '../vite/catalogs.ts';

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
