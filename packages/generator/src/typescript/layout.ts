/**
 * Where the files of a TypeScript project go (plan 7b2): one project (`single`) or an npm/pnpm/Yarn workspace per module
 * of the engine's module tree (`multi`).
 *
 * Templates are written for the single layout (`src/pages/LoginPage.ts`, `tests/web/login.spec.ts`); `place` maps such a
 * path to the output path. In `multi`:
 *
 * - `src/api/**` → the API framework module (`framework/framework-api/src/api/**`), `src/pages/**` → the UI framework
 *   module, `src/protocols/**` → the protocols framework module (plan 7c2), `src/db/**` → the db framework module (plan
 *   7d), `src/hardware/**` → the hardware framework module (plan 7f1b), any other `src/**` (configuration, fixtures,
 *   data, schemas, logging, the Docker check) → the core module;
 * - `tests/api/**`, `tests/web/**`, `tests/e2e/**`, `tests/protocols/**`, `tests/db/**`, `tests/hardware/**`,
 *   `tests/nonfunctional/**` → the API, UI, end-to-end, protocols, db, hardware and non-functional (plan 7f2) test
 *   modules, without the prefix (`tests/ui-tests/login.spec.ts`); any other `tests/**` (the configuration test) → the
 *   core module's `tests/`;
 * - a module that does not exist (no API tool, so no API module) falls back to the core module; everything else stays at
 *   the project root (playwright.config.ts, tsconfig.json, demo-sut/, CI files, documentation).
 *
 * Module names and folders come from the engine's tree, so renames and the collapse of one-child groups apply as for
 * Java. Every framework or test module is a workspace package named `@<artifactId>/<module>`; a framework module exports
 * its `src/` (`exports: { "./*": "./src/*" }`), so a file of another module imports
 * `@<artifactId>/framework-core/config/env.ts`. A file imports a file of its own module, or any file from the project
 * root, with a relative path. `specifier` throws when a module imports one it does not depend on.
 */
import type { ModuleNode, ResolvedProject } from '@fb/engine';
import { testRunnerOf } from './test-runner.ts';

export interface TsWorkspace {
  /** The module name (also its folder name). */
  name: string;
  /** Folder relative to the project root, POSIX separators. */
  dir: string;
  /** `@<artifactId>/<module>`. */
  packageName: string;
  kind: string;
  /** A framework module: other modules import its `src/` through `exports`. */
  library: boolean;
  /** Package names of the workspaces it depends on, directly or through another one, in module tree order. */
  dependencies: string[];
}

export interface TsLayout {
  multi: boolean;
  /** The workspaces in module tree order; empty for `single`. */
  workspaces: TsWorkspace[];
  /** The output path of a single-layout path (files and folders; a trailing `/` is kept). */
  place(path: string): string;
  /** The import specifier of the single-layout file `target` in the file at the output path `from`. */
  specifier(from: string, target: string): string;
  /** `'..', '..'`: the path segments from the folder of the output path `file` up to the project root. */
  upToRoot(file: string): string;
  /** Whether the project has an end-to-end test module (`tests/e2e`: web and API together). */
  e2e: boolean;
  /** The folders of the tests that run in a browser (web, end-to-end), relative to the root. */
  browserTestDirs: string[];
  /** The globs of every test file (ESLint's Playwright rules). */
  testGlobs: string[];
  /** The `include` of tsconfig.json: the runner's configuration file (plan 7g), then the sources and tests. */
  tsconfigInclude: string[];
}

const LIBRARY_KINDS = new Set(['core', 'ui', 'api', 'protocols', 'db', 'hardware']);

/** Single-layout prefix → the module kind it goes to; the prefix is dropped for test modules. */
const SOURCE_KINDS: [prefix: string, kind: string][] = [
  ['src/api', 'api'],
  ['src/pages', 'ui'],
  ['src/protocols', 'protocols'],
  ['src/db', 'db'],
  ['src/hardware', 'hardware'],
];
const TEST_KINDS: [prefix: string, kind: string][] = [
  ['tests/api', 'tests-api'],
  ['tests/web', 'tests-ui'],
  ['tests/e2e', 'tests-e2e'],
  ['tests/protocols', 'tests-protocols'],
  ['tests/db', 'tests-db'],
  ['tests/hardware', 'tests-hardware'],
  ['tests/nonfunctional', 'tests-nonfunctional'],
];

const under = (path: string, prefix: string): boolean => path === prefix || path.startsWith(`${prefix}/`);
const join = (dir: string, rest: string): string => (dir === '' ? rest : rest === '' ? dir : `${dir}/${rest}`);
const dirname = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('/')));

/** A relative import specifier from the folder `fromDir` to `to` (both relative to the root): `./a.ts`, `../b/c.ts`. */
function relative(fromDir: string, to: string): string {
  const from = fromDir === '' ? [] : fromDir.split('/');
  const target = to.split('/');
  let common = 0;
  while (common < from.length && common < target.length - 1 && from[common] === target[common]) common++;
  const up = from.length - common;
  const rest = target.slice(common).join('/');
  return up === 0 ? `./${rest}` : `${'../'.repeat(up)}${rest}`;
}

