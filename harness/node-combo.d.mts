/** `expect` keys a TypeScript combo may use. */
export const NODE_EXPECT_KEYS: string[];
/** Problems with the `expect` block of a TypeScript combo; empty when it is absent or valid. */
export function nodeExpectProblems(expect: unknown): string[];
/** Passed + failed + flaky tests of a Playwright JSON report; throws without stats. */
export function playwrightExecutedTests(report: unknown): number;
/** The first problem of the smoke/full counts of a TypeScript combo, or undefined. */
export function nodeCountProblem(
  expect: { smokeTestsMin?: number; smokeTestsMax?: number; fullTestsMin?: number; fullTestsMax?: number; fullRunExceedsSmoke?: boolean } | undefined,
  smoke: number,
  full: number,
): string | undefined;
/** The browser channel of the harness when PW_CHANNEL is not set. */
export function defaultBrowserChannel(platform: string): string;
export const DEMO_SUT_BASE_PORT: number;
/** The DEMO_SUT_PORT of combo `name` among `names` (every TypeScript combo). */
export function demoSutPort(name: string, names: string[]): number;
/** The npm check scripts to run: typecheck, then lint and format:check when defined. */
export function nodeCheckScripts(packageJson: unknown): string[];
