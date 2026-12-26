/**
 * The generated project's `package.json` (plan 7a, TypeScript): built from the resolved options, never templated.
 *
 * - `name` = `project.artifactId`, `version`, `description`, `private: true`, `type: module`,
 *   `engines.node` = `>=<runtimeVersion>` (the Node.js major of the `build` option), `packageManager` = `pnpm@<version>` or
 *   `yarn@<version>` when the project is not built with npm (plan 7b, `package-manager.ts`).
 * - `scripts`: `test`, `test:smoke` (only `@smoke`), `test:<tag>` for every tag of the variants' `taggedRuns`
 *   (plan 7c3, sorted, in one worker; `test` and `test:smoke` then skip those tags), `typecheck`, then
 *   the `scripts` of the resolved options' version variants in resolution order (data, never option ids). Without
 *   example tests (`includeExamples: false`) the test scripts pass with no tests. Yarn runs no `prepare` script of the
 *   project, so with Yarn a `prepare` command runs in `postinstall` instead (after the `postinstall` of an option).
 *   A script names a file of the single layout as `{{path:<path>}}`; it becomes the placed path (plan 7c), so the
 *   command also fits a multi-module project. `{{pm:<command>}}` becomes that command of the project's package manager
 *   (plan 7f2: `{{pm:audit}}`, see `package-manager.ts`), so one catalog script fits npm, pnpm and Yarn.
 * - `dependencies` / `devDependencies`: the `packages` of the resolved variants (`dev: true` → devDependencies), sorted by
 *   name, exact versions. The same name and version from two options is one entry; two versions of one name throw
 *   (`fb validate` reports it as `packageVersionConflict` first).
 * - npm only (plan 7c): `overrides` (`<package>: { <peer>: $<peer> }` for every `acceptPeers` peer, which must be a
 *   package of the project, then `<dependency>: $<dependency>` for every `pinDependencies` dependency, plan 7d4) and
 *   `allowScripts` (`<name>: true` for every `allowedScripts` name, plan 7c3, and `<name>: false` for every
 *   `blockedScripts` name, sorted), after `devDependencies`. pnpm reads both settings from `pnpm-workspace.yaml`
 *   (`workspaceFiles`). Yarn has no peer override; it pins a dependency in `resolutions` (`<package>/<dependency>`:
 *   the project's version, plan 7d4, after `devDependencies`) and runs no dependency build script unless
 *   `dependenciesMeta` marks it `built` (every `allowedScripts` name, last).
 * - Two spaces, trailing newline.
 */
import type { ResolvedProject, TestRunner } from '@fb/engine';
import { packageManagerOf } from './package-manager.ts';
import type { PackageManager } from './package-manager.ts';
import { tsLayoutOf } from './layout.ts';
import { byName, taggedRunsOf } from '../tagged-runs.ts';
import { testRunnerOf } from './test-runner.ts';

/** The commands of the package manager a catalog script may name as `{{pm:<command>}}` (plan 7f2). */
const PM_COMMANDS = ['audit'] as const satisfies readonly (keyof PackageManager)[];

/**
 * The arguments that pick the tests tagged `only` (none: every test) without the tests tagged `skip`, in the runner's
 * tag syntax (see `TestRunner`). Several tags form one quoted expression or regular expression, which cmd.exe and the
 * POSIX shells both pass on as one argument.
 */
function tagArguments(syntax: TestRunner['tagFilter'], only: string | undefined, skip: string[]): string {
  const alternatives = skip.map((tag) => `@${tag}`).join('|');
  switch (syntax) {
    case 'grep': {
      const invert = skip.length === 0 ? '' : skip.length === 1 ? ` --grep-invert ${alternatives}` : ` --grep-invert "${alternatives}"`;
      return `${only === undefined ? '' : ` --grep @${only}`}${invert}`;
    }
    case 'tags':
      return `${only === undefined ? '' : ` --tagsFilter ${only}`}${skip.map((tag) => ` --tagsFilter "!${tag}"`).join('')}`;
    case 'title': {
      if (skip.length === 0) return only === undefined ? '' : ` -t @${only}`;
      const lookahead = skip.length === 1 ? `(?!.*${alternatives})` : `(?!.*(?:${alternatives}))`;
      return ` -t "^${lookahead}${only === undefined ? '' : `.*@${only}`}"`;
    }
  }
}

/**
 * The scripts every TypeScript project has, in this order; `tags` (sorted) are the tagged runs (plan 7c3). The commands
 * come from the project's test runner (plan 7g). A tagged run uses one worker: its tests start shared resources (Docker
 * containers), one at a time, and parallel Testcontainers workers race on the lock file of its reaper on Windows (EBUSY).
 */
