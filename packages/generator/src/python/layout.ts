/**
 * Where the files of a Python project go (plan 9b): one project (`single`) or one distribution per module of the
 * engine's module tree (`multi`), which the package manager installs in place.
 *
 * Templates are written for the single layout (`src/<package>/pages/login_page.py`, `tests/web/test_login.py`); `place`
 * maps such a path to the output path. In `multi`:
 *
 * - `src/<package>/pages/**` → the UI framework module (`framework/framework-ui/src/<package>_ui/pages/**`),
 *   `src/<package>/api/**` → the API framework module, `src/<package>/protocols/**` → the protocols framework module
 *   (plan 9c), `src/<package>/db/**` → the database framework module (plan 9d), `src/<package>/hardware/**` → the
 *   hardware framework module (plan 9f), any other `src/<package>/**` (configuration, data, logging, schemas) → the
 *   core module (`framework/framework-core/src/<package>_core/**`);
 * - `tests/web/**`, `tests/api/**`, `tests/protocols/**`, `tests/db/**`, `tests/e2e/**`, `tests/hardware/**` → the
 *   import package of the UI, API, protocols, database, end-to-end and hardware test modules
 *   (`tests/ui-tests/<package>_ui_tests/test_login.py`); `tests/conftest.py` → `conftest.py` at the root (pytest's
 *   rootdir conftest applies to every test module); any other `tests/**` (the configuration test) → the core module's
 *   `tests/`;
 * - a module that does not exist (no API tool, so no API module) falls back to the core module; everything else stays at
 *   the project root (pyproject.toml, demo_sut/, CI files, documentation).
 *
 * Module names and folders come from the engine's tree, so renames and the collapse of one-child groups apply as for
 * Java and TypeScript. The distribution of a module is `<project name>-<module name>`; its import package depends on its
 * kind only (`<package>_core`, `<package>_ui`, `<package>_api`, `<package>_ui_tests`, ...), so a rename never changes the
 * code, and `_api < _core < _ui` keeps the import order of the single layout (isort; `_protocols` sorts before `_ui` but
 * `protocols` after `pages`, so no template imports both). A module depends on the modules of its dependency closure.
 */
import type { ModuleNode, ResolvedProject } from '@fb/engine';
import { pythonDistributionsOf, pythonPackageOf, pythonProjectNameOf } from './pyproject.ts';

export interface PyModule {
  /** The module name (also its folder name). */
  name: string;
  /** Folder relative to the project root, POSIX separators. */
  dir: string;
  kind: string;
  /** `[project] name` of the module: `<project name>-<module name>`, PEP 503-normalized. */
  distribution: string;
  /** The import package of the module (by kind, R-P21 reserved names get `_pkg`). */
  package: string;
  /** A framework module (`src` layout); a test module has its package directly in its folder. */
  library: boolean;
  /** The folder that holds the import package: `<dir>/src` for a framework module, `<dir>` for a test module. */
  importRoot: string;
  /** The names of the modules it depends on directly (the engine's tree). */
  dependsOn: string[];
  /** The distributions of the modules it depends on, directly or through another one, in module tree order. */
  dependencies: string[];
}

export interface PyLayout {
  multi: boolean;
  /** The modules in module tree order; empty for `single`. */
  modules: PyModule[];
  /** The output path of a single-layout path. */
  place(path: string): string;
  /**
   * The import package of the core, UI, API, protocols and database framework code; each is the framework package in
   * `single`. `hardware` (plan 9f) only when an option of the project belongs to the hardware module.
   */
  packages: { core: string; ui: string; api: string; protocols: string; db: string; hardware?: string };
}

const SUFFIXES: Record<string, string> = {
  core: 'core',
  ui: 'ui',
  api: 'api',
  protocols: 'protocols',
  db: 'db',
  'tests-ui': 'ui-tests',
  'tests-api': 'api-tests',
  'tests-protocols': 'protocols-tests',
  'tests-db': 'db-tests',
  'tests-e2e': 'e2e-tests',
  hardware: 'hardware',
  'tests-hardware': 'hardware-tests',
  'tests-nonfunctional': 'nonfunctional-tests',
};
const LIBRARY_KINDS = new Set(['core', 'ui', 'api', 'protocols', 'db', 'hardware']);
/** Single-layout folder under `src/<package>/` → the framework module kind it goes to. */
const SOURCE_KINDS: [folder: string, kind: string][] = [
  ['pages', 'ui'],
  ['api', 'api'],
  ['protocols', 'protocols'],
  ['db', 'db'],
  ['hardware', 'hardware'],
];
/** Single-layout folder under `tests/` → the test module kind it goes to (the folder becomes the module's package). */
const TEST_KINDS: [folder: string, kind: string][] = [
  ['web', 'tests-ui'],
  ['api', 'tests-api'],
  ['protocols', 'tests-protocols'],
  ['db', 'tests-db'],
  ['e2e', 'tests-e2e'],
  ['hardware', 'tests-hardware'],
  ['nonfunctional', 'tests-nonfunctional'],
];
/**
 * Folders the Python .gitignore ignores at any depth that the engine does not reserve: a module or group folder there
 * would never be committed. The engine reports the same names as a selection issue (plan 9b QF4); this is the backstop.
 */
