/**
 * The generated project's `package.json` (plan 7a, TypeScript): built from the resolved options, never templated.
 *
 * - `name` = `project.artifactId`, `version`, `description`, `private: true`, `type: module`,
 *   `engines.node` = `>=<runtimeVersion>` (the Node.js major of the `build` option), `packageManager` = `pnpm@<version>` or
 *   `yarn@<version>` when the project is not built with npm (plan 7b, `package-manager.ts`).
 * - `scripts`: `test`, `test:smoke` (`--grep @smoke`), `typecheck`, then the `scripts` of the resolved options' version
 *   variants in resolution order (data, never option ids). Without example tests (`includeExamples: false`) `test` and
 *   `test:smoke` pass with no tests.
 *   A script names a file of the single layout as `{{path:<path>}}`; it becomes the placed path (plan 7c), so the
 *   command also fits a multi-module project.
 * - `dependencies` / `devDependencies`: the `packages` of the resolved variants (`dev: true` → devDependencies), sorted by
 *   name, exact versions. The same name and version from two options is one entry; two versions of one name throw
 *   (`fb validate` reports it as `packageVersionConflict` first).
 * - npm only (plan 7c): `overrides` (`<package>: { <peer>: $<peer> }` for every `acceptPeers` peer, which must be a
 *   package of the project) and `allowScripts` (`<name>: false` for every `blockedScripts` name), after
 *   `devDependencies`. pnpm reads both settings from `pnpm-workspace.yaml` (`workspaceFiles`); Yarn has no peer
 *   override and runs no dependency build scripts here.
 * - Two spaces, trailing newline.
 */
import type { ResolvedProject } from '@fb/engine';
import { packageManagerOf } from './package-manager.ts';
import { tsLayoutOf } from './layout.ts';

/** The scripts every TypeScript project has, in this order. */
function baseScripts(includeExamples: boolean): Record<string, string> {
  const noTests = includeExamples ? '' : ' --pass-with-no-tests';
  return {
    test: `playwright test${noTests}`,
    'test:smoke': `playwright test --grep @smoke${noTests}`,
    typecheck: 'tsc --noEmit',
  };
}

const byName = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

interface Collected {
  scripts: Record<string, string>;
  packages: Map<string, { version: string; dev: boolean; option: string }>;
  /** package → accepted peers, in catalog order. */
  peers: Map<string, string[]>;
  /** Packages whose install scripts never run, sorted. */
  blocked: string[];
}

function collect(resolved: ResolvedProject): Collected {
  const scripts = baseScripts(resolved.project.includeExamples);
  const scriptOwner = new Map<string, string>(Object.keys(scripts).map((name) => [name, 'the generator']));
  const packages: Collected['packages'] = new Map();
  const peers: Collected['peers'] = new Map();
  const blocked = new Set<string>();
  const layout = tsLayoutOf(resolved);

  for (const { option, variant } of resolved.options) {
    for (const [name, command] of Object.entries(variant.scripts ?? {})) {
      const owner = scriptOwner.get(name);
      if (owner !== undefined) {
        throw new Error(`npm script "${name}" is defined by both ${owner} and option "${option.id}".`);
      }
      scriptOwner.set(name, `option "${option.id}"`);
      const placed = command.replace(/\{\{path:([^{}]+)\}\}/g, (_, path: string) => layout.place(path));
      const unknown = /\{\{.*?\}\}/.exec(placed);
      if (unknown !== null) {
        throw new Error(`npm script "${name}" of option "${option.id}" has an unknown placeholder: ${unknown[0]}`);
      }
      scripts[name] = placed;
    }
    for (const name of variant.blockedScripts ?? []) blocked.add(name);
    for (const p of variant.packages ?? []) {
      if (p.acceptPeers !== undefined) {
        const list = peers.get(p.name) ?? [];
        for (const peer of p.acceptPeers) if (!list.includes(peer)) list.push(peer);
        peers.set(p.name, list);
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
  return { scripts, packages, peers, blocked: [...blocked].sort(byName) };
}

/** The npm scripts of the generated `package.json`, in its order (also listed in the README). */
export function packageScripts(resolved: ResolvedProject): Record<string, string> {
  return collect(resolved).scripts;
}

export function buildPackageJson(resolved: ResolvedProject): string {
  const { project } = resolved;
  const { scripts, packages, peers, blocked } = collect(resolved);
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
  const overrides = Object.fromEntries(
    [...peers.entries()]
      .sort(([a], [b]) => byName(a, b))
      .map(([name, list]) => [name, Object.fromEntries(list.map((peer) => [peer, `$${peer}`]))]),
  );
  const allowScripts = Object.fromEntries(blocked.map((name) => [name, false]));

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
    ...(npm && peers.size > 0 ? { overrides } : {}),
    ...(npm && blocked.length > 0 ? { allowScripts } : {}),
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

/**
 * The settings of pnpm (plan 7c) in `pnpm-workspace.yaml`: `overrides` `<package>><peer>:peer` with the project's version
 * of the peer, and `allowBuilds` `<name>: false`. Empty when no option needs them.
 */
function pnpmSettings(resolved: ResolvedProject): string {
  const { packages, peers, blocked } = collect(resolved);
  let yaml = '';
  if (peers.size > 0) {
    yaml += '# Peer dependencies whose declared range excludes the version this project pins: the project version is used.\noverrides:\n';
    for (const [name, list] of [...peers.entries()].sort(([a], [b]) => byName(a, b))) {
      for (const peer of list) yaml += `  '${name}>${peer}:peer': ${packages.get(peer)!.version}\n`;
    }
  }
  if (blocked.length > 0) {
    yaml += '# Dependencies whose install scripts never run (pnpm fails an install on a build script nobody ruled on).\nallowBuilds:\n';
    for (const name of blocked) yaml += `  '${name}': false\n`;
  }
  return yaml;
}

/**
 * The settings of pnpm that `pnpm-workspace.yaml` carries (plan 7c), for the README: `peer overrides`, `blocked build
 * scripts` or both; empty for a project of another package manager or without such settings.
 */
export function pnpmSettingsSummary(resolved: ResolvedProject): string {
  if (packageManagerOf(resolved).name !== 'pnpm') return '';
  const { peers, blocked } = collect(resolved);
  return [...(peers.size > 0 ? ['peer overrides'] : []), ...(blocked.length > 0 ? ['blocked build scripts'] : [])].join(', ');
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