function baseScripts(runner: TestRunner, includeExamples: boolean, tags: string[]): Record<string, string> {
  const noTests = includeExamples ? '' : ` ${runner.passWithNoTests}`;
  const run = (only: string | undefined, skip: string[], serial = ''): string =>
    `${runner.command}${tagArguments(runner.tagFilter, only, skip)}${serial}${noTests}`;
  return {
    test: run(undefined, tags),
    'test:smoke': run('smoke', tags),
    ...Object.fromEntries(tags.map((tag) => [`test:${tag}`, run(tag, [], ` ${runner.serial}`)])),
    typecheck: 'tsc --noEmit',
  };
}

interface Collected {
  scripts: Record<string, string>;
  packages: Map<string, { version: string; dev: boolean; option: string }>;
  /** package → accepted peers, in catalog order. */
  peers: Map<string, string[]>;
  /**
   * package to dependencies with a fixed version, in catalog order: the project's version of a `pinDependencies` entry
   * (plan 7d4) or the version of a `transitivePins` entry (R-T793).
   */
  pins: Map<string, Map<string, { version: string; own: boolean }>>;
  /** Packages whose install scripts never run, sorted. */
  blocked: string[];
  /** Packages whose install scripts must run (plan 7c3), sorted. */
  allowed: string[];
}

function collect(resolved: ResolvedProject): Collected {
  const scripts = baseScripts(testRunnerOf(resolved), resolved.project.includeExamples, taggedRunsOf(resolved));
  const scriptOwner = new Map<string, string>(Object.keys(scripts).map((name) => [name, 'the generator']));
  const packages: Collected['packages'] = new Map();
  const peers: Collected['peers'] = new Map();
  const pins: Collected['pins'] = new Map();
  const ownPins = new Map<string, string[]>();
  const blocked = new Set<string>();
  const allowed = new Set<string>();
  const layout = tsLayoutOf(resolved);
  const pm = packageManagerOf(resolved);

  for (const { option, variant } of resolved.options) {
    for (const [name, command] of Object.entries(variant.scripts ?? {})) {
      const owner = scriptOwner.get(name);
      if (owner !== undefined) {
        throw new Error(`npm script "${name}" is defined by both ${owner} and option "${option.id}".`);
      }
      scriptOwner.set(name, `option "${option.id}"`);
      const placed = command
        .replace(/\{\{path:([^{}]+)\}\}/g, (_, path: string) => layout.place(path))
        .replace(/\{\{pm:([a-z]+)\}\}/g, (match, key: string) =>
          (PM_COMMANDS as readonly string[]).includes(key) ? pm[key as (typeof PM_COMMANDS)[number]] : match,
        );
      const unknown = /\{\{.*?\}\}/.exec(placed);
      if (unknown !== null) {
        throw new Error(`npm script "${name}" of option "${option.id}" has an unknown placeholder: ${unknown[0]}`);
      }
      scripts[name] = placed;
    }
    for (const name of variant.blockedScripts ?? []) blocked.add(name);
    for (const name of variant.allowedScripts ?? []) allowed.add(name);
    for (const p of variant.packages ?? []) {
      if (p.acceptPeers !== undefined) {
        const list = peers.get(p.name) ?? [];
        for (const peer of p.acceptPeers) if (!list.includes(peer)) list.push(peer);
        peers.set(p.name, list);
      }
      if (p.pinDependencies !== undefined) {
        const list = ownPins.get(p.name) ?? [];
        for (const dependency of p.pinDependencies) if (!list.includes(dependency)) list.push(dependency);
        ownPins.set(p.name, list);
      }
      const dev = p.dev === true;
      const earlier = packages.get(p.name);
      if (earlier === undefined) {
        packages.set(p.name, { version: p.version, dev, option: option.id });
        continue;
      }
      if (earlier.version !== p.version) {
        throw new Error(
          `npm package "${p.name}" has two versions: ${earlier.version} (option "${earlier.option}") and ${p.version} (option "${option.id}").`,
        );
      }
      // The same package as a runtime dependency of one option and a dev dependency of another: a runtime dependency.
      if (!dev) earlier.dev = false;
    }
  }
  for (const [name, list] of peers) {
    for (const peer of list) {
      if (!packages.has(peer)) {
        throw new Error(
          `npm package "${name}" (option "${packages.get(name)?.option}") accepts the peer "${peer}", which is not a package of the project.`,
        );
      }
    }
  }
  for (const [name, list] of ownPins) {
    const versions = new Map<string, { version: string; own: boolean }>();
    pins.set(name, versions);
    for (const dependency of list) {
      const version = packages.get(dependency)?.version;
      if (version === undefined) {
        throw new Error(
          `npm package "${name}" (option "${packages.get(name)?.option}") pins its dependency "${dependency}", which is not a package of the project.`,
        );
      }
      versions.set(dependency, { version, own: true });
    }
  }
  for (const { variant } of resolved.options) {
    for (const { name, version, dependencyOf } of variant.transitivePins ?? []) {
      const versions = pins.get(dependencyOf) ?? new Map<string, { version: string; own: boolean }>();
      pins.set(dependencyOf, versions);
      if (!versions.has(name)) versions.set(name, { version, own: false });
    }
  }
  for (const name of allowed) {
    if (blocked.has(name)) throw new Error(`The install scripts of "${name}" are both allowed and blocked.`);
  }
  // Yarn 2 and newer never run the project's own `prepare` on an install, only its `postinstall` (plan 7f1d2).
  const prepare = scripts['prepare'];
  if (prepare !== undefined && packageManagerOf(resolved).name === 'yarn') {
    const postinstall = scripts['postinstall'];
    scripts['postinstall'] = postinstall === undefined ? prepare : `${postinstall} && ${prepare}`;
    delete scripts['prepare'];
  }
  return { scripts, packages, peers, pins, blocked: [...blocked].sort(byName), allowed: [...allowed].sort(byName) };
}

