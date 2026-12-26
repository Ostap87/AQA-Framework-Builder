/** `expect` keys a C# combo may use. */
export const CSHARP_EXPECT_KEYS: string[];
/** Problems with the `expect` block of a C# combo; empty when it is absent or valid. */
export function csharpExpectProblems(expect: unknown, choices?: Record<string, string[] | undefined>): string[];
/** The dotnet SDK of the harness: HARNESS_DOTNET, else `dotnet` on PATH. */
export function dotnetExecutable(env: Record<string, string | undefined>): string;
/**
 * `env` without telemetry, banner, first-run experience and reporter variables (RP_*, QASE_*, ALLURE_*), with Snapshooter in
 * strict mode and NUGET_PACKAGES from HARNESS_NUGET_PACKAGES when set.
 */
export function dotnetEnvironment(env: Record<string, string | undefined>): Record<string, string | undefined>;
/** The `dotnet build` arguments (`-warnaserror` always). */
export function dotnetBuildArgs(): string[];
/** The arguments of one counted `dotnet test` run. */
export function dotnetTestArgs(run: { filter?: string; resultsDir: string; settings?: string[] }): string[];
/** Why a dotnet command failed (any exit code but 0, -1 included), or undefined. */
export function dotnetExitProblem(outcome: { code?: number | null; error?: unknown }, run: string): string | undefined;
/**
 * Why the ReportPortal load check of a smoke run with RP_ENABLED=true and no RP_SERVER_URL failed, or undefined; `log` is
 * the output of that run.
 */
export function reportPortalLoadProblem(outcome: { code?: number | null; error?: unknown }, log: string, runner?: string): string | undefined;
/** Why no test of a project with ReportPortal may run: RP_* or REPORTPORTAL_* user or machine variables of Windows, or undefined. */
export function reportPortalRegistryProblem(platform?: string, query?: (key: string) => string): string | undefined;
/** The `*.junit.xml` files of a results directory, sorted; none when it is missing. */
export function junitReportsIn(dir: string, list?: (dir: string) => string[]): string[];
/** The executed tests of a run, summed over its JUnit reports (their texts); throws on a malformed report. */
export function csharpExecutedTests(reports: string[]): number;
/** The `dotnet test --filter` of the tests of one category (Smoke, Docker) for the runner of `choices`. */
export function csharpCategoryFilter(choices: Record<string, string[]> | undefined, category: string): string;
/** The categories (Docker, Cloud) the VSTestTestCaseFilter of Directory.Build.props leaves out, none without one. */
export function csharpGatedCategories(props: string): string[];
/** The target framework (`net10.0`) of Directory.Build.props, or undefined. */
export function targetFrameworkOf(props: string): string | undefined;
/** The project-relative folders (`tests/<name>`) of the test projects, sorted. */
export function testProjectDirs(
  projectDir: string,
  list?: (dir: string) => { name: string; isDirectory(): boolean }[],
): string[];
/** The `dotnet test --filter` of the full run: the Docker category left out with Testcontainers when only it is gated. */
export function csharpFullFilter(choices: Record<string, string[]> | undefined, gated: string[]): string | undefined;
/** Why the unfiltered run of a Testcontainers combo counted other than the full run. */
export function csharpUnfilteredRunProblem(counts: { executed: number; full: number }): string | undefined;
/** The `docker info` arguments that print the Docker daemon's clock. */
export const DOCKER_SYSTEM_TIME_ARGS: string[];
export const DOCKER_WAKE_ARGS: string[];
/** Unix seconds of the `docker info` SystemTime text, or undefined when it is not one. */
export function dockerSystemSeconds(text: string | undefined): number | undefined;
/** The `docker events` arguments listing the Testcontainers containers created between `since` and `until` (daemon s). */
export function testcontainersCreatedArgs(since: number, until: number): string[];
/** The Playwright browsers (firefox, webkit) the combo's browsers step asks the harness to install and run. */
export function csharpBrowserRuns(choices: Record<string, string[]> | undefined): string[];
/** The web tests drive the browser through Selenium WebDriver: Selenium itself or Atata on it (plan 10g). */
export function usesSelenium(choices: Record<string, string[]> | undefined): boolean;
/** BDD with Reqnroll (plan 10g): its Playwright hooks read the browser from BROWSER, not from the run settings. */
export function usesReqnroll(choices: Record<string, string[]> | undefined): boolean;
/** Whether the harness may download Playwright browsers (CI=true or HARNESS_PLAYWRIGHT_INSTALL=1). */
export function playwrightDownloadsAllowed(env: Record<string, string | undefined>): boolean;
/** HARNESS_PLAYWRIGHT_BROWSERS when set, else `fallback`: where the Firefox and WebKit runs find their browsers. */
export function downloadedBrowsersPath(env: Record<string, string | undefined>, fallback: string): string;
/** The `pwsh` arguments that install `browsers` with the project's playwright.ps1. */
export function playwrightInstallArgs(script: string, browsers: string[]): string[];
/** Whether the smoke tests also run with BROWSER=chrome (Selenium or Atata, Chrome chosen, main runs on another browser). */
export function seleniumChromeRun(choices: Record<string, string[]> | undefined, mainBrowser: string | undefined): boolean;
/** Whether Google Chrome is installed where Selenium Manager looks for it first (`exists`: a file check). */
export function chromeInstalled(
  platform: string,
  env: Record<string, string | undefined>,
  exists: (path: string) => boolean,
): boolean;
/** The failure-evidence check of a Reqnroll web combo (plan 10g review item 4), or undefined. */
export function reqnrollEvidenceCheck(
  choices: Record<string, string[]> | undefined,
  tfm: string,
): { filter: string; folder: string; extensions: string[]; rows: number } | undefined;
/** The feature of the evidence check: one Scenario Outline whose rows fail on purpose. */
export const EVIDENCE_CHECK_FEATURE: string;
/** Why the evidence check failed, or undefined. */
export function evidenceCheckProblem(
  check: { extensions: string[]; rows: number },
  result: { files: string[]; failed: number; attached: string[][] },
): string | undefined;
/** The secret check of a combo with Allure.Reqnroll (plan v3), or undefined. */
export function allureSecretCheck(
  choices: Record<string, string[]> | undefined,
  tfm: string,
): { filter: string; published: string; raw: string; variable: string; secrets: string[] } | undefined;
/** The feature of the secret check and its step definitions. */
export const SECRET_CHECK_FEATURE: string;
export const SECRET_CHECK_STEPS: string;
/** Why the secret check failed, or undefined. */
export function allureSecretProblem(
  check: { secrets: string[] },
  result: { files: Record<string, string>; raw: string[] },
): string | undefined;
/** The executed Reqnroll scenarios in JUnit reports (their texts). */
export function reqnrollScenarios(reports: string[]): number;
/** Why the evidence run with ALLURE_TOKEN set left the wrong files in the Allure results, or undefined. */
export function allureEvidenceProblem(check: { extensions: string[]; rows: number }, files: string[]): string | undefined;
/** The result files (`<ResultFile path=...>`) of each failed result of TRX reports (their texts). */
export function trxFailedResultFiles(trx: string[]): string[][];
/** The failed tests (failures plus errors) of JUnit reports (their texts). */
export function junitFailedTests(reports: string[]): number;
