/**
 * The `knip.json` of a project with the Knip option (plan 7f1d2), built from the generated files rather than templated:
 * which workspaces have a `src/`, whether `allurerc.mjs` and a Prisma config were emitted.
 *
 * Single layout: `entry` is `src/**\/*.ts` plus `allurerc.mjs`, which Knip has no plugin for, and, without Playwright
 * Test, `demo-sut/server.mjs`: Vitest and Jest start it from a path in src/support/demoSut.ts, which Knip does not
 * follow (the Playwright plugin of Knip reads it from the webServer command). Multi layout: the root workspace gets
 * those two entries (or nothing) and every workspace with a `src/` the same `src/**\/*.ts` entry; the
 * workspace packages are ignored as dependencies because a module imports them by name while the dependencies live in
 * the root `package.json`. The npm packages marked `loadedByName` (a reporter named in `playwright.config.ts`, a driver
 * a library loads, a load tool a launcher starts) are ignored too. Without the example tests nothing imports most
 * dependencies yet, so they are warnings. The text is formatted as Prettier and Biome format JSON (120 columns), so
 * `format:check` passes on it.
 *
 * External tools: the scenarios the k6 binary and the Gatling CLI run (`*.k6.ts`, `*.gatling.ts`) are entries of the
 * workspace that holds them, and `k6` (the modules built into the k6 binary, typed by @types/k6) is not reported as
 * unlisted; `saucectl` is a binary no npm package installs. Azure Playwright Workspaces: `test:azure` names
 * playwright.service.config.ts, which Knip's Playwright plugin would load, and @azure/playwright ends the process when
 * PLAYWRIGHT_SERVICE_URL is not set, so the plugin is off; its entries are listed instead (the two configurations, the
 * `*.spec.ts` files, `demo-sut/server.mjs` of the web server) and the reporters playwright.config.ts names are ignored.
 */
import type { ResolvedProject } from '@fb/engine';
import { tsLayoutOf } from './layout.ts';

const SCHEMA = 'https://unpkg.com/knip@6/schema.json';
const PRINT_WIDTH = 120;
const SOURCES = 'src/**/*.ts';
const ALLURE_CONFIG = 'allurerc.mjs';
const DEMO_SUT = 'demo-sut/server.mjs';
const PLAYWRIGHT_CONFIG = 'playwright.config.ts';
const SERVICE_CONFIG = 'playwright.service.config.ts';
const SPEC = '.spec.ts';
const TOOL_SCENARIOS = ['.k6.ts', '.gatling.ts'];
const K6_MODULES = 'k6';
const EXTERNAL_BINARIES = ['saucectl'];
const BUILTIN_REPORTERS = new Set(['dot', 'line', 'list', 'junit', 'html', 'blob', 'json', 'github', 'null']);

type Json = string | boolean | Json[] | { [key: string]: Json };

const byName = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** JSON as Prettier and Biome print it: objects expanded, an array on one line when the whole line fits. */
export function printJson(value: Json): string {
  const print = (node: Json, indent: string, prefix: string, suffix: string): string[] => {
    if (Array.isArray(node)) {
      const items = node.map((item) => JSON.stringify(item));
      const inline = `${indent}${prefix}[${items.join(', ')}]${suffix}`;
      if (items.length === 0 || inline.length <= PRINT_WIDTH) return [inline];
      const inner = `${indent}  `;
      return [`${indent}${prefix}[`, ...items.map((item, i) => `${inner}${item}${i < items.length - 1 ? ',' : ''}`), `${indent}]${suffix}`];
    }
    if (typeof node === 'object') {
      const entries = Object.entries(node);
      if (entries.length === 0) return [`${indent}${prefix}{}${suffix}`];
      const inner = `${indent}  `;
      return [
        `${indent}${prefix}{`,
        ...entries.flatMap(([key, child], i) => print(child, inner, `${JSON.stringify(key)}: `, i < entries.length - 1 ? ',' : '')),
        `${indent}}${suffix}`,
      ];
    }
    return [`${indent}${prefix}${JSON.stringify(node)}${suffix}`];
  };
  return `${print(value, '', '', '').join('\n')}\n`;
}

