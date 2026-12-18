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
 * a library loads) are ignored too. Without the example tests nothing imports most dependencies yet, so they are
 * warnings. The text is formatted as Prettier and Biome format JSON (120 columns), so `format:check` passes on it.
 */
import type { ResolvedProject } from '@fb/engine';
import { tsLayoutOf } from './layout.ts';

const SCHEMA = 'https://unpkg.com/knip@6/schema.json';
const PRINT_WIDTH = 120;
const SOURCES = 'src/**/*.ts';
const ALLURE_CONFIG = 'allurerc.mjs';
const DEMO_SUT = 'demo-sut/server.mjs';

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

export function buildKnipJson(resolved: ResolvedProject, paths: readonly string[]): string {
  const layout = tsLayoutOf(resolved);
  const loadedByName = [
    ...new Set(resolved.options.flatMap(({ variant }) => (variant.packages ?? []).filter((p) => p.loadedByName === true).map((p) => p.name))),
  ];
  const prisma = (prefix: string): Record<string, Json> =>
    paths.some((path) => path.startsWith(`${prefix}src/db/prisma/`) && path.endsWith('.config.ts'))
      ? { prisma: { config: ['src/db/prisma/*.config.ts'] } }
      : {};
  const playwrightTest = resolved.options.some(({ option }) => option.id === 'playwright-test');
  const rootEntries = [ALLURE_CONFIG, ...(playwrightTest ? [] : [DEMO_SUT])].filter((path) => paths.includes(path));

  const config: Record<string, Json> = { $schema: SCHEMA };
  let ignored = loadedByName;
  if (!layout.multi) {
    Object.assign(config, { entry: [SOURCES, ...rootEntries] }, prisma(''));
  } else {
    ignored = [...layout.workspaces.map((w) => w.packageName), ...loadedByName];
    const workspaces: Record<string, Json> = { '.': rootEntries.length > 0 ? { entry: rootEntries } : {} };
    for (const w of layout.workspaces) {
      if (paths.some((path) => path.startsWith(`${w.dir}/src/`))) workspaces[w.dir] = { entry: [SOURCES], ...prisma(`${w.dir}/`) };
    }
    config['workspaces'] = workspaces;
  }
  if (ignored.length > 0) config['ignoreDependencies'] = [...ignored].sort(byName);
  config['ignoreExportsUsedInFile'] = true;
  if (!resolved.project.includeExamples) config['rules'] = { dependencies: 'warn', devDependencies: 'warn' };
  return printJson(config);
}