const RESERVED_MODULE_NAMES = new Set(['reports']);

const under = (path: string, prefix: string): boolean => path === prefix || path.startsWith(`${prefix}/`);
const join = (...parts: string[]): string => parts.filter((p) => p !== '').join('/');
/** PEP 503 normalization: runs of `-`, `_`, `.` become one `-`, lowercase; no leading or trailing separator. */
const normalize = (name: string): string =>
  name
    .replace(/[-_.]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();

function modulesOf(resolved: ResolvedProject): PyModule[] {
  const tree = resolved.modules;
  const nodes: ModuleNode[] = [];
  const visit = (node: ModuleNode): void => {
    if (node !== tree && RESERVED_MODULE_NAMES.has(node.name)) {
      throw new Error(
        `Module name "${node.name}" is reserved for Python projects: .gitignore ignores the folder at any depth. Rename the module.`,
      );
    }
    if (node !== tree && node.kind !== 'group') nodes.push(node);
    node.children.forEach(visit);
  };
  visit(tree);
  const distributions = pythonDistributionsOf(resolved);
  const projectName = pythonProjectNameOf(resolved.project.artifactId, distributions);
  const byName = new Map(nodes.map((n) => [n.name, n]));
  const distributionOf = new Map<string, string>();
  const owners = new Map<string, string>();
  const pypi = new Set(distributions);
  for (const node of nodes) {
    if (SUFFIXES[node.kind] === undefined) throw new Error(`Python projects have no module of kind "${node.kind}".`);
    const distribution = normalize(`${projectName}-${node.name}`);
    if (distribution === normalize(projectName)) {
      throw new Error(
        `Module "${node.name}" would be the distribution "${distribution}", the name of the project. Rename the module.`,
      );
    }
    if (pypi.has(distribution)) {
      throw new Error(
        `Module "${node.name}" would be the distribution "${distribution}", the name of a PyPI package of the project. Rename the module.`,
      );
    }
    const other = owners.get(distribution);
    if (other !== undefined) {
      throw new Error(
        `Modules "${other}" and "${node.name}" would be the same distribution "${distribution}". Rename one of them.`,
      );
    }
    owners.set(distribution, node.name);
    distributionOf.set(node.name, distribution);
  }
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
    const library = LIBRARY_KINDS.has(node.kind);
    return {
      name: node.name,
      dir: node.dir,
      kind: node.kind,
      distribution: distributionOf.get(node.name)!,
      package: pythonPackageOf(`${resolved.project.artifactId}-${SUFFIXES[node.kind]!}`, distributions),
      library,
      importRoot: library ? join(node.dir, 'src') : node.dir,
      dependsOn: [...node.dependsOn],
      dependencies: nodes.filter((n) => closure.has(n.name)).map((n) => distributionOf.get(n.name)!),
    };
  });
}

/** The layout of a resolved Python project (see the module comment). */
export function pyLayoutOf(resolved: ResolvedProject): PyLayout {
  const pkg = pythonPackageOf(resolved.project.artifactId, pythonDistributionsOf(resolved));
  const hasHardware = resolved.options.some(({ option }) => option.module === 'hardware');
  if (resolved.selection.structure !== 'multi') {
    const packages = { core: pkg, ui: pkg, api: pkg, protocols: pkg, db: pkg, ...(hasHardware ? { hardware: pkg } : {}) };
    return { multi: false, modules: [], place: (path) => path, packages };
  }
  const modules = modulesOf(resolved);
  const ofKind = (kind: string): PyModule | undefined => modules.find((m) => m.kind === kind);
  const core = ofKind('core');
  if (core === undefined) throw new Error('A multi-module Python project has no core module.');
  const framework = (kind: string): PyModule => ofKind(kind) ?? core;
  const src = `src/${pkg}`;

  const place = (path: string): string => {
    if (path === 'tests/conftest.py') return 'conftest.py';
    for (const [folder, kind] of TEST_KINDS) {
      const prefix = `tests/${folder}`;
      if (!under(path, prefix)) continue;
      const module = ofKind(kind);
      return module === undefined ? join(core.dir, path) : join(module.dir, module.package, path.slice(prefix.length + 1));
    }
    if (under(path, 'tests')) return join(core.dir, path);
    if (!under(path, src)) return under(path, 'src') ? join(core.dir, path) : path;
    const rest = path.slice(src.length + 1);
    const kind = SOURCE_KINDS.find(([folder]) => under(rest, folder))?.[1] ?? 'core';
    const module = framework(kind);
    return join(module.importRoot, module.package, rest);
  };

  return {
    multi: true,
    modules,
    place,
    packages: {
      core: core.package,
      ui: framework('ui').package,
      api: framework('api').package,
      protocols: framework('protocols').package,
      db: framework('db').package,
      ...(hasHardware ? { hardware: framework('hardware').package } : {}),
    },
  };
}
