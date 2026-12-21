/** `expect` keys a Python combo may use. */
export const PYTHON_EXPECT_KEYS: string[];
/** Problems with the `expect` block of a Python combo; empty when it is absent or valid. */
export function pythonExpectProblems(expect: unknown): string[];
/** The tags of the tagged runs in a generated pyproject.toml: its addopts `-m "not ..."` filter (plan 9b, R-P119). */
export function pythonTaggedRunsOf(text: string): string[];
/** Why `expect.docker` does not match the tags of the project (set exactly when docker is one), or undefined. */
export function pythonDockerProblem(expect: { docker?: unknown } | undefined, tags: string[]): string | undefined;
/** Why `expect[tag]` does not match the tags of the project (set exactly when `tag` is one), or undefined. */
export function pythonTagExpectProblem(expect: Record<string, unknown> | undefined, tags: string[], tag: string): string | undefined;
/** pytest arguments selecting the tests of `tags`, with `-n 0` when the pyproject.toml (`text`) starts xdist workers. */
export function pythonTaggedRunArgs(tags: string[], text: string): string[];
/** The node ids printed by `pytest --collect-only -q`. */
export function collectedNodeIds(stdout: string): string[];
/** The JUnit `classname` / `name` pytest writes for a node id. */
export function junitCaseOfNodeId(nodeId: string): { classname: string; name: string };
/** The `classname` / `name` of every `<testcase>` of a JUnit XML report. */
export function junitTestCases(xml: string): { classname: string; name: string }[];
/** Why a run's JUnit report holds tagged tests (`nodeIds`) it must leave out, or undefined (RI-9d-5). */
export function taggedLeakProblem(nodeIds: string[], xml: string, run: string): string | undefined;
export function taggedCollectionProblem(count: number, tags: string[], examples: boolean): string | undefined;
export function taggedRunCountProblem(tag: string, executed: number, examples: boolean): string | undefined;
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
export function pythonCheckCommands(choices: Record<string, string[]> | undefined, moduleDirs?: readonly string[]): string[][];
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
/** A Python package manager of plan 9b: uv (no buildtool option), Poetry or pip. */
export type PythonTool = 'uv' | 'poetry' | 'pip';
/** A command of a Python combo: the executable and its arguments. */
export type PythonCommand = { command: string; args: string[] };
/** The executables of a Python combo: uv, the uv-managed Python, the `.venv` interpreter, the pinned Poetry or pip version. */
export type PythonTools = { uv: string; python?: string; venv: string; version?: string; modules?: string[] };
/** A module of a multi project: its folder relative to the project (with `/`) and the import package its wheel holds. */
export type PythonModule = { dir: string; package: string };
/** The package manager of the buildtool option's variant (`poetry@x.y[.z]`, `pip@x.y[.z]`), uv without one, or a problem. */
export function catalogPackageManager(
  catalog: { options: { id: string; step: string; versions: { label: string; packageManager?: string }[] }[] } | undefined,
  choices: Record<string, string[]>,
  pickVariant: (option: never, selected: Set<string>) => { label: string; packageManager?: string },
): { tool: PythonTool; version?: string; problem?: undefined } | { problem: string; tool?: undefined; version?: undefined };
/** The combo's `choices` with its package manager replaced by `tool` (plan 9i, HARNESS_PYTHON_PACKAGE_MANAGER). */
export function withPythonPackageManager(
  catalog: { options: { id: string; step: string; versions: { packageManager?: string }[] }[] } | undefined,
  choices: Record<string, string[]>,
  tool: string,
): { choices: Record<string, string[]>; problem?: undefined } | { problem: string; choices?: undefined };
/** The `.venv` interpreter of `projectDir` on `platform`. */
export function venvPython(projectDir: string, platform: string): string;
/** The prefix of the Poetry variables that move its virtual environment; dropped for Poetry. */
export const POETRY_VENV_PREFIX: string;
/** The pip variables that change `pip install --group dev`; dropped for pip. */
export const PIP_INSTALL_VARS: string[];
/** `uvEnvironment(env)`, for Poetry without POETRY_VIRTUALENVS_*, for pip without PIP_INSTALL_VARS. */
export function packageManagerEnvironment(tool: PythonTool, env: Record<string, string | undefined>): Record<string, string | undefined>;
/** The `uv` arguments that run the pinned Poetry on `python` with `args`. */
export function uvPoetry(version: string, python: string, args: string[]): string[];
/** The commands that install the project's dependencies into its `.venv` with `tool`. */
export function pythonInstallCommands(tool: PythonTool, tools: PythonTools): (PythonCommand & { run: string })[];
/** The `poetry --version` or `pip --version` command; undefined for uv. */
export function packageManagerVersionCommand(tool: PythonTool, tools: PythonTools): PythonCommand | undefined;
/** The command that runs `module` with the `.venv` interpreter. */
export function pythonModuleCommand(tool: PythonTool, tools: PythonTools, module: string, args?: string[]): PythonCommand;
/** The virtual environment probe for `tool`. */
export function pythonVenvProbe(tool: PythonTool, tools: PythonTools, modules: string[]): PythonCommand;
/** The modules of a multi project from the `pyproject.toml` of each, sorted by folder, or a problem. */
export function pythonModulesOf(
  pyprojects: { dir: string; text: string }[],
): { modules: PythonModule[]; problem?: undefined } | { problem: string; modules?: undefined };
/** The `-e <dir>` folders of README.md's `pip install --no-deps` line, all of `moduleDirs` and no other. */
export function pipEditablesOf(
  readme: string,
  moduleDirs: string[],
): { dirs: string[]; problem?: undefined } | { problem: string; dirs?: undefined };
/** The probe that prints, as JSON, where each of `packages` imports from. */
export function pythonPackagesProbe(tool: PythonTool, tools: PythonTools, packages: string[]): PythonCommand;
/** Why the probe's output shows a module not installed in place from its folder in `projectDir`; undefined when all are. */
export function modulesInPlaceProblem(
  stdout: string,
  projectDir: string,
  modules: PythonModule[],
  inside?: (path: string, folder: string) => boolean,
): string | undefined;
/** Why the Poetry or pip version output is not the catalog's `expected` version; undefined when it is. */
export function packageManagerVersionProblem(tool: PythonTool, output: string | undefined, expected: string): string | undefined;
/** Why the generated pyproject.toml does not suit `tool` ([tool.poetry] package-mode = false for Poetry only). */
export function pyprojectPackageManagerProblem(tool: PythonTool, text: string): string | undefined;
