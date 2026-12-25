import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { languageInfo } from '../src/model/languages.ts';
import type { LanguageInfo } from '../src/model/languages.ts';
import { catalogFromFiles } from './catalog-files.ts';

/** One language as the app loads it: what the picker needs at once, and the catalog as JSON text. */
export interface BuiltCatalog {
  info: LanguageInfo;
  json: string;
}

/** Reads every language folder of `root` (`catalog/<language>/`), in the language picker's order (`order`, then the id). */
export function readCatalogs(root: string): BuiltCatalog[] {
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => {
      const files: Record<string, string> = {};
      for (const entry of readdirSync(join(root, name), { recursive: true, encoding: 'utf8' })) {
        if (/\.(yaml|json)$/.test(entry)) files[entry.replaceAll('\\', '/')] = readFileSync(join(root, name, entry), 'utf8');
      }
      const catalog = catalogFromFiles(files);
      return { info: languageInfo(catalog), json: JSON.stringify(catalog) };
    })
    .sort(
      ({ info: a }, { info: b }) =>
        (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER) || a.language.localeCompare(b.language),
    );
}

const MODULE = 'virtual:catalogs';
const DEV_PATH = '@fb-catalog/';

/**
 * Turns `catalog/<language>/` into one JSON file per language (plan w1, R-U213). `virtual:catalogs` exports the list of
 * languages with the address of each file, so the app starts without any catalog and without a YAML parser. The dev
 * server reads the folder again on every request.
 */
export function catalogs(root: string): Plugin {
  let base = '/';
  let building = false;
  return {
    name: 'fb-catalogs',
    configResolved(config) {
      base = config.base;
      building = config.command === 'build';
    },
    resolveId: (id) => (id === MODULE ? `\0${MODULE}` : undefined),
    load(id) {
      if (id !== `\0${MODULE}`) return;
      const entries = readCatalogs(root).map(({ info, json }) => {
        const url = building
          ? `import.meta.ROLLUP_FILE_URL_${this.emitFile({ type: 'asset', name: `catalog-${info.language}.json`, source: json })}`
          : JSON.stringify(`${base}${DEV_PATH}${info.language}.json`);
        return `{ ...${JSON.stringify(info)}, url: ${url} }`;
      });
      return `export default [${entries.join(',\n')}];`;
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const language = /@fb-catalog\/([\w-]+)\.json$/.exec(request.url ?? '')?.[1];
        const found = language === undefined ? undefined : readCatalogs(root).find(({ info }) => info.language === language);
        if (found === undefined) return next();
        response.setHeader('Content-Type', 'application/json');
        response.end(found.json);
      });
    },
  };
}

/**
 * What the page may load (plan w1, R-U216): files of its own site only, and no inline script or style. GitHub Pages sends
 * no headers of ours, so it is a `<meta>` tag; `frame-ancestors` and reporting do not work there. `'unsafe-eval'`: the
 * generator compiles its Handlebars templates in the browser. Downloads (`blob:`) need no rule.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-eval'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const CHARSET = '<meta charset="UTF-8" />';

/** `html` with the policy right after the charset: it applies only to what follows it. */
export function withPolicy(html: string): string {
  if (!html.includes(CHARSET)) throw new Error(`index.html has no ${CHARSET} to put the policy after.`);
  return html.replace(CHARSET, `${CHARSET}\n    <meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}" />`);
}

/** Built pages only: the dev server puts an inline script of its own into the page. */
export function contentSecurityPolicy(): Plugin {
  return { name: 'fb-csp', apply: 'build', transformIndexHtml: { order: 'post', handler: withPolicy } };
}
