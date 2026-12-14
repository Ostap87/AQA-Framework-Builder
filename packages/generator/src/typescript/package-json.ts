/**
 * The generated project's `package.json` (plan 7a, TypeScript): built from the resolved options, never templated.
 *
 * - `name` = `project.artifactId`, `version`, `description`, `private: true`, `type: module`,
 *   `engines.node` = `>=<runtimeVersion>` (the Node.js major of the `build` option), `packageManager` = `pnpm@<version>` or
 *   `yarn@<version>` when the project is not built with npm (plan 7b, `package-manager.ts`).
 * - `scripts`: `test`, `test:smoke` (`--grep @smoke`), `typecheck`, then the `scripts` of the resolved options' version
 *   variants in resolution order (data, never option ids). Without example tests (`includeExamples: false`) `test` and
 *   `test:smoke` pass with no tests.
 * - `dependencies` / `devDependencies`: the `packages` of the resolved variants (`dev: true` → devDependencies), sorted by
 *   name, exact versions. The same name and version from two options is one entry; two versions of one name throw
 *   (`fb validate` reports it as `packageVersionConflict` first).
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
}

function collect(resolved: ResolvedProject): Collected {
  const scripts = baseScripts(resolved.project.includeExamples);
  const scriptOwner = new Map<string, string>(Object.keys(scripts).map((name) => [name, 'the generator']));
  const packages: Collected['packages'] = new Map();

  for (const { option, variant } of resolved.options) {
    for (const [name, command] of Object.entries(variant.scripts ?? {})) {
      const owner = scriptOwner.get(name);
      if (owner !== undefined) {
        throw new Error(`npm script "${name}" is defined by both ${owner} and option "${option.id}".`);
      }
      scriptOwner.set(name, `option "${option.id}"`);
      scripts[name] = command;
    }
    for (const p of variant.packages ?? []) {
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
  return { scripts, packages };
}

/** The npm scripts of the generated `package.json`, in its order (also listed in the README). */
export function packageScripts(resolved: ResolvedProject): Record<string, string> {
  return collect(resolved).scripts;
}

export function buildPackageJson(resolved: ResolvedProject): string {
  const { project } = resolved;
  const { scripts, packages } = collect(resolved);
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
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

/**
 * The files of a multi-module project's workspaces (plan 7b2): a `package.json` per module (`@<artifactId>/<module>`,
 * the project's version, `exports` of `src/` for a framework module, the workspaces it imports as `dependencies`) and,
 * for pnpm, `pnpm-workspace.yaml`. The npm packages stay in the root `package.json`, one version of each for every
 * module, as a Maven BOM; a module finds them in the root `node_modules`. Empty for a single project.
 */
export function workspaceFiles(resolved: ResolvedProject): { path: string; content: string }[] {
  const layout = tsLayoutOf(resolved);
  if (!layout.multi) return [];
  const { version } = resolved.project;
  const pm = packageManagerOf(resolved);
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
      content: `# The modules of this project, each a workspace package; their npm packages are in the root package.json.\npackages:\n${packages}`,
    });
  }
  return files;
}