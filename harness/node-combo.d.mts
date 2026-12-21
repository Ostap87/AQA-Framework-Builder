/** `expect` keys a TypeScript combo may use. */
export const NODE_EXPECT_KEYS: string[];
/** Problems with the `expect` block of a TypeScript combo; empty when it is absent or valid. */
export function nodeExpectProblems(expect: unknown): string[];
/** Passed + failed + flaky tests of a Playwright JSON report; throws without stats. */
export function playwrightExecutedTests(report: unknown): number;
/** Tests of a Playwright JSON report tagged `tag` (with or without its @), whatever their status, skipped ones too; throws without `suites`. */
export function playwrightTaggedTests(report: unknown, tag: string): number;
/** The first problem of the smoke/full counts of a TypeScript combo, or undefined. */
export function nodeCountProblem(
  expect: { smokeTestsMin?: number; smokeTestsMax?: number; fullTestsMin?: number; fullTestsMax?: number; fullRunExceedsSmoke?: boolean; docker?: boolean } | undefined,
  smoke: number,
  full: number,
): string | undefined;
/** The browser channel of the harness when PW_CHANNEL is not set. */
export function defaultBrowserChannel(platform: string): string;
export const DEMO_SUT_BASE_PORT: number;
/** The DEMO_SUT_PORT of combo `name` among `names` (every TypeScript combo). */
export function demoSutPort(name: string, names: string[]): number;
/** The tags of the `test:<tag>` scripts that run only @<tag> tests, without smoke and docker (plan 7f2); sorted. */
export function nodeTaggedRuns(packageJson: { scripts?: Record<string, string> }): string[];
/** The first problem of `expect.taggedRuns` and `expect.scripts` against a generated package.json, or undefined. */
export function nodeRunsProblem(
  expect: { taggedRuns?: Record<string, number>; scripts?: string[] } | undefined,
  packageJson: { scripts?: Record<string, string> },
): string | undefined;
/** The npm check scripts to run: typecheck, then lint and format:check when defined. */
export function nodeCheckScripts(packageJson: unknown): string[];
/** The Node.js major of a build option (`node-24` -> 24), or undefined. */
export function nodeMajorOf(buildOption: string | undefined): number | undefined;
/** `HARNESS_NODE_<major>`: the directory of that Node.js binary. */
export function nodeHomeVar(major: number): string;
/** How the harness runs the package manager of a generated package.json. */
export function harnessPackageManager(packageJson: unknown): {
  name: 'npm' | 'pnpm' | 'yarn';
  corepack: boolean;
  install: string[];
  /** A file created empty before the install when missing, so the project is its own root (Yarn: yarn.lock). */
  projectRootFile?: string;
  run: (script: string, extra?: string[]) => string[];
  exec: (args: string[]) => string[];
};
/** The browsers the harness downloads with `playwright install` (firefox, webkit). */
export function harnessBrowserDownloads(choices: Record<string, string[]> | undefined): string[];
/** The test runner of a generated package.json, from its test script (plan 7g); throws for an unknown one. */
export function nodeTestRunner(packageJson: unknown): 'playwright' | 'vitest' | 'jest';
/** The arguments (and environment) that make `runner` write its JSON report to `reportPath`. */
export function nodeReportArguments(
  runner: 'playwright' | 'vitest' | 'jest',
  reportPath: string,
): { args: string[]; env: Record<string, string> };
/** Executed tests of a Jest-format report (Vitest and Jest): passed + failed. */
export function jestFormatExecutedTests(report: unknown): number;
/** Executed tests of a Jest-format report with `tag` (Vitest tags, or `@tag` in the full title). */
export function jestFormatTaggedExecuted(report: unknown, tag: string): number;
/** The folder of the Gatling simulations, from a `perf:gatling` script `node <folder>/run.ts` (review F3), or undefined. */
export function gatlingSourcesFolder(packageJson: unknown): string | undefined;
/** The `node -e` program of the Gatling dry build (review F3): arguments `<sources folder> <output folder>`. */
export const GATLING_DRY_BUILD: string;
/** `produce` run once and shared, except that a failure (undefined) is retried once by the next call. */
export function retryingOnce<A extends unknown[], T>(
  produce: (...args: A) => Promise<T | undefined>,
): (...args: A) => Promise<T | undefined>;