/** The npm scripts of the generated `package.json`, in its order (also listed in the README). */
export function packageScripts(resolved: ResolvedProject): Record<string, string> {
  return collect(resolved).scripts;
}

export function buildPackageJson(resolved: ResolvedProject): string {
  const { project } = resolved;
  const { scripts, packages, peers, pins, blocked, allowed } = collect(resolved);
  const pm = packageManagerOf(resolved);
  const layout = tsLayoutOf(resolved);

  const section = (dev: boolean): Record<string, string> =>
    Object.fromEntries(
      [...packages.entries()]
        .filter(([, p]) => p.dev === dev)
        .sort(([a], [b]) => byName(a, b))
        .map(([name, p]) => [name, p.version]),
    );
  const dependencies = section(false);
  const devDependencies = section(true);
  const npm = pm.name === 'npm';
  const overridden = [...new Set([...peers.keys(), ...pins.keys()])].sort(byName);
  const overrides = Object.fromEntries(
    overridden.map((name) => [
      name,
      Object.fromEntries([
        ...(peers.get(name) ?? []).map((peer) => [peer, `$${peer}`]),
        ...[...(pins.get(name) ?? [])].map(([dependency, { version, own }]) => [dependency, own ? `$${dependency}` : version]),
      ]),
    ]),
  );
  const resolutions = Object.fromEntries(
    [...pins.entries()]
      .sort(([a], [b]) => byName(a, b))
      .flatMap(([name, list]) => [...list].map(([dependency, { version }]) => [`${name}/${dependency}`, version])),
  );
  const allowScripts = Object.fromEntries(
    [...blocked.map((name) => [name, false] as const), ...allowed.map((name) => [name, true] as const)].sort(([a], [b]) => byName(a, b)),
  );
  const dependenciesMeta = Object.fromEntries(allowed.map((name) => [name, { built: true }]));

  const manifest = {
    name: project.artifactId,
    version: project.version,
    description: project.description,
    private: true,
    type: 'module',
    // pnpm reads its workspaces from pnpm-workspace.yaml (see `workspaceFiles`).
    ...(layout.multi && pm.name !== 'pnpm' ? { workspaces: layout.workspaces.map((w) => w.dir) } : {}),
    engines: { node: `>=${resolved.runtimeVersion}` },
    ...(pm.spec === '' ? {} : { packageManager: pm.spec }),
    scripts,
    ...(Object.keys(dependencies).length > 0 ? { dependencies } : {}),
    ...(Object.keys(devDependencies).length > 0 ? { devDependencies } : {}),
    ...(npm && overridden.length > 0 ? { overrides } : {}),
    ...(pm.name === 'yarn' && pins.size > 0 ? { resolutions } : {}),
    ...(npm && Object.keys(allowScripts).length > 0 ? { allowScripts } : {}),
    ...(pm.name === 'yarn' && allowed.length > 0 ? { dependenciesMeta } : {}),
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

/**
 * The settings of pnpm (plan 7c) in `pnpm-workspace.yaml`: `overrides` `<package>><peer>:peer` with the project's version
 * of the peer, then `<package>><dependency>` with the project's version of every pinned dependency (plan 7d4) or the version of a transitive pin (R-T793), and `allowBuilds`: `<name>: true` for the allowed builds (plan 7c3), then `<name>: false`. Empty when no
 * option needs them.
 */
function pnpmSettings(resolved: ResolvedProject): string {
  const { packages, peers, pins, blocked, allowed } = collect(resolved);
  let yaml = '';
  if (peers.size > 0) {
    yaml += '# Peer dependencies whose declared range excludes the version this project pins: the project version is used.\n';
  }
  if (pins.size > 0) {
    yaml += '# Dependencies of a package that take the version this project pins instead of their own.\n';
  }
  if (peers.size > 0 || pins.size > 0) yaml += 'overrides:\n';
  for (const [name, list] of [...peers.entries()].sort(([a], [b]) => byName(a, b))) {
    for (const peer of list) yaml += `  '${name}>${peer}:peer': ${packages.get(peer)!.version}\n`;
  }
  for (const [name, list] of [...pins.entries()].sort(([a], [b]) => byName(a, b))) {
    for (const [dependency, { version }] of list) yaml += `  '${name}>${dependency}': ${version}\n`;
  }
  if (allowed.length > 0) {
    yaml +=
      '# Dependencies whose install scripts build a native binary (true) or never run (false); pnpm fails an install on\n# a build script nobody ruled on.\nallowBuilds:\n';
  } else if (blocked.length > 0) {
    yaml += '# Dependencies whose install scripts never run (pnpm fails an install on a build script nobody ruled on).\nallowBuilds:\n';
  }
  for (const name of allowed) yaml += `  '${name}': true\n`;
  for (const name of blocked) yaml += `  '${name}': false\n`;
  return yaml;
}

/**
 * The settings of pnpm that `pnpm-workspace.yaml` carries (plan 7c), for the README: `peer overrides`, `dependency
 * overrides` (plan 7d4) and the build
 * scripts (`allowed`, `blocked` or `allowed and blocked build scripts`, plan 7c3); empty for a project of another package
 * manager or without such settings.
 */
export function pnpmSettingsSummary(resolved: ResolvedProject): string {
  if (packageManagerOf(resolved).name !== 'pnpm') return '';
  const { peers, pins, blocked, allowed } = collect(resolved);
  const builds = [...(allowed.length > 0 ? ['allowed'] : []), ...(blocked.length > 0 ? ['blocked'] : [])].join(' and ');
  return [
    ...(peers.size > 0 ? ['peer overrides'] : []),
    ...(pins.size > 0 ? ['dependency overrides'] : []),
    ...(builds === '' ? [] : [`${builds} build scripts`]),
  ].join(', ');
}

/**
 * The root files besides `package.json` (plans 7b2, 7c). A multi-module project's workspaces: a `package.json` per module
 * (`@<artifactId>/<module>`, the project's version, `exports` of `src/` for a framework module, the workspaces it imports
 * as `dependencies`); the npm packages stay in the root `package.json`, one version of each for every module, as a Maven
 * BOM, and a module finds them in the root `node_modules`. For pnpm, `pnpm-workspace.yaml` with the workspaces (multi)
 * and the settings of `pnpm-workspace.yaml` (any layout), when there is either. Empty for a single npm or Yarn project.
 */
export function workspaceFiles(resolved: ResolvedProject): { path: string; content: string }[] {
  const layout = tsLayoutOf(resolved);
  const pm = packageManagerOf(resolved);
  const settings = pm.name === 'pnpm' ? pnpmSettings(resolved) : '';
  if (!layout.multi) return settings === '' ? [] : [{ path: 'pnpm-workspace.yaml', content: settings }];
  const { version } = resolved.project;
  const spec = pm.workspaceProtocol ? 'workspace:*' : version;
  const files = layout.workspaces.map((w) => {
    const manifest = {
      name: w.packageName,
      version,
      private: true,
      type: 'module',
      ...(w.library ? { exports: { './*': './src/*' } } : {}),
      ...(w.dependencies.length > 0 ? { dependencies: Object.fromEntries(w.dependencies.map((d) => [d, spec])) } : {}),
    };
    return { path: `${w.dir}/package.json`, content: `${JSON.stringify(manifest, null, 2)}\n` };
  });
  if (pm.name === 'pnpm') {
    const packages = layout.workspaces.map((w) => `  - ${w.dir}\n`).join('');
    files.push({
      path: 'pnpm-workspace.yaml',
      content: `# The modules of this project, each a workspace package; their npm packages are in the root package.json.\npackages:\n${packages}${settings}`,
    });
  }
  return files;
}