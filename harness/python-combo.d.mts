/** `expect` keys a Python combo may use. */
export const PYTHON_EXPECT_KEYS: string[];
/** Problems with the `expect` block of a Python combo; empty when it is absent or valid. */
export function pythonExpectProblems(expect: unknown): string[];
/** The Python version of a build option (`python-314` -> `3.14`; plan 9a R-P17), or undefined. */
export function pythonVersionOf(buildOption: string | undefined): string | undefined;
/** The tests/failures/errors/skipped attributes summed over the top-level suites of a JUnit XML report; throws on a malformed one. */
export function junitCounts(xml: string): { tests: number; failures: number; errors: number; skipped: number };
/** Reported tests minus skipped ones. */
export function junitExecutedTests(counts: { tests: number; skipped: number }): number;
/** The path in HARNESS_UV (resolved), else `uv`. */
export function uvExecutable(env: Record<string, string | undefined>): string;
/** Variables that change the interpreter or virtual environment uv picks; uvEnvironment drops them. */
export const UV_INTERPRETER_VARS: string[];
/** Variables that change what uv sync installs or uv run does; uvEnvironment drops them. */
export const UV_SYNC_VARS: string[];
/** `env` with UV_PYTHON_DOWNLOADS=never and UV_MANAGED_PYTHON=1, without UV_INTERPRETER_VARS and UV_SYNC_VARS. */
export function uvEnvironment(env: Record<string, string | undefined>): Record<string, string | undefined>;
/** The `uv run` arguments of the static checks a combo's quality choices ask for. */
export function pythonCheckCommands(choices: Record<string, string[]> | undefined): string[][];
/** The `uv` arguments that run `module` with the project's `.venv` interpreter, without syncing again. */
export function uvRunModule(module: string, args?: string[]): string[];
/** The `uv` arguments of the virtual environment probe (interpreter prefix and missing `modules`, as JSON). */
export function uvVenvProbe(modules: string[]): string[];
/** Why the probe's output shows another interpreter than `venvDir` or missing modules; undefined when all is well. */
export function venvProbeProblem(stdout: string, venvDir: string, samePath?: (a: string, b: string) => boolean): string | undefined;
/** The report outputs a full pytest run must leave for the combo's reports choices (R-P12). */
export function pythonReportOutputs(
  choices: Record<string, string[]> | undefined,
): { option: string; path: string; kind: 'file' | 'directory' }[];
/** Why a report output is missing, of the wrong type, or empty after a run of `executed` tests; undefined when fine. */
export function reportOutputProblem(
  output: { option: string; path: string; kind: 'file' | 'directory' },
  found: { type: 'file' | 'directory' | 'other'; entries?: number } | undefined,
  executed: number,
): string | undefined;
/** The version `uv --version` printed, or undefined. */
export function uvVersionOf(output: string | undefined): string | undefined;
/** The uv version the catalog pins for the combo's build option variant (R-P4), or a problem. */
export function catalogUvVersion(
  catalog: { options: { id: string; step: string; versions: { label: string; packageManager?: string }[] }[] } | undefined,
  choices: Record<string, string[]>,
  pickVariant: (option: never, selected: Set<string>) => { label: string; packageManager?: string },
): { version: string; problem?: undefined } | { problem: string; version?: undefined };
/** Why the running uv (`uv --version` output) is not the catalog's `expected` version; undefined when it is. */
export function uvVersionProblem(versionOutput: string | undefined, expected: string): string | undefined;