function upToRoot(file: string): string {
  const depth = dirname(file) === '' ? 0 : dirname(file).split('/').length;
  return Array.from({ length: depth }, () => "'..'").join(', ');
}

const single = (configFile: string): TsLayout => ({
  multi: false,
  workspaces: [],
  e2e: false,
  place: (path) => path,
  specifier: (from, target) => relative(dirname(from), target),
  upToRoot,
  browserTestDirs: ['tests/web'],
  testGlobs: ['tests/**/*.ts'],
  tsconfigInclude: [configFile, 'src/**/*.ts', 'tests/**/*.ts'],
});

function workspacesOf(tree: ModuleNode, artifactId: string): TsWorkspace[] {
  const nodes: ModuleNode[] = [];
  const visit = (node: ModuleNode): void => {
    if (node !== tree && node.kind !== 'group') nodes.push(node);
    node.children.forEach(visit);
  };
  visit(tree);
  const byName = new Map(nodes.map((n) => [n.name, n]));
  const packageName = (name: string): string => `@${artifactId}/${name}`;
  return nodes.map((node) => {
    const closure = new Set<string>();
    const add = (name: string): void => {
      if (closure.has(name)) return;
      const dependency = byName.get(name);
      if (dependency === undefined) throw new Error(`Module "${node.name}" depends on an unknown module "${name}".`);
      closure.add(name);
      dependency.dependsOn.forEach(add);
    };
    node.dependsOn.forEach(add);
    return {
      name: node.name,
      dir: node.dir,
      packageName: packageName(node.name),
      kind: node.kind,
      library: LIBRARY_KINDS.has(node.kind),
      dependencies: nodes.filter((n) => closure.has(n.name)).map((n) => packageName(n.name)),
    };
  });
}

/** The layout of a resolved TypeScript project (see the module comment). */
export function tsLayoutOf(resolved: ResolvedProject): TsLayout {
  const { configFile } = testRunnerOf(resolved);
  if (resolved.selection.structure !== 'multi') return single(configFile);
  const workspaces = workspacesOf(resolved.modules, resolved.project.artifactId);
  const ofKind = (kind: string): TsWorkspace | undefined => workspaces.find((w) => w.kind === kind);
  const core = ofKind('core');
  if (core === undefined) throw new Error('A multi-module TypeScript project has no core module.');

  const place = (path: string): string => {
    for (const [prefix, kind] of TEST_KINDS) {
      if (!under(path, prefix)) continue;
      const module = ofKind(kind);
      if (module === undefined) return join(core.dir, path);
      const rest = path.slice(prefix.length + 1);
      return rest === '' && path.endsWith('/') ? `${module.dir}/` : join(module.dir, rest);
    }
    if (under(path, 'tests')) return join(core.dir, path);
    if (!under(path, 'src')) return path;
    const kind = SOURCE_KINDS.find(([prefix]) => under(path, prefix))?.[1];
    return join((kind === undefined ? undefined : ofKind(kind))?.dir ?? core.dir, path);
  };

  // Longest folder first, so a module inside another module's folder (never generated today) would still be found.
  const byDepth = [...workspaces].sort((a, b) => b.dir.length - a.dir.length);
  const workspaceOf = (out: string): TsWorkspace | undefined => byDepth.find((w) => under(out, w.dir));

  const specifier = (from: string, target: string): string => {
    const out = place(target);
    const source = workspaceOf(from);
    const owner = workspaceOf(out);
    if (source === undefined || source === owner) return relative(dirname(from), out);
    if (owner === undefined) throw new Error(`"${from}" imports "${out}", which is outside every module.`);
    if (!source.dependencies.includes(owner.packageName)) {
      throw new Error(`Module "${source.name}" imports "${out}" of module "${owner.name}", which it does not depend on.`);
    }
    const src = `${owner.dir}/src/`;
    if (!owner.library || !out.startsWith(src)) {
      throw new Error(`"${from}" imports "${out}", which module "${owner.name}" does not export.`);
    }
    return `${owner.packageName}/${out.slice(src.length)}`;
  };

  const tests = workspaces.filter((w) => !w.library);
  return {
    multi: true,
    workspaces,
    e2e: tests.some((w) => w.kind === 'tests-e2e'),
    place,
    specifier,
    upToRoot,
    browserTestDirs: tests.filter((w) => w.kind === 'tests-ui' || w.kind === 'tests-e2e').map((w) => w.dir),
    testGlobs: [`${core.dir}/tests/**/*.ts`, ...tests.map((w) => `${w.dir}/**/*.ts`)],
    // One glob per top-level folder: the modules nested in a group folder share it.
    tsconfigInclude: [
      configFile,
      ...new Set(workspaces.map((w) => `${w.dir.split('/')[0]!}/**/*.ts`)),
    ],
  };
}