export function buildKnipJson(resolved: ResolvedProject, files: ReadonlyMap<string, { content: string | Uint8Array }>): string {
  const paths = [...files.keys()];
  const layout = tsLayoutOf(resolved);
  const packages = resolved.options.flatMap(({ variant }) => variant.packages ?? []);
  const loadedByName = [...new Set(packages.filter((p) => p.loadedByName === true).map((p) => p.name))];
  const prisma = (prefix: string): Record<string, Json> =>
    paths.some((path) => path.startsWith(`${prefix}src/db/prisma/`) && path.endsWith('.config.ts'))
      ? { prisma: { config: ['src/db/prisma/*.config.ts'] } }
      : {};
  const playwrightTest = resolved.options.some(({ option }) => option.id === 'playwright-test');
  const servicePlaywright = playwrightTest && paths.includes(SERVICE_CONFIG);

  // Extra entries by workspace directory ('' is the root): the tool scenarios and, with the Playwright plugin off, its
  // test files.
  const extra = new Map<string, Set<string>>();
  const ownerOf = (path: string): string => layout.workspaces.find((w) => path.startsWith(`${w.dir}/`))?.dir ?? '';
  const add = (dir: string, entry: string): void => {
    extra.set(dir, (extra.get(dir) ?? new Set()).add(entry));
  };
  for (const path of paths) {
    const owner = ownerOf(path);
    const local = owner === '' ? path : path.slice(owner.length + 1);
    const scenario = TOOL_SCENARIOS.find((suffix) => local.endsWith(suffix));
    if (scenario !== undefined) add(owner, `${local.slice(0, local.lastIndexOf('/') + 1)}*${scenario}`);
    if (servicePlaywright && local.endsWith(SPEC)) add(owner, layout.multi ? `**/*${SPEC}` : `tests/**/*${SPEC}`);
  }
  const rootEntries = [
    ALLURE_CONFIG,
    ...(servicePlaywright ? [PLAYWRIGHT_CONFIG, SERVICE_CONFIG] : []),
    ...(playwrightTest && !servicePlaywright ? [] : [DEMO_SUT]),
  ].filter((path) => paths.includes(path));
  const entriesOf = (dir: string, own: string[]): string[] => [...own, ...[...(extra.get(dir) ?? [])].sort(byName)];

  // With the Playwright plugin off, the reporters playwright.config.ts names are not seen.
  const playwrightConfig = files.get(PLAYWRIGHT_CONFIG)?.content;
  const reporters =
    servicePlaywright && typeof playwrightConfig === 'string'
      ? [...playwrightConfig.matchAll(/\[\s*'([^']+)',/g)]
          .map((match) => match[1]!)
          .filter((name) => !BUILTIN_REPORTERS.has(name) && packages.some((p) => p.name === name))
      : [];
  const binaries = EXTERNAL_BINARIES.filter((binary) =>
    resolved.options.some(({ variant }) => Object.values(variant.scripts ?? {}).some((script) => script.split(' ')[0] === binary)),
  );
  const modules = paths.some((path) => path.endsWith('.k6.ts')) ? [K6_MODULES] : [];

  const config: Record<string, Json> = { $schema: SCHEMA };
  let ignored = [...loadedByName, ...reporters, ...modules];
  if (!layout.multi) {
    Object.assign(config, { entry: entriesOf('', [SOURCES, ...rootEntries]) }, prisma(''));
  } else {
    ignored = [...layout.workspaces.map((w) => w.packageName), ...ignored];
    const root = entriesOf('', rootEntries);
    const workspaces: Record<string, Json> = { '.': root.length > 0 ? { entry: root } : {} };
    for (const w of layout.workspaces) {
      const sources = paths.some((path) => path.startsWith(`${w.dir}/src/`)) ? [SOURCES] : [];
      const entry = entriesOf(w.dir, sources);
      if (entry.length > 0) workspaces[w.dir] = { entry, ...(sources.length > 0 ? prisma(`${w.dir}/`) : {}) };
    }
    config['workspaces'] = workspaces;
  }
  if (binaries.length > 0) config['ignoreBinaries'] = binaries;
  if (ignored.length > 0) config['ignoreDependencies'] = [...new Set(ignored)].sort(byName);
  config['ignoreExportsUsedInFile'] = true;
  if (servicePlaywright) config['playwright'] = false;
  if (!resolved.project.includeExamples) config['rules'] = { dependencies: 'warn', devDependencies: 'warn' };
  return printJson(config);
}
