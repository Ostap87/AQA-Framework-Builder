/**
 * The package manager of a generated TypeScript project (plan 7b): npm when no resolved option names one, otherwise the
 * `packageManager` of the resolved variant (`pnpm@12.29.0`, `yarn@4.19.0`), which also becomes the `packageManager`
 * field of package.json. The commands are a property of the tool, not of a catalog option, so they live here, keyed by
 * the tool's name; the templates read them as `pm.*` and never branch on the tool.
 *
 * pnpm and Yarn are run through Corepack (it reads `packageManager` and runs exactly that version). Node.js 25 and newer
 * no longer bundle Corepack, so the CI files install it first (`pm.setup`); on Jenkins and TeamCity agents, which usually
 * run without root, an administrator enables it once (`pm.agentSetup`) and the build only checks for it.
 */
import type { ResolvedProject } from '@fb/engine';

export type PackageManagerName = 'npm' | 'pnpm' | 'yarn';

/** What the templates know about the package manager (`{{pm.run}} lint`, `{{pm.exec}} playwright test`). */
export interface PackageManager {
  name: PackageManagerName;
  /** The name as written in prose: npm, pnpm, Yarn. */
  title: string;
  /** The pinned version (`12.29.0`); empty for npm, which comes with Node.js. */
  version: string;
  /** The `packageManager` field of package.json (`pnpm@12.29.0`); empty for npm. */
  spec: string;
  /** Installs the dependencies and writes the lockfile (a developer machine). */
  install: string;
  /** Installs exactly the lockfile, failing when package.json and the lockfile disagree (CI). */
  ci: string;
  /**
   * The CI install line: `setup` first (pnpm, Yarn), then `ci` when the lockfile is committed, otherwise an install that
   * creates it.
   */
  installCi: string;
  /** `installCi` without `setup`: for an image whose earlier step ran `setup` as root (the Dockerfile). */
  installOnly: string;
  /**
   * The install line of a CI agent that runs as a user without root (Jenkins, TeamCity): nothing is installed globally;
   * for pnpm and Yarn it checks that `agentSetup` was run on the agent and says so when it was not, then installs like
   * `installCi`.
   */
  installAgent: string;
  /** What an administrator runs on such an agent once so that `installAgent` works; empty for npm. */
  agentSetup: string;
  /** Writes the lockfile without installing anything (init-git). */
  lockOnly: string;
  /** Runs a package.json script: `{{pm.run}} typecheck`. */
  run: string;
  /** Runs the `test` script. */
  test: string;
  /**
   * Checks the installed packages against the registry's advisories and fails on a high or critical one (plan 7f2: the
   * `audit` script of the dependency audit, `{{pm:audit}}` in a catalog script).
   */
  audit: string;
  /** Runs a binary of an installed package: `{{pm.exec}} playwright test`. */
  exec: string;
  /** The lockfile the package manager writes. */
  lockFile: string;
  /** Shell command that makes the package manager available on a machine with Node.js; empty for npm. */
  setup: string;
  /**
   * A workspace depends on another one with `workspace:*` (pnpm, Yarn); npm has no such protocol, so the dependency names
   * the version, which every workspace shares (plan 7b2).
   */
  workspaceProtocol: boolean;
}

const COREPACK_SETUP = 'npm install --global corepack@latest && corepack enable';
const AGENT_SETUP = 'sudo npm install --global corepack@latest && sudo corepack enable';

/** No single quotes, `$` or `%`: the line goes into a Groovy '...' string and a Kotlin raw string with TeamCity params. */
const agentCheck = (tool: string): string =>
  `command -v ${tool} >/dev/null 2>&1 || { echo "${tool} is not on the PATH: run ${AGENT_SETUP} on the agent once"; exit 1; }`;

function commands(name: PackageManagerName, version: string): PackageManager {
  const lockIf = (lockFile: string, locked: string, unlocked: string): string =>
    `if [ -f ${lockFile} ]; then ${locked}; else ${unlocked}; fi`;
  switch (name) {
    case 'npm':
      return {
        name,
        title: 'npm',
        version: '',
        spec: '',
        install: 'npm install',
        ci: 'npm ci',
        installCi: lockIf('package-lock.json', 'npm ci', 'npm install'),
        installOnly: lockIf('package-lock.json', 'npm ci', 'npm install'),
        installAgent: lockIf('package-lock.json', 'npm ci', 'npm install'),
        agentSetup: '',
        lockOnly: 'npm install --package-lock-only --ignore-scripts',
        run: 'npm run',
        test: 'npm test',
        audit: 'npm audit --audit-level=high',
        exec: 'npx',
        lockFile: 'package-lock.json',
        setup: '',
        workspaceProtocol: false,
      };
    case 'pnpm':
      return {
        name,
        title: 'pnpm',
        version,
        spec: `pnpm@${version}`,
        install: 'pnpm install',
        ci: 'pnpm install --frozen-lockfile',
        // pnpm defaults to --frozen-lockfile on a CI server, which fails before the lockfile is committed.
        installCi: `${COREPACK_SETUP} && ${lockIf('pnpm-lock.yaml', 'pnpm install --frozen-lockfile', 'pnpm install --no-frozen-lockfile')}`,
        installOnly: lockIf('pnpm-lock.yaml', 'pnpm install --frozen-lockfile', 'pnpm install --no-frozen-lockfile'),
        installAgent: `${agentCheck('pnpm')}; ${lockIf('pnpm-lock.yaml', 'pnpm install --frozen-lockfile', 'pnpm install --no-frozen-lockfile')}`,
        agentSetup: AGENT_SETUP,
        lockOnly: 'pnpm install --lockfile-only --ignore-scripts',
        run: 'pnpm run',
        test: 'pnpm test',
        audit: 'pnpm audit --audit-level high',
        exec: 'pnpm exec',
        lockFile: 'pnpm-lock.yaml',
        setup: COREPACK_SETUP,
        workspaceProtocol: true,
      };
    case 'yarn':
      return {
        name,
        title: 'Yarn',
        version,
        spec: `yarn@${version}`,
        install: 'yarn install',
        ci: 'yarn install --immutable',
        // Yarn makes installs immutable on a CI server, which fails before the lockfile is committed.
        installCi: `${COREPACK_SETUP} && ${lockIf('yarn.lock', 'yarn install --immutable', 'yarn install --no-immutable')}`,
        installOnly: lockIf('yarn.lock', 'yarn install --immutable', 'yarn install --no-immutable'),
        installAgent: `${agentCheck('yarn')}; ${lockIf('yarn.lock', 'yarn install --immutable', 'yarn install --no-immutable')}`,
        agentSetup: AGENT_SETUP,
        lockOnly: 'yarn install --mode=update-lockfile',
        run: 'yarn run',
        test: 'yarn test',
        // Yarn 4: `yarn audit` of Yarn 1 is `yarn npm audit`; --all and --recursive cover the dev and transitive packages.
        audit: 'yarn npm audit --all --recursive --severity high',
        exec: 'yarn',
        lockFile: 'yarn.lock',
        setup: COREPACK_SETUP,
        workspaceProtocol: true,
      };
  }
}

const SPEC = /^(npm|pnpm|yarn)@([0-9]+\.[0-9]+\.[0-9]+)$/;

/** The package manager of the resolved project (see the module comment); throws when two options name one. */
export function packageManagerOf(resolved: ResolvedProject): PackageManager {
  let found: { spec: string; option: string } | undefined;
  for (const { option, variant } of resolved.options) {
    if (variant.packageManager === undefined) continue;
    if (found !== undefined) {
      throw new Error(
        `Two package managers are selected: ${found.spec} (option "${found.option}") and ${variant.packageManager} (option "${option.id}").`,
      );
    }
    found = { spec: variant.packageManager, option: option.id };
  }
  if (found === undefined) return commands('npm', '');
  const match = SPEC.exec(found.spec);
  if (match === null) throw new Error(`Option "${found.option}" names an unknown package manager "${found.spec}".`);
  if (match[1] === 'npm') throw new Error(`Option "${found.option}" names npm, which needs no option (it is the default).`);
  return commands(match[1] as PackageManagerName, match[2]!);
}
