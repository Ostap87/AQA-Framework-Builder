#!/usr/bin/env node
// Generates a project for each combo in harness/combos and runs its smoke suite with the Maven Wrapper, or with the
// Gradle Wrapper when the combo chooses `buildtool: gradle` (plan 6a): the same goals, translated by `gradleArgs` as in
// the generated README (`test -Psmoke -Denv=dev` stays, `verify -DskipTests` becomes `check -x test`). Neither tool runs
// offline: the first run downloads the dependencies (Maven to ~/.m2, Gradle to ~/.gradle, both cached by the CI).
//
// Usage: node harness/run-harness.mjs [comboName...]   (no names: every combo)
//
// - Output goes to harness/.out/<combo>/ (deleted first); Maven output to harness/.out/<combo>.log. HARNESS_OUT_DIR
//   moves it elsewhere, e.g. to a short path on Windows, where a deep module directory of a long combo name can
//   exceed the 260-character limit for a process working directory (Surefire fails to fork).
// - The JDK must match the combo's build option (java-17 -> 17). The current JDK (JAVA_HOME, else `java`
//   on PATH) is used when it matches; otherwise JAVA_HOME_<N>_X64 (set by actions/setup-java); otherwise SKIP.
// - Extra Maven arguments: MAVEN_ARGS, honoured natively by Maven 3.9+ (the wrapper passes the environment on). Gradle
//   does not read it; GRADLE_OPTS / the Gradle user home's gradle.properties configure a Gradle run instead.
// - Exit code 1 if any combo FAILs. With HARNESS_REQUIRE_ALL=1 (set in CI) a combo that would SKIP FAILs instead. The
//   harness exits at the latest 30 s after the summary, even if a process it started is still running (R-P669).
// - Time limit per combo (plan 9i, R-P642): HARNESS_COMBO_TIMEOUT_MINUTES (default 30; 0 or off: none). A combo still
//   running then has the process tree of its commands killed and FAILs with "timeout"; the next combo runs. Its container
//   and image are still removed (R-P660). A synchronous probe (version checks, git, test collection) cannot be
//   interrupted, so each has a limit of its own (5 min, then killed: the combo FAILs) and none starts once the combo is
//   out of time (R-P667).
// - Time limit per command (W5, harness/command-limit.mjs): HARNESS_COMMAND_TIMEOUT_MINUTES (default: half of the combo
//   limit; 0 or off: none). A command still running then is stopped and the combo FAILs. Its processes, a thread dump of
//   every JVM among them and the stacks of its Python and Node.js processes (harness/hang-evidence.mjs) are in
//   <out>/<combo>.threads.log; so are those of a combo that ran out of time. The start and end of every command are in
//   the combo log. Gradle daemons register in <out>/.gradle-daemons, so the harness finds its own and never touches the user's.
// - Retry (W5, harness/attempts.mjs): a combo that FAILs runs once more (HARNESS_RETRIES=0: never; at most 5 combos per
//   run). Passed then: FLAKY, which is no PASS and does not fail the run; failed again: FAIL. The log of the first attempt
//   is <out>/<combo>.attempt-1.log. A combo that a time limit stopped is not retried.
// - Writes <out>/results.json after every combo: the result, note and seconds of each attempt, and the totals.
// - Shard (plan 9i, R-P642): HARNESS_SHARD=k/n (1 <= k <= n) runs only shard k of n: the combo list (the names given,
//   duplicates dropped, or every combo) is sorted and combo i goes to shard (i mod n) + 1. A full CI run splits the Ubuntu
//   and the Windows job in three this way (R-P671, Z3-10). A shard with no combo prints a note and exits 0, or FAILs (exit code 1)
//   with HARNESS_REQUIRE_ALL=1; an empty combo list always FAILs (R-P668).
// - Combo list (Z3-10): the names given as arguments; without arguments the names in HARNESS_COMBOS (separated by
//   whitespace; unset or empty: every combo). An unknown name FAILs either way.
// - An invalid HARNESS_COMBO_TIMEOUT_MINUTES or HARNESS_SHARD stops the harness before it runs anything, with a one-line
//   error and exit code 2 (R-P662).
// - Optional `expect` block in a combo (harness-only; removed from the selection before generating):
//     { "smokeTestsMin": n, "smokeTestsMax": n, "fullRunExceedsSmoke": true, "docker": true, "defaultEnvSmoke": true,
//       "verify": true, "mobile": true, "qatSimulators": n, "protocolTests": n, "a11y": true, "visual": true, "perf": true,
//       "security": true, "cloud": true, "container": true, "gitHook": true, "tutorial": true }
//   The smoke run of every combo must execute at least one test (Surefire XML reports of every module; skipped
//   tests do not count); with `expect`, at least `smokeTestsMin` and at most `smokeTestsMax`. With `fullRunExceedsSmoke`, a second run without a
//   profile (`test -Denv=dev`) must pass and execute more tests than the smoke run.
//   With `defaultEnvSmoke`, a further smoke run without `-Denv` (the documented default environment) must pass and execute
//   as many tests as the smoke run with it.
//   With `docker` (Testcontainers tests tagged docker), the default run must not run any container test, and with
//   HARNESS_DOCKER=1 (needs a Docker daemon; CI sets it on Linux only) a further run `test -Pdocker -Denv=dev` must pass
//   and execute at least one test (skipped tests do not count). Without HARNESS_DOCKER it prints that the docker run was skipped.
//   With `mobile` (Appium device tests tagged mobile, plan 3g), neither the smoke run nor the default run may run a device
//   test (*DeviceTest), and a further run `test -Pmobile -Denv=dev` must pass, report at least one device test and execute
//   none: without APPIUM_URL every device test is skipped, so no emulator or Appium server is needed.
//   With `qatSimulators` (hardware/QAT procedures, plan 3h), the smoke run must have run at least that many distinct
//   *SimulatorTest classes: each drives a protocol client against its in-process simulator, so no hardware is needed.
//   With `protocolTests` (other protocols, plan 3i), the smoke run must have run exactly that many distinct *ProtocolTest
//   classes: GraphQL and SOAP against the local API stubs, gRPC, WebSocket and the brokers' clients in process.
//   Non-functional checks (plan 3j), each a further run of its Maven profile that must pass:
//   with `a11y`, `test -Pa11y -Denv=dev` must execute at least one *AccessibilityTest (axe-core against the demo pages);
//   with `visual`, `test -Pvisual -Dvisual.update=true -Denv=dev` writes the baselines and `test -Pvisual -Denv=dev` then
//   compares against them, each executing at least one *VisualTest; with `perf`, `verify -Pperf -Dperf.seconds=3 -Denv=dev`
//   runs the Gatling simulations against the demo app and must leave an HTML report (target/gatling/*/index.html); with
//   `security`, `verify -Psecurity -Ddependency-check.skip=true -Denv=dev` (Dependency-Check needs the NVD download, hours
//   without an API key) must pass, and with HARNESS_DOCKER=1 execute at least one test when the project has a *SecurityTest
//   (ZAP in Docker; Dependency-Check alone has none); without Docker the ZAP test is skipped.
//   Infrastructure (plan 3k): with `cloud` (tests tagged cloud: browser farms, identity providers, AWS), neither the smoke run
//   nor the default run may run a *CloudTest, and a further run `test -Pcloud -Denv=dev` must pass, report at least one
//   *CloudTest and execute none: without credentials every cloud test is skipped. With `container` (Docker or Podman files)
//   and HARNESS_DOCKER=1, `docker compose config -q` must accept the compose file, `docker build` must build the image and
//   `docker run --rm` of it must pass (the smoke tests inside the container); the image is removed afterwards. Without
//   HARNESS_DOCKER it prints that the container check was skipped.
//   With `verify` (code quality tools chosen), a further run `verify -DskipTests -Denv=dev` must pass: every code check bound to
//   the verify phase (Spotless, Checkstyle, PMD, SpotBugs) runs on the generated code and fails the combo on a finding.
//   With `gitHook` (the gitleaks option, plan 5a), the generated init-git script (`init-git.ps1` on Windows, `init-git.sh`
//   elsewhere) must create the first commit with core.hooksPath set to .githooks and .githooks/pre-commit recorded as
//   executable; with HARNESS_GITLEAKS set, the hook scans that first commit and must then stop a commit of a fake AWS key.
//   Git runs without the user's global and system configuration for this check.
//   With `tutorial` (learning mode, plan 5d), after the other runs: the tutorial's own "run only this test class" command
//   (`-Dtest=MyFirstTest`, with `-pl ... -am` in a multi-module project) must pass and execute exactly one test; then every
//   exercise solution of TUTORIAL.md (`// File:` / `# File:` blocks, see harness/tutorial.mjs) is written into the
//   project, never over an existing file, and a further smoke run must pass and execute exactly one test more per
//   solution test class or feature file. With `verify`, the verify run then covers the solutions as well.
// - Secret scan (plan 5a): with HARNESS_GITLEAKS set to a gitleaks binary (named gitleaks / gitleaks.exe; CI downloads the
//   pinned release), `gitleaks dir` scans every generated project before Maven runs, with the project's .gitleaks.toml when
//   it has one, and a finding fails the combo. Without HARNESS_GITLEAKS it prints once that the scan was skipped (no SKIP).
// - Writes <out>/timings.json: the duration of the first smoke run of every passed combo (plan 3f2, approximate build time;
//   `node harness/build-times.mjs` turns it into catalog/java/build-time.json).
// - One run at a time per machine (harness/lock.mjs): before the first combo the harness takes the lock file
//   <os temp dir>/aqa-framework-builder-harness.lock, shared by every clone, and a second run waits (polling every 30 s,
//   printing who holds it) until the first one ends. A lock whose process is gone, that was taken before the last boot or
//   that is older than HARNESS_LOCK_MAX_HOURS (default 12) is stale and taken over. HARNESS_LOCK=<path> moves the lock
//   file; HARNESS_LOCK=off (or 0) skips it.
// - TypeScript combos (`"language": "typescript"`, files ts-*.json; plan 7a R-T13) run in `runNodeCombo` instead: the same
//   generation, then `npm install --no-audit --no-fund`, `npm run typecheck` (and `lint` / `format:check` when the generated
//   package.json has them), `npm run test:smoke` and `npm test` (each with `--reporter=list,json`: the executed tests are
//   counted from Playwright's JSON report, passed + failed + flaky), and a last `npm test` with the project's own reporters
//   (HTML, JUnit, Allure, Monocart as chosen), which must pass. Environment: ENV=dev, PW_CHANNEL from the environment
//   (unset: msedge on Windows, chrome elsewhere), DEMO_SUT_PORT per combo (see harness/node-combo.mjs), so two combos
//   never share a demo server. `expect` keys: smokeTestsMin/Max, fullTestsMin/Max, fullRunExceedsSmoke; `smokeTestsMax: 0`
//   allows a project without examples (the npm scripts carry --pass-with-no-tests). Plan 7i2: a passed TypeScript combo
//   is written to timings.json under `typescript` (package manager, install and first smoke-run seconds), which
//   `node harness/build-times.mjs --language typescript` turns into catalog/typescript/build-time.json.
//   Plan 7c3: `docker` must be set exactly when the generated package.json has a test:docker script (Testcontainers tests
//   tagged @docker). Then the smoke and full reports must hold no @docker test, not even a skipped one, and with
//   HARNESS_DOCKER=1 a further `test:docker` run (counted like the others) must pass and execute at least one test (plan
//   7d: none in a project without examples, whose scripts pass with no tests); without HARNESS_DOCKER it prints that the
//   docker run was skipped.
//   Plan 7f1d1: `gitHook` must be set exactly when the project has .githooks/pre-commit (the gitleaks option); then, after
//   the test runs, the generated init-git script is checked as for Java (see `gitHook` above).
//   Plan 7f1d2: `husky` must be set exactly when the project has .husky/pre-commit (the Husky + lint-staged option); then
//   init-git must leave core.hooksPath at .husky/_, and a commit of an unformatted harness-format.json through the hook
//   must pass and store the file formatted when lint-staged runs Prettier or Biome (with the gitleaks hook as well, the
//   fake key commit must still be stopped). The `knip` script runs with the static checks when the project has it.
//   Plan 7f2: every other `test:<tag>` script (test:a11y, test:visual) needs its exact count in `expect.taggedRuns`; each
//   runs once with --update-snapshots=all (recording the screenshot baselines), then counted. With
//   HARNESS_NONFUNCTIONAL=1 the scripts of `expect.scripts` (perf:k6, lighthouse, security:zap, audit, …) must pass too;
//   without it the harness prints that they were skipped. Review F3: unless that run covers perf:gatling, a project with
//   a `perf:gatling` script (`node <folder>/run.ts`) gets a Gatling dry build: the project's own @gatling.io/cli finds
//   the `*.gatling.ts` simulations of <folder> and bundles them with esbuild into <out>/<name>.gatling-dry/, as `gatling
//   build` does but without downloading the Gatling bundle; no simulation, an esbuild error or a missing export fails.
//   Plan 7h: likewise `cloud` must be set exactly when package.json has a test:cloud script (tests tagged @cloud: browser
//   farms, identity providers, AWS); the smoke and full reports must hold no @cloud test, and a further `test:cloud` run
//   must pass, list at least one @cloud test (none without examples) and execute none: without credentials every cloud
//   test is skipped. `container` must be set exactly when the project has a Dockerfile; with HARNESS_DOCKER=1
//   `docker compose config -q` (when there is a compose.yaml), `docker build` and `docker run --rm` of the image (the
//   smoke tests inside the container) must pass, and the image is removed afterwards.
//   Plan 7b: every TypeScript combo runs on the Node.js major of its build option (node-22 / node-24 / node-26): `node`
//   from PATH when it has that major, else the directory in HARNESS_NODE_<major> (CI sets HARNESS_NODE_22 and
//   HARNESS_NODE_26), else the version `fnm` has installed (`fnm install <major>`); that directory goes first on PATH for
//   every command of the combo. Without it the combo SKIPs (FAILs with HARNESS_REQUIRE_ALL=1). The package manager comes
//   from the generated package.json: npm as above; pnpm (`install --no-frozen-lockfile`) and Yarn (`install --no-immutable`)
//   through Corepack, which the harness installs once per run (corepack@latest into <out>/.corepack, because Node.js 25+
//   no longer bundles it; a failed install is tried once more by the next combo, R-P670) and runs with the combo's Node.js. With Firefox or WebKit chosen in the browsers step, the
//   harness downloads those Playwright browsers after the install (`playwright install firefox webkit`, without
//   --with-deps: CI installs the system libraries); Chrome and Edge use the installed channels.
//   Plan 7g: the runner comes from the generated test script (harness/node-combo.mjs `nodeTestRunner`): Playwright Test
//   as above; Vitest (`--reporter=default --reporter=json --outputFile.json=<report>`) and Jest (`--json
//   --outputFile=<report>`) write a Jest-format report, in which executed = passed + failed. Vitest and Jest report the
//   tests a tag filter leaves out as skipped, so for them the docker check counts executed @docker tests only. BROWSER
//   (the browser of the WebDriver engines) follows PW_CHANNEL (msedge: edge, else chrome) unless it is set.
// - Python combos (`"language": "python"`, files py-*.json; plan 9a R-P16) run in `runPythonCombo`: a check that the
//   running uv (`uv --version`) is the one the catalog pins (the `packageManager` `uv@x.y.z` of the build option's
//   variant in catalog/python, R-P4; a mismatch FAILs), the same generation (and secret scan), a check that the generated .python-version holds the build option's version (python-314 ->
//   3.14), then `uv sync`. Every later command runs the project's `.venv` interpreter without syncing again:
//   `uv run --no-sync python -P -m <module>`, after a probe that the interpreter is the `.venv`'s and that pytest (and
//   ruff, mypy when chosen) are installed in it, so a tool missing from the venv FAILs instead of a copy on PATH
//   running. Then the static checks of the quality choices (`ruff check .` and `ruff format --check .` with ruff,
//   `mypy` with mypy), `pytest -m smoke` and `pytest`, each with `--junitxml=<out>/<combo>.<run>.xml` (it wins over the
//   project's own --junitxml in addopts). The executed tests are counted from that JUnit XML: `tests` minus `skipped` of
//   the top-level suites (deselected tests are not in it; failures and errors already fail the run). After the full
//   run, the reports the combo's options promise (R-P12) must exist: `reports/report.html` with pytest-html, an
//   `allure-results` directory with allure-pytest, not empty unless the full run executed no test (both cleared before
//   the full run). uv is the binary in HARNESS_UV,
//   else `uv` on PATH; every uv command runs with UV_PYTHON_DOWNLOADS=never and UV_MANAGED_PYTHON=1, and without the
//   variables that change the interpreter (UV_PYTHON, UV_PYTHON_PREFERENCE, VIRTUAL_ENV, Conda, PYTHONHOME, ...) or the
//   sync (UV_NO_DEV, UV_FROZEN, UV_NO_SYNC, UV_OFFLINE, ...; see python-combo.mjs), so the Python is a uv-managed one of
//   .python-version and never one from PATH; UV_PYTHON_INSTALL_DIR, UV_CACHE_DIR and the index settings are kept.
//   Without uv, or without a uv-managed Python of the combo's version (`uv python find`; install it with
//   `uv python install 3.12 3.13 3.14 3.15`), the combo SKIPs (FAILs with HARNESS_REQUIRE_ALL=1). Environment: ENV=dev,
//   PW_CHANNEL as for TypeScript combos (the generated conftest starts the demo app on an ephemeral port, R-P9), and
//   PLAYWRIGHT_BROWSERS_PATH=<out>/<combo>.browsers, an empty directory removed after the run: no downloaded browser can
//   stand in for the PW_CHANNEL one. With Firefox or WebKit chosen in the browsers step (plan 9b), the harness downloads
//   those browsers into it after the probe (`python -m playwright install firefox webkit` with the project's interpreter,
//   without --with-deps, as for TypeScript combos).
//   With an option of the buildtool step (plan 9b) the package manager is the `packageManager` of its catalog variant
//   (`poetry@x.y[.z]`, `pip@x.y[.z]`) instead of uv, and the generated pyproject.toml must suit it (Poetry: [tool.poetry]
//   package-mode = false; uv, pip: no [tool.poetry]). Poetry is never installed: uv runs the pinned one
//   on the combo's Python (`uv tool run --python <uv-managed Python> --from poetry==x.y.z poetry`): `poetry env use <uv-managed Python>`, `poetry sync` (poetry.toml keeps
//   the environment in .venv). pip: `<uv-managed Python> -m venv .venv`, `.venv` python `-m pip install pip==x.y.z`,
//   then `-m pip install --group dev`. The `poetry --version` or `pip --version` must show the catalog's pin (PEP 440:
//   27.0 is 27.0.0); the probe, the checks and both pytest runs then use the `.venv` interpreter directly
//   (`python -P -m <module>`).
//   A multi project (plan 9b, stream G): its modules are the folders below the root with a pyproject.toml (outside
//   hidden folders), each with the import package of its `[tool.hatch.build.targets.wheel] packages`. uv and Poetry
//   install them from the root pyproject.toml (the workspace, the path dependencies); pip installs them after the dev
//   group with `pip install --no-deps -e <folder> ...`, in the order of README.md's Quick start, which must name every
//   module (a module left out fails the combo). After the venv probe every module's package must import from its own
//   folder (installed in place, editable), not from a copy in .venv.
//   POETRY_VIRTUALENVS_* (Poetry) and the pip variables that change the install (PIP_TARGET, PIP_NO_DEPS, ...; see
//   python-combo.mjs) are dropped as well.
//   `expect` keys: smokeTestsMin/Max, fullTestsMin/Max, fullRunExceedsSmoke, docker, a11y; `smokeTestsMax: 0` allows a project
//   without examples (its conftest turns pytest's "no tests collected" exit status 5 into 0, R-P11). Tagged runs (plan
//   9b, R-P119): the tags of the addopts filter `-m "not (...)"` are collected (`pytest --co -q -m <tags>`, at least one
//   test with examples), and none of those tests may be in the JUnit report of the smoke or the full run. `docker` must
//   be set exactly when docker is one of the tags; with HARNESS_DOCKER=1 a third run `pytest -m docker` (`-n 0` with
//   pytest-xdist) must then execute at least one test (none without examples). `a11y` (plan 9h, L1) likewise must be set
//   exactly when a11y is one of the tags; a run `pytest -m a11y` must then execute at least one test (none without
//   examples): axe-core against the demo pages, in the browser of the other runs. Plan 9i (N4): a passed Python combo is
//   written to timings.json under `python` (package manager, seconds of the install commands, from `uv sync` /
//   `poetry env use` / `python -m venv` to the last install, and of the first smoke run), which
//   `node harness/build-times.mjs --language python` turns into catalog/python/build-time.json. With
//   HARNESS_PYTHON_PACKAGE_MANAGER=uv|poetry|pip every Python combo runs with that package manager instead of its own
//   (uv: no buildtool option; Poetry, pip: the buildtool option that pins it), so one combo can be timed with each.
// - C# combos (`"language": "csharp"`, files cs-*.json; plan 10a, section 5.3) run in `runCsharpCombo`: the same
//   generation (and secret scan), then the .NET SDK of HARNESS_DOTNET (else `dotnet` on PATH; without one the combo SKIPs,
//   FAILs with HARNESS_REQUIRE_ALL=1) runs `dotnet restore` (NUGET_PACKAGES from HARNESS_NUGET_PACKAGES when set), the
//   licence audit of every resolved package of each test project (harness/nuget-licence-audit.mjs: SPDX expressions of
//   the allow-list, licence files only with a known text hash, a denied id FAILs), `dotnet build --no-restore
//   -warnaserror`, `dotnet format --verify-no-changes`, a smoke run (`dotnet test --no-build --filter Category=Smoke`)
//   and a full run, each with the JUnit logger into <out>/<combo>.<run>/. The executed tests are counted from those
//   reports (an empty `<testsuites />` counts 0); any non-zero exit code (-1 included) FAILs, and so does a smoke run of 0
//   tests unless `smokeTestsMax: 0` allows it (a project without examples). With Allure chosen, the full run must leave
//   allure-results when it executed tests. With ReportPortal chosen, a smoke run with RP_ENABLED=true and no
//   RP_SERVER_URL must fail with exit code 1 or -1 and the missing Server:Url in its log (the extension loaded; plan
//   10e, R-C304).
//   Environment: ENV=dev, PW_CHANNEL as for TypeScript combos (Playwright's chromium with that channel), no RP_*, REPORTPORTAL_*,
//   QASE_* or ALLURE_* variable of the shell, SNAPSHOOTER_STRICT_MODE=true.
//   Firefox and WebKit of the browsers step run a further smoke run each, after the project's `playwright.ps1 install`
//   (pwsh; into HARNESS_PLAYWRIGHT_BROWSERS when set), only on CI (CI=true) or with HARNESS_PLAYWRIGHT_INSTALL=1; a
//   workstation prints that they were skipped. `container` must be set exactly when the project has a Dockerfile; with
//   HARNESS_DOCKER=1 the compose file and the image are checked as for TypeScript combos. `expect` keys: smokeTestsMin/Max,
//   fullTestsMin/Max, fullRunExceedsSmoke, container, docker.
//   Plan 10b: the smoke filter is TestCategory=Smoke with MSTest; with `multi` the licence audit covers every test project,
//   the runs of the solution count the tests of all of them and their allure-results together, and the browser runs use the
//   test project that has `playwright.ps1`. Selenium combos run with BROWSER (DriverFactory) from PW_CHANNEL (msedge: edge,
//   else chrome) unless BROWSER is set; their Firefox smoke run (BROWSER=firefox, Selenium Manager downloads the browser
//   when it is missing) follows the download rule above.
//   Review 10g (R-C187, R-C191): a Reqnroll web combo with the examples then runs the evidence check: the harness adds
//   Features/HarnessEvidenceCheck.feature (tag EvidenceCheck, two Scenario Outline rows that fail on purpose), rebuilds,
//   runs only that tag (both rows must fail), checks that each row kept its own screenshot and trace or page source and
//   that the TRX report holds them as result files, then removes the feature and rebuilds. A Selenium or Atata combo
//   with Chrome in the browsers step runs its smoke tests once more with BROWSER=chrome when Chrome is installed (else
//   under the download rule above).
//   Plan v3 (R-C375..R-C377): with Allure.Reqnroll the full run must leave one Allure result per scenario, and the secret
//   check adds Features/HarnessSecretCheck.feature with its step definitions (tag SecretCheck, one row that fails on
//   purpose), runs only that tag and searches allure-results for the secrets of its table, doc string, example, error
//   and environment variable; both files are removed and the project is rebuilt. The evidence check runs with
//   ALLURE_TOKEN set: the Allure results must hold the screenshots (with Selenium also the page sources) and no trace.
//   Plan 10h: Directory.Build.props leaves the Docker and Cloud categories out of a run without filter, so the smoke and full
//   runs never start a container or reach a paid service. `docker` must be set exactly when it leaves Docker out; with
//   HARNESS_DOCKER=1 a further run (filter Category=Docker, TestCategory with MSTest, REQUIRE_DOCKER=1) must pass and execute
//   exactly `dockerTests` tests when `expect` has it, else at least one; without HARNESS_DOCKER it prints that the docker run
//   was skipped. The Cloud tests never run in the harness.
//   Plan 10d: with Testcontainers in the db step the full run names the filter of the generated CI (csharpFullFilter), and an
//   unfiltered run (plain `dotnet test`) must pass with the full run's tests; with HARNESS_DOCKER=1 docker events must then
//   list no Testcontainers container created since the smoke run (in the clock of the Docker daemon, R-C270).
import { spawn } from 'node:child_process';
import {
  appendFileSync, closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve as resolvePath } from 'node:path';
import { availableParallelism } from 'node:os';
import { comboRetries, combineAttempts, countResults, reportToGitHub, retryBudget, withCommandTimeouts, writeResults } from './attempts.mjs';
import { readCombo } from './combo.mjs';
import { commandLine, endLine, installHooks, redact, stackEnvironment, stackTime, startLine, writeLogLine } from './hang-evidence.mjs';
import { commandTimeoutMinutes, gradleEnvironment, markedEnvironment, stopCommand, waitForCommand } from './command-limit.mjs';
import {
  csharpBrowserRuns, csharpCategoryFilter, csharpExecutedTests, csharpExpectProblems, csharpFullFilter, csharpGatedCategories, csharpSmokeFilter, csharpUnfilteredRunProblem, seleniumBrowser, usesReqnroll, usesSelenium, dotnetBuildArgs, dotnetEnvironment, dotnetExecutable, dotnetExitProblem, dotnetTestArgs,
  DOCKER_SYSTEM_TIME_ARGS, DOCKER_WAKE_ARGS, dockerSystemSeconds, testcontainersCreatedArgs,
  downloadedBrowsersPath, junitReportsIn, playwrightDownloadsAllowed, playwrightInstallArgs, reportPortalLoadProblem, reportPortalRegistryProblem, targetFrameworkOf, testProjectDirs,
  allureEvidenceProblem, allureSecretCheck, allureSecretProblem, chromeInstalled, EVIDENCE_CHECK_FEATURE, evidenceCheckProblem, junitFailedTests, reqnrollEvidenceCheck, reqnrollScenarios, SECRET_CHECK_FEATURE,
  SECRET_CHECK_STEPS, seleniumChromeRun, trxFailedResultFiles,
} from './csharp-combo.mjs';
import { acquireLock, lockPath } from './lock.mjs';
import {
  defaultBrowserChannel, demoSutPort, GATLING_DRY_BUILD, gatlingSourcesFolder, harnessBrowserDownloads, harnessPackageManager, jestFormatExecutedTests,
  jestFormatTaggedExecuted, nodeCheckScripts, nodeCountProblem, nodeExpectProblems, nodeHomeVar, nodeMajorOf,
  nodeReportArguments, nodeRunsProblem, nodeTaggedRuns, nodeTestRunner, playwrightExecutedTests, playwrightTaggedTests,
  retryingOnce,
} from './node-combo.mjs';
import {
  catalogPackageManager, catalogUvVersion, collectedNodeIds, junitCounts, junitExecutedTests, packageManagerEnvironment,
  packageManagerVersionCommand, packageManagerVersionProblem, pyprojectPackageManagerProblem, pythonCheckCommands, pythonDockerProblem, pythonTagExpectProblem,
  pythonExpectProblems, pythonTaggedRunArgs, pythonTaggedRunsOf, taggedCollectionProblem, taggedLeakProblem, taggedRunCountProblem,
  modulesInPlaceProblem, pipEditablesOf, pythonInstallCommands, pythonModuleCommand, pythonModulesOf, pythonPackagesProbe, pythonReportOutputs,
  pythonVenvProbe, pythonVersionOf, reportOutputProblem, uvEnvironment, uvExecutable, uvVersionProblem, venvPython, venvProbeProblem,
  withPythonPackageManager,
} from './python-combo.mjs';
import { assetsPackagesFolder, auditAssets } from './nuget-licence-audit.mjs';
import { combosFromEnv, nothingToRun, parseShard, shardCombos } from './shard.mjs';
import { comboTimeoutMinutes, createComboGuard, currentGuard, probeSync, withTimeLimit } from './time-limit.mjs';
import { addedTests, singleTestCommand, tutorialSolutions } from './tutorial.mjs';
import { gradleArgs } from '../packages/generator/src/commands.ts';
import { loadCatalogFromDir } from '../packages/cli/src/fs-catalog.ts';
import { pickVariant } from '../packages/engine/src/versions.ts';

const HARNESS_DIR = import.meta.dirname;
const REPO_ROOT = join(HARNESS_DIR, '..');
const COMBOS_DIR = join(HARNESS_DIR, 'combos');
const OUT_DIR = process.env.HARNESS_OUT_DIR ? resolvePath(process.env.HARNESS_OUT_DIR) : join(HARNESS_DIR, '.out');
// The Gradle daemons this harness starts register here (W5).
const GRADLE_DAEMONS = join(OUT_DIR, '.gradle-daemons');
// The hooks that write the stacks of Python and Node.js processes, and one folder of stacks per running command (W5).
const STACK_HOOKS = join(OUT_DIR, '.stack-hooks');
const STACKS_DIR = join(OUT_DIR, '.stacks');
let stackFolders = 0;
const CLI = join(REPO_ROOT, 'packages', 'cli', 'src', 'main.ts');
const IS_WINDOWS = process.platform === 'win32';
const MAVEN_GOALS = ['-B', '-q', 'test', '-Psmoke', '-Denv=dev'];
const MAVEN_GOALS_FULL = ['-B', '-q', 'test', '-Denv=dev'];
const MAVEN_GOALS_DOCKER = ['-B', '-q', 'test', '-Pdocker', '-Denv=dev'];
const MAVEN_GOALS_MOBILE = ['-B', '-q', 'test', '-Pmobile', '-Denv=dev'];
const MAVEN_GOALS_DEFAULT_ENV = ['-B', '-q', 'test', '-Psmoke'];
const MAVEN_GOALS_VERIFY = ['-B', '-q', 'verify', '-DskipTests', '-Denv=dev'];
const MAVEN_GOALS_A11Y = ['-B', '-q', 'test', '-Pa11y', '-Denv=dev'];
const MAVEN_GOALS_VISUAL_UPDATE = ['-B', '-q', 'test', '-Pvisual', '-Dvisual.update=true', '-Denv=dev'];
const MAVEN_GOALS_VISUAL = ['-B', '-q', 'test', '-Pvisual', '-Denv=dev'];
const MAVEN_GOALS_PERF = ['-B', '-q', 'verify', '-Pperf', '-Dperf.seconds=3', '-Denv=dev'];
const MAVEN_GOALS_SECURITY = ['-B', '-q', 'verify', '-Psecurity', '-Ddependency-check.skip=true', '-Denv=dev'];
const MAVEN_GOALS_CLOUD = ['-B', '-q', 'test', '-Pcloud', '-Denv=dev'];
const BOOLEAN_EXPECT_KEYS = [
  'fullRunExceedsSmoke', 'docker', 'defaultEnvSmoke', 'verify', 'mobile', 'a11y', 'visual', 'perf', 'security', 'cloud', 'container',
  'gitHook', 'tutorial',
];
const EXPECT_KEYS = new Set(['smokeTestsMin', 'smokeTestsMax', 'qatSimulators', 'protocolTests', ...BOOLEAN_EXPECT_KEYS]);
const LOG_TAIL_LINES = 80;
const REQUIRE_ALL = process.env.HARNESS_REQUIRE_ALL === '1';
const RUN_DOCKER = process.env.HARNESS_DOCKER === '1';
const RUN_NONFUNCTIONAL = process.env.HARNESS_NONFUNCTIONAL === '1';
const GITLEAKS = process.env.HARNESS_GITLEAKS ? resolvePath(process.env.HARNESS_GITLEAKS) : undefined;
// Plan 9i (N4): uv, poetry or pip instead of every Python combo's own package manager (build-time measurement).
const FORCED_PYTHON_PACKAGE_MANAGER = process.env.HARNESS_PYTHON_PACKAGE_MANAGER || undefined;
// A cleanup command (docker rm -f) that hangs this long is killed, so that cleanup cannot hang the harness.
const CLEANUP_TIMEOUT_MS = 120_000;
// Built at run time so that a secret scan of this repository does not report the harness itself.
const FAKE_AWS_KEY = ['AKIA', 'QWERTYUIOPASDFGH'].join('');

/** Major version printed by `<javaBin> -version`, or undefined if it cannot run. */
function javaMajor(javaBin) {
  const result = probeSync(javaBin, ['-version'], { encoding: 'utf8' });
  if (result.error || result.status !== 0) return undefined;
  const match = /version "(\d+)(?:\.(\d+))?/.exec(`${result.stderr}${result.stdout}`);
  if (!match) return undefined;
  // Java 8 and older report "1.8.0_x".
  return Number(match[1] === '1' ? match[2] : match[1]);
}

const javaBinIn = (home) => join(home, 'bin', IS_WINDOWS ? 'java.exe' : 'java');

/** The environment to run Maven with for `needed`, or a reason to skip. */
function javaEnvFor(needed) {
  const currentHome = process.env.JAVA_HOME;
  const current = javaMajor(currentHome ? javaBinIn(currentHome) : 'java');
  if (current === needed) return { env: process.env };
  const varName = `JAVA_HOME_${needed}_X64`;
  const home = process.env[varName];
  if (home && existsSync(javaBinIn(home))) {
    const path = `${join(home, 'bin')}${delimiter}${process.env.PATH ?? ''}`;
    // Windows env names are case-insensitive but Node keeps the original key ("Path"); replace whichever exists.
    const pathKey = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
    return { env: { ...process.env, JAVA_HOME: home, [pathKey]: path } };
  }
  return { skip: `JDK ${needed} not found (current JDK: ${current ?? 'none'}; ${varName} ${home ? 'has no bin/java' : 'not set'})` };
}

// The time limit per command; `main` sets it (W5).
let commandLimitMs = 0;
// When the running combo began (W5).
let comboStartedAt;

/**
 * Runs a command with stdout and stderr appended to `logPath`; resolves to the exit code. The guard of the calling
 * combo (R-P642) tracks it, and refuses it once the combo is out of time; a `cleanup` command (R-P660) runs even then,
 * untracked and with a time limit of its own. Any other command has the time limit per command, and its start and end are
 * in the log (W5).
 */
async function runLogged(command, args, options, logPath, { cleanup = false } = {}) {
  const guard = currentGuard();
  if (guard?.expired && !cleanup) return { code: 1, error: new Error('the combo ran out of time') };
  const fd = openSync(logPath, 'a');
  const startedAt = Date.now();
  const line = commandLine(command, args, options.env);
  writeLogLine(logPath, startLine(line, startedAt));
  const at = cleanup ? undefined : stackTime(startedAt, commandLimitMs, guard?.deadline);
  const stacks = at === undefined ? undefined : { hooks: STACK_HOOKS, dir: join(STACKS_DIR, String((stackFolders += 1))), at };
  if (stacks) mkdirSync(stacks.dir, { recursive: true });
  const env = stackEnvironment(markedEnvironment(options.env), stacks);
  const child = spawn(command, args, { ...options, env, stdio: ['ignore', fd, fd], ...(cleanup ? { timeout: CLEANUP_TIMEOUT_MS, killSignal: 'SIGKILL' } : {}) });
  if (!cleanup) guard?.track(child);
  if (stacks) stackFolderOf.set(child.pid, stacks.dir);
  // The child holds its own copy of the descriptor.
  closeSync(fd);
  const outcome = await waitForCommand(child, {
    ms: cleanup ? 0 : commandLimitMs,
    label: line.slice(0, 200),
    stop: (reason) => stopProcesses(child.pid, reason, logPath),
    onTimeout: (message) => guard?.commandTimeouts.push(message),
  });
  writeLogLine(logPath, endLine(line, outcome, startedAt, Date.now(), options.env));
  if (stacks) {
    stackFolderOf.delete(child.pid);
    removeStacks(stacks.dir);
  }
  return outcome;
}

/** The folder with the stacks of each running command, by its process id. */
const stackFolderOf = new Map();

function removeStacks(dir) {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // Windows: a process that outlived the command still has its file open.
  }
}

/** Kills the processes of a hung command after writing them, their thread dumps and stacks next to `logPath` (W5). */
function stopProcesses(pid, reason, logPath) {
  const dumpPath = logPath.replace(/\.log$/, '.threads.log');
  stopCommand(pid, { reason, dumpPath, registry: GRADLE_DAEMONS, stacks: stackFolderOf.get(pid), since: comboStartedAt });
  writeLogLine(logPath, `--- ${reason}; processes and thread dumps: ${dumpPath}`);
}

/**
 * The container check after `docker compose config`: `docker build` of the project as `image`, then `docker run --rm`
 * of it (options `runOptions`); resolves to the problem, or undefined when the smoke run inside passed. The image and
 * the container (named after the image) are removed in every case. Killing the docker CLI on a time-out stops neither a
 * running container nor a finished build, so this removal is deferred cleanup of the combo's guard (R-P660): it runs
 * even after a time-out. A container left by an aborted run is removed before the run.
 */
async function containerSmoke(image, runOptions, projectDir, logPath) {
  const docker = (args, extra) => runLogged('docker', args, { cwd: projectDir }, logPath, extra);
  const removeAll = async () => {
    await docker(['rm', '-f', image], { cleanup: true });
    await docker(['image', 'rm', '-f', image], { cleanup: true });
  };
  const remove = currentGuard()?.defer(removeAll) ?? removeAll;
  try {
    const build = await docker(['build', '-q', '-t', image, '.']);
    if (build.code !== 0) return `docker build failed (exit code ${build.code})`;
    await docker(['rm', '-f', image]);
    const run = await docker(['run', '--rm', '--name', image, ...runOptions, image]);
    if (run.code !== 0) return `the smoke run inside the container failed (exit code ${run.code})`;
    return undefined;
  } finally {
    await remove();
  }
}

function logTail(logPath) {
  if (!existsSync(logPath)) return '';
  const lines = readFileSync(logPath, 'utf8').trimEnd().split(/\r?\n/);
  return lines.slice(-LOG_TAIL_LINES).join('\n');
}

async function runCombo(name) {
  const { selection, expect } = readCombo(join(COMBOS_DIR, `${name}.json`));
  const problems = expectProblems(expect);
  if (problems.length > 0) return { result: 'FAIL', note: problems.join('; ') };
  const buildOption = selection.choices?.build?.[0] ?? '';
  const needed = Number(/^java-(\d+)$/.exec(buildOption)?.[1]);
  if (!needed) return { result: 'FAIL', note: `cannot read the Java version from build option "${buildOption}"` };
  // The CLI writes <out>/<artifactId>/; with artifactId = combo name the project lands in harness/.out/<combo>
  // without an extra directory level (Windows cmd cannot start in a directory longer than 260 characters).
  if (selection.project?.artifactId !== name) {
    return { result: 'FAIL', note: `project.artifactId must equal the combo name "${name}"` };
  }

  const java = javaEnvFor(needed);
  if (java.skip) {
    return REQUIRE_ALL
      ? { result: 'FAIL', note: `would SKIP, but HARNESS_REQUIRE_ALL=1 requires every combo to run: ${java.skip}` }
      : { result: 'SKIP', note: java.skip };
  }

  const projectDir = join(OUT_DIR, name);
  const logPath = join(OUT_DIR, `${name}.log`);
  rmSync(projectDir, { recursive: true, force: true });
  // The selection without the harness-only `expect` block, so the generated framework-builder.json stays clean.
  const selectionPath = join(OUT_DIR, `${name}.selection.json`);
  rmSync(logPath, { force: true });
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(selectionPath, `${JSON.stringify(selection, null, 2)}\n`);

  const generated = await runLogged(
    process.execPath,
    [CLI, 'generate', '--selection', selectionPath, '--out', OUT_DIR],
    { cwd: REPO_ROOT },
    logPath,
  );
  if (generated.code !== 0) return { result: 'FAIL', note: 'generation failed', logPath };
  const fail = (note) => ({ result: 'FAIL', note, logPath });

  if (GITLEAKS) {
    const scan = await runLogged(GITLEAKS, ['dir', projectDir, '--no-banner', '--redact'], { cwd: projectDir }, logPath);
    if (scan.code !== 0) {
      return fail(scan.error ? `gitleaks did not run: ${scan.error}` : `gitleaks found secrets in the generated project (exit code ${scan.code})`);
    }
  }

  // `.\` because cmd skips the current directory when NoDefaultCurrentDirectoryInExePath is set.
  // A Gradle project (plan 6a) runs the same goals through the Gradle Wrapper: `gradleArgs` translates them as the
  // generated README does (`verify -DskipTests` → `check -x test`; the profiles and -D properties keep their names).
  const gradle = selection.choices?.buildtool?.includes('gradle') ?? false;
  const wrapper = (args) => {
    const [command, commandArgs] = gradle
      ? IS_WINDOWS ? ['cmd', ['/c', '.\\gradlew.bat', ...args]] : ['./gradlew', args]
      : IS_WINDOWS ? ['cmd', ['/c', '.\\mvnw.cmd', ...args]] : ['./mvnw', args];
    return runLogged(command, commandArgs, { cwd: projectDir, env: gradle ? gradleEnvironment(java.env, GRADLE_DAEMONS) : java.env }, logPath);
  };
  const mvnw = (goals) => wrapper(gradle ? gradleArgs(goals) : goals);
  const mavenFailure = (maven, run) => fail(maven.error ? String(maven.error) : `${gradle ? 'Gradle' : 'Maven'} exit code ${maven.code} (${run})`);

  const smokeStarted = performance.now();
  const maven = await mvnw(MAVEN_GOALS);
  const smokeSeconds = Number(((performance.now() - smokeStarted) / 1000).toFixed(1));
  if (maven.code !== 0) return mavenFailure(maven, 'smoke run');
  // Every combo: a smoke run that passes because it ran nothing proves nothing.
  const smoke = executedTests(projectDir);
  if (smoke === 0) return fail('the smoke run executed no tests');
  const counts = [`smoke: ${smoke} tests`];
  if (expect === undefined) return { result: 'PASS', note: counts.join(', '), smokeSeconds };

  if (expect.smokeTestsMin !== undefined && smoke < expect.smokeTestsMin) {
    return fail(`the smoke run executed ${smoke} tests, expected at least ${expect.smokeTestsMin}`);
  }
  if (expect.smokeTestsMax !== undefined && smoke > expect.smokeTestsMax) {
    return fail(`the smoke run executed ${smoke} tests, expected at most ${expect.smokeTestsMax}`);
  }
  // Tests tagged docker never run in the smoke run or in the default run, not even as skipped tests.
  const containerTestsRan = () => classTestReports(projectDir, 'ContainerTest').length > 0;
  if (expect.docker && containerTestsRan()) return fail('the smoke run ran a container test (tagged docker)');
  // Likewise tests tagged mobile (Appium sessions).
  const deviceTestsRan = () => classTestReports(projectDir, 'DeviceTest').length > 0;
  if (expect.mobile && deviceTestsRan()) return fail('the smoke run ran a device test (tagged mobile)');
  // Likewise tests tagged cloud (paid or external services, plan 3k).
  const cloudTestsRan = () => classTestReports(projectDir, 'CloudTest').length > 0;
  if (expect.cloud && cloudTestsRan()) return fail('the smoke run ran a cloud test (tagged cloud)');
  if (expect.qatSimulators !== undefined) {
    const simulators = testClasses(projectDir, 'SimulatorTest');
    counts.push(`QAT simulators: ${simulators.length}`);
    if (simulators.length < expect.qatSimulators) {
      return fail(`the smoke run ran ${simulators.length} *SimulatorTest classes (${simulators.join(', ')}), expected at least ${expect.qatSimulators}`);
    }
  }
  if (expect.protocolTests !== undefined) {
    const protocols = testClasses(projectDir, 'ProtocolTest');
    counts.push(`protocol tests: ${protocols.length}`);
    if (protocols.length !== expect.protocolTests) {
      return fail(`the smoke run ran ${protocols.length} *ProtocolTest classes (${protocols.join(', ')}), expected ${expect.protocolTests}`);
    }
  }
  if (expect.defaultEnvSmoke) {
    clearSurefireReports(projectDir);
    const noEnv = await mvnw(MAVEN_GOALS_DEFAULT_ENV);
    if (noEnv.code !== 0) return mavenFailure(noEnv, 'smoke run without -Denv');
    const ran = executedTests(projectDir);
    counts.push(`no -Denv: ${ran} tests`);
    if (ran !== smoke) return fail(`the smoke run without -Denv executed ${ran} tests, the one with it ${smoke}`);
  }
  if (expect.fullRunExceedsSmoke || expect.docker || expect.mobile || expect.cloud) {
    clearSurefireReports(projectDir);
    const full = await mvnw(MAVEN_GOALS_FULL);
    if (full.code !== 0) return mavenFailure(full, 'run without profile');
    const all = executedTests(projectDir);
    counts.push(`no profile: ${all} tests`);
    if (expect.fullRunExceedsSmoke && all <= smoke) {
      return fail(`the run without profile executed ${all} tests, not more than the smoke run (${smoke})`);
    }
    if (expect.docker && containerTestsRan()) return fail('the run without profile ran a container test (tagged docker)');
    if (expect.mobile && deviceTestsRan()) return fail('the run without profile ran a device test (tagged mobile)');
    if (expect.cloud && cloudTestsRan()) return fail('the run without profile ran a cloud test (tagged cloud)');
  }
  if (expect.cloud) {
    clearSurefireReports(projectDir);
    const cloud = await mvnw(MAVEN_GOALS_CLOUD);
    if (cloud.code !== 0) return mavenFailure(cloud, 'cloud run');
    const reported = classTestReports(projectDir, 'CloudTest').length;
    const ran = executedTests(projectDir);
    counts.push(`cloud: ${reported} cloud test report(s), ${ran} executed`);
    if (reported < 1) return fail('the cloud run reported no cloud test (tagged cloud)');
    if (ran !== 0) return fail(`the cloud run executed ${ran} tests; without credentials every cloud test must be skipped`);
  }
  if (expect.mobile) {
    clearSurefireReports(projectDir);
    const mobile = await mvnw(MAVEN_GOALS_MOBILE);
    if (mobile.code !== 0) return mavenFailure(mobile, 'mobile run');
    const reported = classTestReports(projectDir, 'DeviceTest').length;
    const ran = executedTests(projectDir);
    counts.push(`mobile: ${reported} device test report(s), ${ran} executed`);
    if (reported < 1) return fail('the mobile run reported no device test (tagged mobile)');
    if (ran !== 0) return fail(`the mobile run executed ${ran} tests; without APPIUM_URL every device test must be skipped`);
  }
  if (expect.docker) {
    if (RUN_DOCKER) {
      clearSurefireReports(projectDir);
      const docker = await mvnw(MAVEN_GOALS_DOCKER);
      if (docker.code !== 0) return mavenFailure(docker, 'docker run');
      const ran = executedTests(projectDir);
      counts.push(`docker: ${ran} tests`);
      if (ran < 1) return fail('the docker run executed no test (all skipped or none found); is the Docker daemon running?');
    } else {
      console.log('  docker run skipped (HARNESS_DOCKER not set)');
      counts.push('docker run skipped');
    }
  }
  // Non-functional profiles (plan 3j): each must pass and run its own checks.
  const profileRun = async (goals, run, suffix) => {
    clearSurefireReports(projectDir);
    const maven = await mvnw(goals);
    if (maven.code !== 0) return { failed: mavenFailure(maven, run) };
    return { classes: testClasses(projectDir, suffix), executed: executedTests(projectDir) };
  };
  if (expect.a11y) {
    const a11y = await profileRun(MAVEN_GOALS_A11Y, 'a11y run', 'AccessibilityTest');
    if (a11y.failed) return a11y.failed;
    counts.push(`a11y: ${a11y.executed} tests`);
    if (a11y.classes.length === 0 || a11y.executed < 1) return fail('the a11y run executed no *AccessibilityTest');
  }
  if (expect.visual) {
    for (const [goals, run] of [[MAVEN_GOALS_VISUAL_UPDATE, 'visual baseline run'], [MAVEN_GOALS_VISUAL, 'visual run']]) {
      const visual = await profileRun(goals, run, 'VisualTest');
      if (visual.failed) return visual.failed;
      counts.push(`${run}: ${visual.executed} tests`);
      if (visual.classes.length === 0 || visual.executed < 1) return fail(`the ${run} executed no *VisualTest`);
    }
  }
  if (expect.perf) {
    const perf = await mvnw(MAVEN_GOALS_PERF);
    if (perf.code !== 0) return mavenFailure(perf, 'perf run');
    const reports = gatlingReports(projectDir);
    counts.push(`perf: ${reports} Gatling report(s)`);
    if (reports < 1) return fail('the perf run left no Gatling report (target/gatling/*/index.html)');
  }
  if (expect.security) {
    const security = await profileRun(MAVEN_GOALS_SECURITY, 'security run', 'SecurityTest');
    if (security.failed) return security.failed;
    counts.push(`security: ${security.executed} tests`);
    if (RUN_DOCKER && security.executed < 1 && hasTestSource(projectDir, 'SecurityTest')) {
      return fail('the security run executed no test; is the Docker daemon running?');
    }
  }
  if (expect.container) {
    if (RUN_DOCKER) {
      const docker = (args) => runLogged('docker', args, { cwd: projectDir }, logPath);
      const image = `fb-harness-${name}`;
      const config = await docker(['compose', 'config', '-q']);
      if (config.code !== 0) return fail(`docker compose config -q failed (exit code ${config.code})`);
      const problem = await containerSmoke(image, ['--shm-size=2g'], projectDir, logPath);
      if (problem) return fail(problem);
      counts.push('container: compose valid, image built, smoke passed inside');
    } else {
      console.log('  container check skipped (HARNESS_DOCKER not set)');
      counts.push('container check skipped');
    }
  }
  if (expect.tutorial) {
    const tutorial = await checkTutorial(projectDir, mvnw, wrapper, smoke);
    if (tutorial.failed) return tutorial.failed.maven ? mavenFailure(tutorial.failed.maven, tutorial.failed.run) : fail(tutorial.failed);
    counts.push(tutorial.note);
  }
  if (expect.verify) {
    const verify = await mvnw(MAVEN_GOALS_VERIFY);
    if (verify.code !== 0) return mavenFailure(verify, 'verify run');
    counts.push('verify passed');
  }
  if (expect.gitHook) {
    const hook = await checkGitHook(projectDir, logPath);
    if (hook.problem) return fail(hook.problem);
    counts.push(hook.note);
  }
  return { result: 'PASS', note: counts.join(', '), smokeSeconds };
}

/**
 * The learning-mode check (`expect.tutorial`): runs the tutorial's single-test command, then adds every exercise
 * solution of TUTORIAL.md and reruns the smoke suite. Resolves to `{ note }`, or `{ failed }` with a message or
 * `{ maven, run }` of a failed build run. `mvnw` runs Maven goals (translated for Gradle), `wrapper` the tutorial's own
 * arguments as they are written.
 */
async function checkTutorial(projectDir, mvnw, wrapper, smoke) {
  const path = join(projectDir, 'TUTORIAL.md');
  if (!existsSync(path)) return { failed: 'no TUTORIAL.md' };
  const tutorial = readFileSync(path, 'utf8');
  const solutions = tutorialSolutions(tutorial);
  if (solutions.length === 0) return { failed: 'TUTORIAL.md has no exercise solutions' };
  for (const { path: file, body } of solutions) {
    const target = join(projectDir, file);
    if (existsSync(target)) return { failed: `the tutorial solution ${file} would overwrite a generated file` };
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, body);
  }
  const command = singleTestCommand(tutorial);
  if (!command) return { failed: 'TUTORIAL.md has no "./mvnw ... -Dtest=" or "./gradlew ... --tests" command' };
  const { tool, args: single } = command;
  const quiet = tool === 'mvnw' ? ['-B', '-q'] : ['-q'];
  clearSurefireReports(projectDir);
  const one = await wrapper([...quiet, ...single]);
  if (one.code !== 0) return { failed: { maven: one, run: `tutorial command ./${tool} ${single.join(' ')}` } };
  const ranOne = executedTests(projectDir);
  if (ranOne !== 1) return { failed: `the tutorial command ./${tool} ${single.join(' ')} executed ${ranOne} tests, expected 1` };
  clearSurefireReports(projectDir);
  const rerun = await mvnw(MAVEN_GOALS);
  if (rerun.code !== 0) return { failed: { maven: rerun, run: 'smoke run with the tutorial solutions' } };
  const ran = executedTests(projectDir);
  const expected = smoke + addedTests(solutions);
  if (ran !== expected) {
    return { failed: `the smoke run with the ${solutions.length} tutorial solutions executed ${ran} tests, expected ${expected}` };
  }
  return { note: `tutorial: ${solutions.length} solutions, ${ran} smoke tests with them` };
}

/**
 * Runs the generated init-git script of `projectDir` and checks its pre-commit hook (`expect.gitHook`, `expect.husky`):
 * resolves to `{ note }` when it works, else to `{ problem }`. With Husky (.husky/pre-commit, plan 7f1d2) core.hooksPath
 * must be .husky/_ and a commit of an unformatted JSON file must store it formatted when lint-staged runs a formatter;
 * the gitleaks hook (.githooks/pre-commit) must be executable and, with HARNESS_GITLEAKS, stop a fake key either way.
 * `baseEnv` is the environment of the combo (a TypeScript combo's Node.js first on PATH, for the Husky hook).
 */
async function checkGitHook(projectDir, logPath, baseEnv = process.env) {
  const pathKey = Object.keys(baseEnv).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
  const globalConfig = join(OUT_DIR, 'harness-empty.gitconfig');
  writeFileSync(globalConfig, '');
  const env = {
    ...baseEnv,
    GIT_AUTHOR_NAME: 'Harness', GIT_AUTHOR_EMAIL: 'harness@example.com',
    GIT_COMMITTER_NAME: 'Harness', GIT_COMMITTER_EMAIL: 'harness@example.com',
    // A user's global core.hooksPath would (rightly) keep init-git from setting its own.
    GIT_CONFIG_GLOBAL: globalConfig, GIT_CONFIG_NOSYSTEM: '1',
  };
  if (GITLEAKS) env[pathKey] = `${dirname(GITLEAKS)}${delimiter}${baseEnv[pathKey] ?? ''}`;
  const husky = existsSync(join(projectDir, '.husky', 'pre-commit'));
  const gitleaksHook = existsSync(join(projectDir, '.githooks', 'pre-commit'));
  const [command, args] = IS_WINDOWS
    ? ['powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'init-git.ps1']]
    : ['sh', ['init-git.sh']];
  const init = await runLogged(command, args, { cwd: projectDir, env }, logPath);
  if (init.code !== 0) return { problem: init.error ? `init-git did not run: ${init.error}` : `init-git failed (exit code ${init.code})` };
  const git = (gitArgs) => probeSync('git', gitArgs, { cwd: projectDir, env, encoding: 'utf8' });
  let head = git(['rev-parse', 'HEAD']);
  if (head.status !== 0) return { problem: 'init-git created no commit' };
  const hooksPath = git(['config', '--get', 'core.hooksPath']).stdout.trim();
  const expectedHooksPath = husky ? '.husky/_' : '.githooks';
  if (hooksPath !== expectedHooksPath) return { problem: `core.hooksPath is "${hooksPath}" after init-git, expected ${expectedHooksPath}` };
  if (gitleaksHook && !git(['ls-files', '-s', '.githooks/pre-commit']).stdout.startsWith('100755 ')) {
    return { problem: '.githooks/pre-commit is not committed as executable (100755)' };
  }
  const notes = [husky ? 'Husky hook enabled' : 'git hook enabled'];
  if (husky) {
    const formats = /prettier|biome/.test(readFileSync(join(projectDir, '.lintstagedrc.json'), 'utf8'));
    writeFileSync(join(projectDir, 'harness-format.json'), '{"harness":true}');
    if (git(['add', 'harness-format.json']).status !== 0) return { problem: 'git add of harness-format.json failed' };
    const commit = await runLogged('git', ['commit', '-q', '-m', 'harness: lint-staged'], { cwd: projectDir, env }, logPath);
    if (commit.code !== 0) return { problem: `a commit through the Husky hook failed (exit code ${commit.code})` };
    const stored = git(['show', 'HEAD:harness-format.json']).stdout;
    if (formats && stored !== '{ "harness": true }\n') {
      return { problem: `lint-staged did not format the committed harness-format.json: ${JSON.stringify(stored)}` };
    }
    notes.push(formats ? 'lint-staged formatted a commit' : 'commit through lint-staged');
    head = git(['rev-parse', 'HEAD']);
  }
  if (!gitleaksHook) return { note: notes.join(', ') };
  if (!GITLEAKS) return { note: `${notes.join(', ')} (blocked-commit check skipped: HARNESS_GITLEAKS not set)` };
  writeFileSync(join(projectDir, 'harness-leak.properties'), `aws_access_key_id=${FAKE_AWS_KEY}\n`);
  if (git(['add', 'harness-leak.properties']).status !== 0) return { problem: 'git add of the fake key failed' };
  const commit = await runLogged('git', ['commit', '-q', '-m', 'harness: fake key'], { cwd: projectDir, env }, logPath);
  if (commit.code === 0) return { problem: 'the pre-commit hook let a commit with a fake AWS key through' };
  if (git(['rev-parse', 'HEAD']).stdout !== head.stdout) return { problem: 'HEAD moved although the pre-commit hook failed' };
  return { note: `${notes.join(', ')}, first commit scanned, fake key commit stopped` };
}

/** Problems with a combo's `expect` block; empty when it is absent or valid. */
function expectProblems(expect) {
  if (expect === undefined) return [];
  if (typeof expect !== 'object' || expect === null || Array.isArray(expect)) return ['"expect" must be an object'];
  const problems = Object.keys(expect).filter((k) => !EXPECT_KEYS.has(k)).map((k) => `unknown "expect" key "${k}"`);
  for (const key of ['smokeTestsMin', 'smokeTestsMax', 'qatSimulators', 'protocolTests']) {
    if (key in expect && !(Number.isInteger(expect[key]) && expect[key] >= 0)) {
      problems.push(`"expect.${key}" must be a non-negative integer`);
    }
  }
  for (const key of BOOLEAN_EXPECT_KEYS) {
    if (key in expect && typeof expect[key] !== 'boolean') problems.push(`"expect.${key}" must be true or false`);
  }
  return problems;
}

/** Whether `dir` or a module below it has a test source file named *<suffix>.java (ZAP: *SecurityTest; Dependency-Check alone has none). */
function hasTestSource(dir, suffix) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'target' || entry.name === 'node_modules') continue;
    if (entry.isDirectory()) {
      if (hasTestSource(join(dir, entry.name), suffix)) return true;
    } else if (entry.name.endsWith(`${suffix}.java`)) {
      return true;
    }
  }
  return false;
}

/** `target/surefire-reports` directories of the project root and of every module below `dir`. */
function surefireReportDirs(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name === 'src') continue;
    const path = join(dir, entry.name);
    if (entry.name !== 'target') {
      found.push(...surefireReportDirs(path));
    } else if (existsSync(join(path, 'surefire-reports'))) {
      found.push(join(path, 'surefire-reports'));
    }
  }
  return found;
}

/**
 * The Surefire XML reports (TEST-*.xml) of every module of `projectDir` that contain a test of a class whose name ends with
 * `suffix` (ContainerTest: tagged docker; DeviceTest: tagged mobile). Two signals, because
 * the runners differ: JUnit writes one report per class, named after the class (TEST-...ContainerTest.xml), and records the
 * display name as the test case's classname; TestNG may write one report for the whole suite, whose test cases carry the real
 * class name (`<testcase classname="...ContainerTest">`). A report counts if either signal is present; skipped test cases count too.
 */
function classTestReports(projectDir, suffix) {
  const name = new RegExp(`${suffix}\\.xml$`);
  const classname = new RegExp(`classname="[^"]*${suffix}"`);
  return surefireReportDirs(projectDir).flatMap((dir) =>
    readdirSync(dir)
      .filter((f) => /^TEST-.*\.xml$/.test(f))
      .filter((f) => name.test(f) || classname.test(readFileSync(join(dir, f), 'utf8'))),
  );
}

/**
 * Distinct test classes named *<suffix> that the last run reported with at least one test case (*SimulatorTest: QAT
 * procedures, plan 3h; *ProtocolTest: protocol clients, plan 3i). JUnit writes one report per class named after it;
 * TestNG may write one suite report whose test cases carry the class name.
 */
function testClasses(projectDir, suffix) {
  const found = new Set();
  const byName = new RegExp(`^TEST-(?:.*\\.)?(\\w*${suffix})\\.xml$`);
  const byClassname = new RegExp(`classname="(?:[\\w.]*\\.)?(\\w*${suffix})"`, 'g');
  for (const dir of surefireReportDirs(projectDir)) {
    for (const file of readdirSync(dir).filter((f) => /^TEST-.*\.xml$/.test(f))) {
      const named = byName.exec(file);
      if (named) found.add(named[1]);
      for (const m of readFileSync(join(dir, file), 'utf8').matchAll(byClassname)) found.add(m[1]);
    }
  }
  return [...found].sort();
}

/** Tests executed (run minus skipped) according to the Surefire XML reports of every module of `projectDir`. */
function executedTests(projectDir) {
  let executed = 0;
  for (const reports of surefireReportDirs(projectDir)) {
    for (const file of readdirSync(reports).filter((f) => /^TEST-.*\.xml$/.test(f))) {
      const suite = /<testsuite\b[^>]*>/.exec(readFileSync(join(reports, file), 'utf8'))?.[0] ?? '';
      const count = (attribute) => Number(new RegExp(`\\s${attribute}="(\\d+)"`).exec(suite)?.[1] ?? 0);
      executed += count('tests') - count('skipped');
    }
  }
  return executed;
}

/** Gatling HTML reports (target/gatling/<run>/index.html) of the project root and of every module below `dir`. */
function gatlingReports(dir) {
  let found = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name === 'src') continue;
    const path = join(dir, entry.name);
    if (entry.name !== 'target') {
      found += gatlingReports(path);
    } else if (existsSync(join(path, 'gatling'))) {
      found += readdirSync(join(path, 'gatling')).filter((run) => existsSync(join(path, 'gatling', run, 'index.html'))).length;
    }
  }
  return found;
}

function clearSurefireReports(projectDir) {
  for (const reports of surefireReportDirs(projectDir)) rmSync(reports, { recursive: true, force: true });
}

/** The language of combo `name` (`java` when the combo has none). */
function comboLanguage(name) {
  return readCombo(join(COMBOS_DIR, `${name}.json`)).selection.language ?? 'java';
}

/** Names of every TypeScript combo, for the per-combo demo app port. */
function nodeCombos() {
  return allCombos().filter((n) => comboLanguage(n) === 'typescript');
}

/** The major and the binary path of the Node.js `bin` runs (a path, or `node` on PATH); undefined when it does not run. */
function nodeAt(bin) {
  const result = probeSync(bin, ['-p', 'process.versions.node + " " + process.execPath'], { encoding: 'utf8' });
  if (result.error || result.status !== 0) return undefined;
  const match = /^(\d+)\.\S* (.+)$/.exec(result.stdout.trim());
  return match ? { major: Number(match[1]), execPath: match[2] } : undefined;
}

/**
 * The environment to run a TypeScript combo with Node.js `needed` (plan 7b; see the header), or a reason to skip: `node`
 * on PATH when it has that major; otherwise the directory in HARNESS_NODE_<N>; otherwise the version fnm has installed.
 * That directory goes first on PATH, so npm, the package scripts and Playwright run on the same Node.js. Then npm must run.
 */
function nodeEnvFor(needed) {
  const current = nodeAt('node');
  let node = current?.major === needed ? current.execPath : undefined;
  let env = process.env;
  const varName = nodeHomeVar(needed);
  if (node === undefined) {
    const nodeExe = IS_WINDOWS ? 'node.exe' : 'node';
    const home = process.env[varName];
    const fromVar = home ? nodeAt(join(home, nodeExe)) : undefined;
    const fnm = fromVar?.major === needed ? undefined : probeSync('fnm', ['exec', `--using=${needed}`, 'node', '-p', 'process.execPath'], { encoding: 'utf8' });
    const fromFnm = fnm && !fnm.error && fnm.status === 0 ? nodeAt(fnm.stdout.trim()) : undefined;
    const found = [fromVar, fromFnm].find((n) => n?.major === needed);
    if (found === undefined) {
      return {
        skip: `Node.js ${needed} not found (node on PATH: ${current ? current.major : 'none'}; ${varName} ${home ? 'is not a Node.js ' + needed + ' directory' : 'not set'}; fnm ${fnm?.error ? 'not on PATH' : 'has no Node.js ' + needed})`,
      };
    }
    node = found.execPath;
    // Windows env names are case-insensitive but Node keeps the original key ("Path"); replace whichever exists.
    const pathKey = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
    env = { ...process.env, [pathKey]: `${dirname(node)}${delimiter}${process.env[pathKey] ?? ''}` };
  }
  const [command, args] = npmCommand(['--version']);
  const npm = probeSync(command, args, { encoding: 'utf8', env });
  if (npm.error || npm.status !== 0) return { skip: `npm of Node.js ${needed} does not run` };
  return { env, node };
}

/**
 * The script of Corepack, which runs the pnpm or Yarn version a project pins (plan 7b). Node.js 25 and newer no longer
 * bundle it, so the harness installs corepack@latest once per run into <out>/.corepack with npm and runs the script with
 * the combo's Node.js; undefined when that install fails (its output goes to the log of the combo that installs). A
 * failed install (a registry stall, a combo time-out) is not kept: the next combo that needs Corepack tries once more
 * (review R-7, R-P670).
 */
const corepackScript = retryingOnce(async (logPath) => {
  const prefix = join(OUT_DIR, '.corepack');
  mkdirSync(prefix, { recursive: true });
  const [command, args] = npmCommand(['install', '--prefix', prefix, '--no-audit', '--no-fund', 'corepack@latest']);
  const outcome = await runLogged(command, args, { cwd: prefix }, logPath);
  const script = join(prefix, 'node_modules', 'corepack', 'dist', 'corepack.js');
  return outcome.code === 0 && existsSync(script) ? script : undefined;
});

/** npm with `args`: through cmd on Windows (npm.cmd is a batch file, which Node no longer spawns without a shell). */
function npmCommand(args) {
  return IS_WINDOWS ? ['cmd', ['/c', 'npm', ...args]] : ['npm', args];
}

/** Runs a TypeScript combo (plan 7a R-T13; see the header). */
async function runNodeCombo(name) {
  const { selection, expect } = readCombo(join(COMBOS_DIR, `${name}.json`));
  const problems = nodeExpectProblems(expect);
  if (problems.length > 0) return { result: 'FAIL', note: problems.join('; ') };
  if (selection.project?.artifactId !== name) {
    return { result: 'FAIL', note: `project.artifactId must equal the combo name "${name}"` };
  }
  const buildOption = selection.choices?.build?.[0];
  const needed = nodeMajorOf(buildOption);
  if (!needed) return { result: 'FAIL', note: `cannot read the Node.js version from build option "${buildOption ?? ''}"` };
  const nodeEnv = nodeEnvFor(needed);
  if (nodeEnv.skip) {
    return REQUIRE_ALL
      ? { result: 'FAIL', note: `would SKIP, but HARNESS_REQUIRE_ALL=1 requires every combo to run: ${nodeEnv.skip}` }
      : { result: 'SKIP', note: nodeEnv.skip };
  }

  const projectDir = join(OUT_DIR, name);
  const logPath = join(OUT_DIR, `${name}.log`);
  rmSync(projectDir, { recursive: true, force: true });
  rmSync(logPath, { force: true });
  mkdirSync(OUT_DIR, { recursive: true });
  const selectionPath = join(OUT_DIR, `${name}.selection.json`);
  writeFileSync(selectionPath, `${JSON.stringify(selection, null, 2)}\n`);
  const generated = await runLogged(
    process.execPath,
    [CLI, 'generate', '--selection', selectionPath, '--out', OUT_DIR],
    { cwd: REPO_ROOT },
    logPath,
  );
  if (generated.code !== 0) return { result: 'FAIL', note: 'generation failed', logPath };
  const fail = (note) => ({ result: 'FAIL', note, logPath });

  if (GITLEAKS) {
    const scan = await runLogged(GITLEAKS, ['dir', projectDir, '--no-banner', '--redact'], { cwd: projectDir }, logPath);
    if (scan.code !== 0) {
      return fail(scan.error ? `gitleaks did not run: ${scan.error}` : `gitleaks found secrets in the generated project (exit code ${scan.code})`);
    }
  }

  const channel = process.env.PW_CHANNEL ?? defaultBrowserChannel(process.platform);
  const env = {
    ...nodeEnv.env,
    ENV: 'dev',
    PW_CHANNEL: channel,
    // The browser of the WebDriver engines (plan 7g): the same installed browser as PW_CHANNEL, unless BROWSER is set.
    BROWSER: process.env.BROWSER ?? (channel === 'msedge' ? 'edge' : 'chrome'),
    DEMO_SUT_PORT: String(demoSutPort(name, nodeCombos())),
    COREPACK_ENABLE_DOWNLOAD_PROMPT: '0',
  };
  const packageJson = JSON.parse(readFileSync(join(projectDir, 'package.json'), 'utf8'));
  const runsProblem = nodeRunsProblem(expect, packageJson);
  if (runsProblem) return fail(runsProblem);
  for (const tag of ['docker', 'cloud']) {
    const hasRun = typeof packageJson.scripts?.[`test:${tag}`] === 'string';
    if (Boolean(expect?.[tag]) !== hasRun) {
      return fail(
        hasRun
          ? `package.json has a test:${tag} script: set "expect.${tag}": true`
          : `"expect.${tag}" is set, but package.json has no test:${tag} script`,
      );
    }
  }
  const hasGitHook = existsSync(join(projectDir, '.githooks', 'pre-commit'));
  if (Boolean(expect?.gitHook) !== hasGitHook) {
    return fail(hasGitHook ? 'the project has .githooks/pre-commit: set "expect.gitHook": true' : '"expect.gitHook" is set, but the project has no .githooks/pre-commit');
  }
  const hasHusky = existsSync(join(projectDir, '.husky', 'pre-commit'));
  if (Boolean(expect?.husky) !== hasHusky) {
    return fail(hasHusky ? 'the project has .husky/pre-commit: set "expect.husky": true' : '"expect.husky" is set, but the project has no .husky/pre-commit');
  }
  const hasDockerfile = existsSync(join(projectDir, 'Dockerfile'));
  if (Boolean(expect?.container) !== hasDockerfile) {
    return fail(
      hasDockerfile
        ? 'the project has a Dockerfile: set "expect.container": true'
        : '"expect.container" is set, but the project has no Dockerfile',
    );
  }
  let pm;
  try {
    pm = harnessPackageManager(packageJson);
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
  let launch = npmCommand;
  if (pm.corepack) {
    const script = await corepackScript(logPath);
    if (script === undefined) return fail('npm could not install corepack@latest for the harness');
    launch = (args) => [nodeEnv.node, [script, pm.name, ...args]];
  }
  const npm = async (args, run, extraEnv = {}) => {
    const [command, commandArgs] = launch(args);
    const outcome = await runLogged(command, commandArgs, { cwd: projectDir, env: { ...env, ...extraEnv } }, logPath);
    return outcome.code === 0 ? undefined : fail(outcome.error ? `${run}: ${outcome.error}` : `${pm.name} exit code ${outcome.code} (${run})`);
  };

  if (pm.projectRootFile !== undefined && !existsSync(join(projectDir, pm.projectRootFile))) {
    writeFileSync(join(projectDir, pm.projectRootFile), '');
  }
  const installStarted = performance.now();
  const installFailed = await npm(pm.install, `${pm.name} install`);
  const installSeconds = Number(((performance.now() - installStarted) / 1000).toFixed(1));
  if (installFailed) return installFailed;
  const counts = [`Node.js ${needed}`, pm.name];
  const downloads = harnessBrowserDownloads(selection.choices);
  if (downloads.length > 0) {
    const failed = await npm(pm.exec(['playwright', 'install', ...downloads]), `playwright install ${downloads.join(' ')}`);
    if (failed) return failed;
    counts.push(`downloaded ${downloads.join(', ')}`);
  }
  for (const script of nodeCheckScripts(packageJson)) {
    const failed = await npm(pm.run(script), `${pm.name} run ${script}`);
    if (failed) return failed;
  }
  counts.push(`checks: ${nodeCheckScripts(packageJson).join(', ')}`);

  // The JSON report goes next to the log, outside the project; its arguments replace the configured reporters for this
  // run. The runner (Playwright Test, Vitest, Jest; plan 7g) is read from the test script of package.json.
  let runner;
  try {
    runner = nodeTestRunner(packageJson);
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
  const countedRun = async (script, run) => {
    const reportPath = join(OUT_DIR, `${name}.${run}.json`);
    rmSync(reportPath, { force: true });
    const reporting = nodeReportArguments(runner, reportPath);
    const failed = await npm(pm.run(script, reporting.args), `${run} run`, reporting.env);
    if (failed) return { failed };
    if (!existsSync(reportPath)) return { failed: fail(`the ${run} run wrote no JSON report (${reportPath})`) };
    try {
      const report = JSON.parse(readFileSync(reportPath, 'utf8'));
      return runner === 'playwright'
        ? {
            executed: playwrightExecutedTests(report),
            docker: playwrightTaggedTests(report, 'docker'),
            cloud: playwrightTaggedTests(report, 'cloud'),
          }
        : {
            executed: jestFormatExecutedTests(report),
            docker: jestFormatTaggedExecuted(report, 'docker'),
            cloud: jestFormatTaggedExecuted(report, 'cloud'),
          };
    } catch (error) {
      return { failed: fail(`the ${run} run's JSON report: ${error instanceof Error ? error.message : error}`) };
    }
  };
  const smokeStarted = performance.now();
  const smoke = await countedRun('test:smoke', 'smoke');
  const smokeSeconds = Number(((performance.now() - smokeStarted) / 1000).toFixed(1));
  if (smoke.failed) return smoke.failed;
  const full = await countedRun('test', 'full');
  if (full.failed) return full.failed;
  counts.push(`smoke: ${smoke.executed} tests (${smokeSeconds}s)`, `full: ${full.executed} tests`);
  const countProblem = nodeCountProblem(expect, smoke.executed, full.executed);
  if (countProblem) return fail(countProblem);
  // Tests tagged @docker never run in the smoke run or in the full run: Playwright does not even list them; Vitest and
  // Jest report the tests a tag filter leaves out as skipped, and none of them may have been executed.
  if (smoke.docker > 0) return fail(`the smoke run ran ${smoke.docker} container tests (tagged @docker)`);
  if (full.docker > 0) return fail(`the full run ran ${full.docker} container tests (tagged @docker)`);
  // Likewise tests tagged @cloud (plan 7h: paid or external services).
  if (smoke.cloud > 0) return fail(`the smoke run ran ${smoke.cloud} cloud tests (tagged @cloud)`);
  if (full.cloud > 0) return fail(`the full run ran ${full.cloud} cloud tests (tagged @cloud)`);

  // Plan 7f2: every other tagged run (test:a11y, test:visual) runs twice: first recording the screenshot baselines
  // (--update-snapshots=all; a missing one fails a normal run), then as the user runs it, with an exact count.
  for (const tag of nodeTaggedRuns(packageJson)) {
    const recorded = await npm(pm.run(`test:${tag}`, ['--update-snapshots=all']), `test:${tag} --update-snapshots=all`);
    if (recorded) return recorded;
    const run = await countedRun(`test:${tag}`, tag);
    if (run.failed) return run.failed;
    if (run.executed !== expect.taggedRuns[tag]) {
      return fail(`the test:${tag} run executed ${run.executed} tests, expected ${expect.taggedRuns[tag]}`);
    }
    counts.push(`${tag}: ${run.executed} tests`);
  }

  // The project's own reporters (HTML, JUnit with a CI, Allure, Monocart) must work too.
  const reportersFailed = await npm(pm.run('test'), 'run with the configured reporters');
  if (reportersFailed) return reportersFailed;
  counts.push('configured reporters ok');
  if (expect?.docker) {
    if (RUN_DOCKER) {
      const docker = await countedRun('test:docker', 'docker');
      if (docker.failed) return docker.failed;
      counts.push(`docker: ${docker.executed} tests`);
      // Without examples the project has no container test, and test:docker passes with no tests.
      const examples = selection.project?.includeExamples !== false;
      if (examples && docker.executed < 1) return fail('the docker run executed no test (all skipped or none found); is the Docker daemon running?');
      if (!examples && docker.executed > 0) return fail(`the docker run of a project without examples ran ${docker.executed} tests`);
    } else {
      console.log('  docker run skipped (HARNESS_DOCKER not set)');
      counts.push('docker run skipped');
    }
  }
  // Review F3: perf:gatling runs only with HARNESS_NONFUNCTIONAL=1 (it downloads the Gatling bundle with a JVM), so
  // otherwise the harness bundles the simulations with the project's own Gatling CLI, as `gatling build` does.
  const gatlingSources = gatlingSourcesFolder(packageJson);
  if (gatlingSources !== undefined && !(RUN_NONFUNCTIONAL && expect?.scripts?.includes('perf:gatling'))) {
    const dryDir = join(OUT_DIR, `${name}.gatling-dry`);
    rmSync(dryDir, { recursive: true, force: true });
    const dry = await runLogged(nodeEnv.node, ['-e', GATLING_DRY_BUILD, gatlingSources, dryDir], { cwd: projectDir, env }, logPath);
    if (dry.code !== 0) return fail(dry.error ? `the Gatling dry build did not run: ${dry.error}` : `the Gatling dry build failed (exit code ${dry.code})`);
    counts.push('perf:gatling dry build ok');
  }
  // Plan 7f2: the tool scripts (load tests, Lighthouse, ZAP, the audit) need Docker, downloads or minutes each, so they
  // run only with HARNESS_NONFUNCTIONAL=1.
  if (expect?.scripts) {
    if (RUN_NONFUNCTIONAL) {
      for (const script of expect.scripts) {
        const started = performance.now();
        const failed = await npm(pm.run(script), `${pm.name} run ${script}`);
        if (failed) return failed;
        counts.push(`${script} ok (${((performance.now() - started) / 1000).toFixed(0)}s)`);
      }
    } else {
      console.log(`  ${expect.scripts.join(', ')} skipped (HARNESS_NONFUNCTIONAL not set)`);
      counts.push(`${expect.scripts.join(', ')} skipped`);
    }
  }
  if (expect?.cloud) {
    // Without credentials every cloud test skips itself: the run passes, lists the @cloud tests and executes none.
    const cloud = await countedRun('test:cloud', 'cloud');
    if (cloud.failed) return cloud.failed;
    counts.push(`cloud: ${cloud.cloud} tests listed, ${cloud.executed} executed`);
    const examples = selection.project?.includeExamples !== false;
    if (examples && cloud.cloud < 1) return fail('the cloud run listed no test tagged @cloud');
    if (cloud.executed !== 0) return fail(`the cloud run executed ${cloud.executed} tests; without credentials every cloud test must be skipped`);
  }
  if (expect?.container) {
    if (RUN_DOCKER) {
      const docker = (args) => runLogged('docker', args, { cwd: projectDir }, logPath);
      const image = `fb-harness-${name}`;
      if (existsSync(join(projectDir, 'compose.yaml'))) {
        const config = await docker(['compose', 'config', '-q']);
        if (config.code !== 0) return fail(`docker compose config -q failed (exit code ${config.code})`);
      }
      const problem = await containerSmoke(image, ['--init', '--ipc=host'], projectDir, logPath);
      if (problem) return fail(problem);
      counts.push('container: compose valid, image built, smoke passed inside');
    } else {
      console.log('  container check skipped (HARNESS_DOCKER not set)');
      counts.push('container check skipped');
    }
  }
  if (expect?.gitHook || expect?.husky) {
    const hook = await checkGitHook(projectDir, logPath, env);
    if (hook.problem) return fail(hook.problem);
    counts.push(hook.note);
  }
  // Plan 7i2: the install and the first smoke run feed catalog/typescript/build-time.json (harness/build-times.mjs).
  return { result: 'PASS', note: `${channel}, ${counts.join(', ')}`, nodeTiming: { packageManager: pm.name, installSeconds, smokeSeconds } };
}

/**
 * The uv executable and its environment for a Python combo of version `needed` (plan 9a R-P16; see the header), or a
 * reason to skip: uv must run and must find a uv-managed Python `needed` without downloading it.
 */
function uvFor(needed) {
  const uv = uvExecutable(process.env);
  const env = uvEnvironment(process.env);
  const detail = (result) => {
    const text = (result.error?.message ?? result.stderr ?? '').trim().split(/\r?\n/).filter(Boolean).slice(-3).join(' | ');
    return text ? `: ${text}` : '';
  };
  const version = probeSync(uv, ['--version'], { encoding: 'utf8', env });
  if (version.error || version.status !== 0) {
    const where = process.env.HARNESS_UV ? `HARNESS_UV=${process.env.HARNESS_UV} does not run` : 'HARNESS_UV not set, no uv on PATH';
    return { skip: `uv not found (${where}${detail(version)})` };
  }
  const find = probeSync(uv, ['python', 'find', '--no-project', needed], { encoding: 'utf8', env });
  if (find.error || find.status !== 0) {
    const installDir = process.env.UV_PYTHON_INSTALL_DIR ?? 'not set';
    return { skip: `no uv-managed Python ${needed} (uv python install ${needed}; UV_PYTHON_INSTALL_DIR ${installDir}${detail(find)})` };
  }
  return {
    uv,
    env,
    python: find.stdout.trim().split(/\r?\n/).at(-1),
    versionOutput: version.stdout,
    version: version.stdout.trim().split(/\s+/).slice(0, 2).join(' '),
  };
}

function appendLog(logPath, text) {
  appendFileSync(logPath, text.endsWith('\n') ? text : `${text}\n`);
}

/** `p` absolute, symbolic links resolved, lower case on Windows. */
function canonicalPath(p) {
  let real = resolvePath(p);
  try {
    real = realpathSync.native(real);
  } catch {
    // A path that does not exist compares as written.
  }
  return process.platform === 'win32' ? real.toLowerCase() : real;
}

/** Whether `path` is inside the directory `folder` (symbolic links resolved; case-insensitive on Windows). */
function insidePath(path, folder) {
  const rel = relative(canonicalPath(folder), canonicalPath(path));
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

/**
 * The `pyproject.toml` of every module of a multi project (`{ dir, text }`, `dir` relative with `/`): every one below
 * the project root, outside hidden folders (`.venv`) and `node_modules`; none in a single project.
 */
function modulePyprojects(projectDir) {
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      const sub = join(dir, entry.name);
      const file = join(sub, 'pyproject.toml');
      if (existsSync(file)) found.push({ dir: relative(projectDir, sub).replace(/\\/g, '/'), text: readFileSync(file, 'utf8') });
      walk(sub);
    }
  };
  walk(projectDir);
  return found;
}

/** Whether two paths name the same directory (symbolic links resolved; case-insensitive on Windows). */
function samePath(a, b) {
  return canonicalPath(a) === canonicalPath(b);
}

/** Runs a Python combo (plan 9a R-P16; see the header). */
async function runPythonCombo(name) {
  const combo = readCombo(join(COMBOS_DIR, `${name}.json`));
  const { expect } = combo;
  let { selection } = combo;
  const problems = pythonExpectProblems(expect);
  if (problems.length > 0) return { result: 'FAIL', note: problems.join('; ') };
  if (selection.project?.artifactId !== name) {
    return { result: 'FAIL', note: `project.artifactId must equal the combo name "${name}"` };
  }
  const buildOption = selection.choices?.build?.[0];
  const needed = pythonVersionOf(buildOption);
  if (!needed) return { result: 'FAIL', note: `cannot read the Python version from build option "${buildOption ?? ''}"` };
  const uvSetup = uvFor(needed);
  if (uvSetup.skip) {
    return REQUIRE_ALL
      ? { result: 'FAIL', note: `would SKIP, but HARNESS_REQUIRE_ALL=1 requires every combo to run: ${uvSetup.skip}` }
      : { result: 'SKIP', note: uvSetup.skip };
  }
  // R-P4: the catalog is the source of truth of the uv version (the setup-uv `version` of the workflows follows it).
  let catalogUv;
  let pm;
  try {
    const catalog = await loadCatalogFromDir(join(REPO_ROOT, 'catalog', 'python'));
    if (FORCED_PYTHON_PACKAGE_MANAGER) {
      const forced = withPythonPackageManager(catalog, selection.choices, FORCED_PYTHON_PACKAGE_MANAGER);
      if (forced.problem) return { result: 'FAIL', note: forced.problem };
      selection = { ...selection, choices: forced.choices };
    }
    catalogUv = catalogUvVersion(catalog, selection.choices, pickVariant);
    pm = catalogPackageManager(catalog, selection.choices, pickVariant);
  } catch (error) {
    catalogUv = { problem: `cannot read catalog/python: ${error instanceof Error ? error.message : error}` };
  }
  if (catalogUv.problem) return { result: 'FAIL', note: catalogUv.problem };
  if (pm.problem) return { result: 'FAIL', note: pm.problem };
  const uvProblem = uvVersionProblem(uvSetup.versionOutput, catalogUv.version);
  if (uvProblem) return { result: 'FAIL', note: uvProblem };

  const projectDir = join(OUT_DIR, name);
  const logPath = join(OUT_DIR, `${name}.log`);
  rmSync(projectDir, { recursive: true, force: true });
  rmSync(logPath, { force: true });
  mkdirSync(OUT_DIR, { recursive: true });
  const selectionPath = join(OUT_DIR, `${name}.selection.json`);
  writeFileSync(selectionPath, `${JSON.stringify(selection, null, 2)}\n`);
  const generated = await runLogged(
    process.execPath,
    [CLI, 'generate', '--selection', selectionPath, '--out', OUT_DIR],
    { cwd: REPO_ROOT },
    logPath,
  );
  if (generated.code !== 0) return { result: 'FAIL', note: 'generation failed', logPath };
  const fail = (note) => ({ result: 'FAIL', note, logPath });

  if (GITLEAKS) {
    const scan = await runLogged(GITLEAKS, ['dir', projectDir, '--no-banner', '--redact'], { cwd: projectDir }, logPath);
    if (scan.code !== 0) {
      return fail(scan.error ? `gitleaks did not run: ${scan.error}` : `gitleaks found secrets in the generated project (exit code ${scan.code})`);
    }
  }

  // uv sync takes the Python of .python-version (R-P16): it must be the build option's.
  const pythonVersionFile = join(projectDir, '.python-version');
  const pinned = existsSync(pythonVersionFile) ? readFileSync(pythonVersionFile, 'utf8').trim() : undefined;
  if (pinned !== needed) return fail(`.python-version is ${pinned === undefined ? 'missing' : `"${pinned}"`}, expected "${needed}"`);
  const pyprojectProblem = pyprojectPackageManagerProblem(pm.tool, readFileSync(join(projectDir, 'pyproject.toml'), 'utf8'));
  if (pyprojectProblem) return fail(pyprojectProblem);
  const projectModules = pythonModulesOf(modulePyprojects(projectDir));
  if (projectModules.problem) return fail(projectModules.problem);
  // pip installs the modules the README names, in its order: a module the README leaves out fails the combo (RG5).
  const editables = pm.tool === 'pip' ? pipEditablesOf(readFileSync(join(projectDir, 'README.md'), 'utf8'), projectModules.modules.map((m) => m.dir)) : { dirs: [] };
  if (editables.problem) return fail(editables.problem);

  // An empty browsers directory: the run proves PW_CHANNEL is honoured, no downloaded Chromium can stand in for it.
  const browsersDir = join(OUT_DIR, `${name}.browsers`);
  rmSync(browsersDir, { recursive: true, force: true });
  mkdirSync(browsersDir, { recursive: true });
  try {
    return await runPythonProject({ name, expect, selection, needed, uvSetup, pm, projectDir, logPath, browsersDir, fail, projectModules: projectModules.modules, editables: editables.dirs });
  } finally {
    rmSync(browsersDir, { recursive: true, force: true });
  }
}

/** The package manager part of `runPythonCombo` (uv, Poetry or pip), in the generated project `projectDir`. */
async function runPythonProject({ name, expect, selection, needed, uvSetup, pm, projectDir, logPath, browsersDir, fail, projectModules, editables }) {
  const channel = process.env.PW_CHANNEL ?? defaultBrowserChannel(process.platform);
  const env = { ...packageManagerEnvironment(pm.tool, process.env), ENV: 'dev', PW_CHANNEL: channel, PLAYWRIGHT_BROWSERS_PATH: browsersDir };
  const tools = {
    uv: uvSetup.uv, python: uvSetup.python, venv: venvPython(projectDir, process.platform), version: pm.version,
    modules: editables,
  };
  const exec = async ({ command, args }, run) => {
    const outcome = await runLogged(command, args, { cwd: projectDir, env }, logPath);
    return outcome.code === 0 ? undefined : fail(outcome.error ? `${run}: ${outcome.error}` : `exit code ${outcome.code} (${run})`);
  };

  const pyproject = readFileSync(join(projectDir, 'pyproject.toml'), 'utf8');
  const tags = pythonTaggedRunsOf(pyproject);
  const dockerProblem = pythonDockerProblem(expect, tags);
  if (dockerProblem) return fail(dockerProblem);
  const a11yProblem = pythonTagExpectProblem(expect, tags, 'a11y');
  if (a11yProblem) return fail(a11yProblem);
  const counts = [`Python ${needed}`, uvSetup.version];
  const installStarted = performance.now();
  for (const install of pythonInstallCommands(pm.tool, tools)) {
    const failed = await exec(install, install.run);
    if (failed) return failed;
  }
  const installSeconds = Number(((performance.now() - installStarted) / 1000).toFixed(1));
  const versionCommand = packageManagerVersionCommand(pm.tool, tools);
  if (versionCommand) {
    const shown = probeSync(versionCommand.command, versionCommand.args, { cwd: projectDir, env, encoding: 'utf8' });
    appendLog(logPath, `> ${versionCommand.command} ${versionCommand.args.join(' ')}\n${shown.stdout ?? ''}${shown.stderr ?? ''}`);
    const versionProblem = packageManagerVersionProblem(pm.tool, shown.stdout, pm.version);
    if (versionProblem) return fail(versionProblem);
    counts.push(`${pm.tool} ${pm.version}`);
  }
  const checks = pythonCheckCommands(selection.choices, projectModules.map((m) => m.dir));
  const modules = ['pytest', ...new Set(checks.map(([module]) => module))];
  const venvDir = join(projectDir, '.venv');
  const probeCommand = pythonVenvProbe(pm.tool, tools, modules);
  const probe = probeSync(probeCommand.command, probeCommand.args, { cwd: projectDir, env, encoding: 'utf8' });
  appendLog(logPath, `> ${probeCommand.command} ${probeCommand.args.join(' ')}\n${probe.stdout ?? ''}${probe.stderr ?? ''}`);
  if (probe.error || probe.status !== 0) {
    return fail(`the virtual environment probe failed (${probe.error?.message ?? `exit code ${probe.status}`})`);
  }
  const probeProblem = venvProbeProblem(probe.stdout, venvDir, samePath);
  if (probeProblem) return fail(probeProblem);
  if (projectModules.length > 0) {
    const modulesProbe = pythonPackagesProbe(pm.tool, tools, projectModules.map((m) => m.package));
    const shown = probeSync(modulesProbe.command, modulesProbe.args, { cwd: projectDir, env, encoding: 'utf8' });
    appendLog(logPath, `> ${modulesProbe.command} ${modulesProbe.args.join(' ')}\n${shown.stdout ?? ''}${shown.stderr ?? ''}`);
    if (shown.error || shown.status !== 0) return fail(`the module probe failed (${shown.error?.message ?? `exit code ${shown.status}`})`);
    const inPlaceProblem = modulesInPlaceProblem(shown.stdout, projectDir, projectModules, insidePath);
    if (inPlaceProblem) return fail(inPlaceProblem);
    counts.push(`modules: ${projectModules.length} in place`);
  }
  const downloads = harnessBrowserDownloads(selection.choices);
  if (downloads.length > 0) {
    const failed = await exec(pythonModuleCommand(pm.tool, tools, 'playwright', ['install', ...downloads]), `playwright install ${downloads.join(' ')}`);
    if (failed) return failed;
    counts.push(`downloaded ${downloads.join(', ')}`);
  }
  for (const [module, ...args] of checks) {
    const failed = await exec(pythonModuleCommand(pm.tool, tools, module, args), `${module} ${args.join(' ')}`.trim());
    if (failed) return failed;
  }
  counts.push(`checks: ${checks.length > 0 ? checks.map((c) => c.join(' ')).join(', ') : 'none'}`);

  // The JUnit report goes next to the log, outside the project; the command line's --junitxml wins over the one in
  // the project's addopts (R-P12), whose other reporters (pytest-html, Allure) still run.
  const countedRun = async (markers, run) => {
    const reportPath = join(OUT_DIR, `${name}.${run}.xml`);
    rmSync(reportPath, { force: true });
    const failed = await exec(pythonModuleCommand(pm.tool, tools, 'pytest', [...markers, `--junitxml=${reportPath}`]), `${run} run`);
    if (failed) return { failed };
    if (!existsSync(reportPath)) return { failed: fail(`the ${run} run wrote no JUnit XML report (${reportPath})`) };
    try {
      return { executed: junitExecutedTests(junitCounts(readFileSync(reportPath, 'utf8'))) };
    } catch (error) {
      return { failed: fail(`the ${run} run's JUnit XML report: ${error instanceof Error ? error.message : error}`) };
    }
  };
  const smokeStarted = performance.now();
  const smoke = await countedRun(['-m', 'smoke'], 'smoke');
  const smokeSeconds = Number(((performance.now() - smokeStarted) / 1000).toFixed(1));
  if (smoke.failed) return smoke.failed;
  // The full run alone must write the reports its options promise (R-P12).
  const reportOutputs = pythonReportOutputs(selection.choices);
  for (const output of reportOutputs) rmSync(join(projectDir, output.path), { recursive: true, force: true });
  const full = await countedRun([], 'full');
  if (full.failed) return full.failed;
  for (const output of reportOutputs) {
    const path = join(projectDir, output.path);
    const stat = existsSync(path) ? statSync(path) : undefined;
    const found = stat?.isFile()
      ? { type: 'file' }
      : stat?.isDirectory()
        ? { type: 'directory', entries: readdirSync(path).length }
        : stat
          ? { type: 'other' }
          : undefined;
    const problem = reportOutputProblem(output, found, full.executed);
    if (problem) return fail(problem);
  }
  counts.push(`smoke: ${smoke.executed} tests (${smokeSeconds}s)`, `full: ${full.executed} tests`);
  if (reportOutputs.length > 0) counts.push(`reports: ${reportOutputs.map((o) => o.path).join(', ')}`);
  const countProblem = nodeCountProblem(expect, smoke.executed, full.executed);
  if (countProblem) return fail(countProblem);
  const examples = selection.project?.includeExamples !== false;
  if (tags.length > 0) {
    // RI-9d-5: no tagged test may run (or skip) in the smoke and full runs; their node ids map to JUnit test cases.
    const collect = pythonModuleCommand(pm.tool, tools, 'pytest', ['--collect-only', '-q', ...pythonTaggedRunArgs(tags, pyproject)]);
    const shown = probeSync(collect.command, collect.args, { cwd: projectDir, env, encoding: 'utf8' });
    appendLog(logPath, `> ${collect.command} ${collect.args.join(' ')}\n${shown.stdout ?? ''}${shown.stderr ?? ''}`);
    // Exit status 5: no test collected (a project without examples).
    if (shown.error || (shown.status !== 0 && shown.status !== 5)) {
      return fail(`collecting the tagged tests failed (${shown.error?.message ?? `exit code ${shown.status}`})`);
    }
    const tagged = collectedNodeIds(shown.stdout);
    const collectionProblem = taggedCollectionProblem(tagged.length, tags, examples);
    if (collectionProblem) return fail(collectionProblem);
    for (const run of ['smoke', 'full']) {
      const problem = taggedLeakProblem(tagged, readFileSync(join(OUT_DIR, `${name}.${run}.xml`), 'utf8'), run);
      if (problem) return fail(problem);
    }
    counts.push(`tagged (${tags.join(', ')}): ${tagged.length} tests, none in smoke/full`);
  }
  if (expect?.docker) {
    if (RUN_DOCKER) {
      // The command line's -m wins over the project's addopts filter.
      const docker = await countedRun(pythonTaggedRunArgs(['docker'], pyproject), 'docker');
      if (docker.failed) return docker.failed;
      counts.push(`docker: ${docker.executed} tests`);
      const runProblem = taggedRunCountProblem('docker', docker.executed, examples);
      if (runProblem) return fail(runProblem);
    } else {
      console.log('  docker run skipped (HARNESS_DOCKER not set)');
      counts.push('docker run skipped');
    }
  }
  if (expect?.a11y) {
    // axe-core against the demo pages, in the browser of the other runs (as the Java a11y run).
    const a11y = await countedRun(pythonTaggedRunArgs(['a11y'], pyproject), 'a11y');
    if (a11y.failed) return a11y.failed;
    counts.push(`a11y: ${a11y.executed} tests`);
    const runProblem = taggedRunCountProblem('a11y', a11y.executed, examples);
    if (runProblem) return fail(runProblem);
  }
  // Plan 9i (N4): the install and the first smoke run feed catalog/python/build-time.json (harness/build-times.mjs).
  return {
    result: 'PASS',
    note: `${channel}, ${counts.join(', ')}`,
    pythonTiming: { packageManager: pm.tool, installSeconds, smokeSeconds },
  };
}

/**
 * The dotnet SDK the global.json of a generated C# project selects (`dotnet --version` in the project folder), or a
 * reason to skip: no SDK, or none matching global.json.
 */
function dotnetSdkFor(projectDir, env) {
  const dotnet = dotnetExecutable(env);
  const result = probeSync(dotnet, ['--version'], { cwd: projectDir, env, encoding: 'utf8' });
  if (result.error) return { skip: `the .NET SDK did not run (${dotnet}: ${result.error.message}); set HARNESS_DOTNET or put dotnet on PATH` };
  if (result.status !== 0) {
    const reason = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim().split(/\r?\n/).find((l) => l.trim() !== '') ?? `exit code ${result.status}`;
    return { skip: `no .NET SDK matches the project's global.json (${dotnet} --version: ${reason})` };
  }
  return { dotnet, version: result.stdout.trim() };
}

/** Runs a C# combo (plan 10a, section 5.3; see the header). */
async function runCsharpCombo(name) {
  const { selection, expect } = readCombo(join(COMBOS_DIR, `${name}.json`));
  const problems = csharpExpectProblems(expect, selection.choices);
  if (problems.length > 0) return { result: 'FAIL', note: problems.join('; ') };
  if (selection.project?.artifactId !== name) {
    return { result: 'FAIL', note: `project.artifactId must equal the combo name "${name}"` };
  }
  const projectDir = join(OUT_DIR, name);
  const logPath = join(OUT_DIR, `${name}.log`);
  rmSync(projectDir, { recursive: true, force: true });
  rmSync(logPath, { force: true });
  mkdirSync(OUT_DIR, { recursive: true });
  const selectionPath = join(OUT_DIR, `${name}.selection.json`);
  writeFileSync(selectionPath, `${JSON.stringify(selection, null, 2)}\n`);
  const generated = await runLogged(process.execPath, [CLI, 'generate', '--selection', selectionPath, '--out', OUT_DIR], { cwd: REPO_ROOT }, logPath);
  if (generated.code !== 0) return { result: 'FAIL', note: 'generation failed', logPath };
  const fail = (note) => ({ result: 'FAIL', note, logPath });

  if (GITLEAKS) {
    const scan = await runLogged(GITLEAKS, ['dir', projectDir, '--no-banner', '--redact'], { cwd: projectDir }, logPath);
    if (scan.code !== 0) {
      return fail(scan.error ? `gitleaks did not run: ${scan.error}` : `gitleaks found secrets in the generated project (exit code ${scan.code})`);
    }
  }
  const harnessDotnet = process.env.HARNESS_DOTNET ? resolvePath(process.env.HARNESS_DOTNET) : undefined;
  const baseEnv = dotnetEnvironment({ ...process.env, ...(harnessDotnet ? { HARNESS_DOTNET: harnessDotnet } : {}) });
  const sdk = dotnetSdkFor(projectDir, baseEnv);
  if (sdk.skip) {
    return REQUIRE_ALL
      ? fail(`would SKIP, but HARNESS_REQUIRE_ALL=1 requires every combo to run: ${sdk.skip}`)
      : { result: 'SKIP', note: sdk.skip, logPath };
  }
  // QA 10a L-7: the SDK in the console, the log and every note (a PASS lists it first), so a version drift shows.
  console.log(`  .NET SDK ${sdk.version} (${sdk.dotnet})`);
  appendLog(logPath, `--- .NET SDK ${sdk.version} (${sdk.dotnet})`);
  const failWithSdk = (note) => fail(`${note} (.NET SDK ${sdk.version})`);
  // An empty browsers directory: the runs prove PW_CHANNEL is honoured, no downloaded Chromium can stand in for it.
  const browsersDir = join(OUT_DIR, `${name}.browsers`);
  rmSync(browsersDir, { recursive: true, force: true });
  mkdirSync(browsersDir, { recursive: true });
  try {
    return await runCsharpProject({ name, expect, selection, sdk, baseEnv, projectDir, logPath, browsersDir, fail: failWithSdk });
  } finally {
    rmSync(browsersDir, { recursive: true, force: true });
  }
}

/** The dotnet part of `runCsharpCombo`, in the generated project `projectDir`. */
async function runCsharpProject({ name, expect, selection, sdk, baseEnv, projectDir, logPath, browsersDir, fail }) {
  const channel = process.env.PW_CHANNEL ?? defaultBrowserChannel(process.platform);
  const selenium = usesSelenium(selection.choices);
  const webDriver = selenium ? seleniumBrowser({ ...process.env, PW_CHANNEL: channel }) : undefined;
  // The Playwright hooks of Reqnroll read BROWSER: the main runs use chromium with the PW_CHANNEL channel, as below.
  const reqnrollPlaywright = usesReqnroll(selection.choices) && (selection.choices?.web ?? []).includes('playwright');
  const mainBrowser = webDriver ?? (reqnrollPlaywright ? 'chromium' : undefined);
  const env = { ...baseEnv, ENV: 'dev', PW_CHANNEL: channel, PLAYWRIGHT_BROWSERS_PATH: browsersDir, ...(mainBrowser ? { BROWSER: mainBrowser } : {}) };
  const exec = async (args, run, runEnv = env) => {
    const outcome = await runLogged(sdk.dotnet, args, { cwd: projectDir, env: runEnv }, logPath);
    const problem = dotnetExitProblem(outcome, run);
    return problem ? fail(problem) : undefined;
  };
  const counts = [`.NET SDK ${sdk.version}`];
  const testDirs = testProjectDirs(projectDir);
  if (testDirs.length === 0) return fail('the project has no test project (tests/<Name>.Tests/*.csproj)');
  const tfm = targetFrameworkOf(readFileSync(join(projectDir, 'Directory.Build.props'), 'utf8'));
  if (!tfm) return fail('Directory.Build.props names no TargetFramework');
  if ((selection.choices?.reports ?? []).includes('reportportal')) {
    // Before the first test run: these variables override ReportPortal.json ("enabled": false) in every run (R-C304).
    const registryProblem = reportPortalRegistryProblem();
    if (registryProblem) return fail(registryProblem);
  }

  const restoreStarted = performance.now();
  const restored = await exec(['restore', '--disable-build-servers'], 'dotnet restore');
  if (restored) return restored;
  const restoreSeconds = Number(((performance.now() - restoreStarted) / 1000).toFixed(1));
  // Licence policy (section 2): every package of the resolved graph of every test project; the non-OSI exceptions only
  // with their restrictive option chosen.
  const chosenOptions = new Set(Object.values(selection.choices ?? {}).flat());
  const licenceCounts = [];
  for (const dir of testDirs) {
    const assets = JSON.parse(readFileSync(join(projectDir, dir, 'obj', 'project.assets.json'), 'utf8'));
    const audit = auditAssets(assets, assetsPackagesFolder(assets), tfm, chosenOptions);
    appendLog(logPath, `> nuget-licence-audit ${dir}\n${audit.packages.map((p) => `${p.problem ? 'DENY' : 'ok  '} ${p.id} ${p.version}: ${p.licence}`).join('\n')}\n`);
    if (audit.problems.length > 0) return fail(`licence audit: ${audit.problems.join('; ')}`);
    licenceCounts.push(testDirs.length > 1 ? `${basename(dir)} ${audit.packages.length}` : `${audit.packages.length}`);
  }
  counts.push(`licences: ${licenceCounts.join(', ')} packages allowed`);
  const buildStarted = performance.now();
  const built = await exec(dotnetBuildArgs(), 'dotnet build -warnaserror');
  if (built) return built;
  const buildSeconds = Number(((performance.now() - buildStarted) / 1000).toFixed(1));
  const formatted = await exec(['format', '--verify-no-changes', '--no-restore'], 'dotnet format --verify-no-changes');
  if (formatted) return formatted;
  counts.push('build -warnaserror, format clean');

  // A counted run: its own results directory outside the project, the executed tests from its JUnit XML.
  const countedRun = async (run, { filter, settings = [], runEnv = env }) => {
    const resultsDir = join(OUT_DIR, `${name}.${run}`);
    rmSync(resultsDir, { recursive: true, force: true });
    const failed = await exec(dotnetTestArgs({ filter, resultsDir, settings }), `${run} run`, runEnv);
    if (failed) return { failed };
    try {
      const reports = junitReportsIn(resultsDir).map((path) => readFileSync(path, 'utf8'));
      return { executed: csharpExecutedTests(reports), scenarios: reqnrollScenarios(reports) };
    } catch (error) {
      return { failed: fail(`the ${run} run's JUnit XML report: ${error instanceof Error ? error.message : error}`) };
    }
  };
  // The test project with Playwright's script: the main one, or with multi the API tests of Playwright's request API.
  const playwrightDir = testDirs.find((dir) => existsSync(join(projectDir, dir, 'bin', 'Debug', tfm, 'playwright.ps1')));
  const playwright = playwrightDir !== undefined;
  const smokeFilter = csharpSmokeFilter(selection.choices);
  // The main runs use Playwright's chromium name with the PW_CHANNEL channel (Directory.Build.props), whatever the first
  // browser of the browsers step is; the other browsers get runs of their own below.
  const mainSettings = playwright ? ['Playwright.BrowserName=chromium'] : [];
  const testcontainers = (selection.choices?.db ?? []).includes('testcontainers');
  // Plan 10h: the Docker and Cloud tests stay out of the runs without filter (Directory.Build.props); the Docker ones run
  // last.
  const gated = csharpGatedCategories(readFileSync(join(projectDir, 'Directory.Build.props'), 'utf8'));
  if (Boolean(expect?.docker) !== gated.includes('Docker')) {
    return fail(`expect.docker must be set exactly when Directory.Build.props leaves Docker tests out (gated: ${gated.join(', ') || 'none'})`);
  }
  // The Docker daemon's clock in Unix seconds (R-C270): docker events counts in it. A paused engine of Docker Desktop shows
  // the time of the pause and never answers docker events, so it is resumed first (R-C285).
  const daemonSeconds = () => {
    probeSync('docker', DOCKER_WAKE_ARGS, { encoding: 'utf8' });
    const info = probeSync('docker', DOCKER_SYSTEM_TIME_ARGS, { encoding: 'utf8' });
    return info.status === 0 ? dockerSystemSeconds(info.stdout) : undefined;
  };
  // From here to the Docker run no test may start a container (checked below with docker events); 1 s early for the
  // rounding of the daemon's clock.
  const watchContainers = testcontainers && RUN_DOCKER;
  const noContainersSince = watchContainers ? daemonSeconds() : undefined;
  if (watchContainers && noContainersSince === undefined) return fail(`docker ${DOCKER_SYSTEM_TIME_ARGS.join(' ')} printed no time`);
  const smokeStarted = performance.now();
  const smoke = await countedRun('smoke', { filter: smokeFilter, settings: mainSettings });
  const smokeSeconds = Number(((performance.now() - smokeStarted) / 1000).toFixed(1));
  if (smoke.failed) return smoke.failed;
  const allure = (selection.choices?.reports ?? []).includes('allure');
  const allureDirs = testDirs.map((dir) => join(projectDir, dir, 'bin', 'Debug', tfm, 'allure-results'));
  for (const dir of allureDirs) rmSync(dir, { recursive: true, force: true });
  const full = await countedRun('full', { filter: csharpFullFilter(selection.choices, gated), settings: mainSettings });
  if (full.failed) return full.failed;
  counts.push(`smoke: ${smoke.executed} tests (${smokeSeconds}s)`, `full: ${full.executed} tests`);
  const countProblem = nodeCountProblem(expect, smoke.executed, full.executed);
  if (countProblem) return fail(countProblem);
  if (allure && full.executed > 0) {
    // Allure.NUnit writes a result per test, also for the descendants of BaseTest without an attribute of their own;
    // without tests (no examples) it writes no folder. With multi every test project writes its own (plan 10b).
    const results = allureDirs.reduce((sum, dir) => sum + (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('-result.json')).length : 0), 0);
    if (results < full.executed) return fail(`allure-results holds ${results} results, fewer than the ${full.executed} tests of the full run (${allureDirs.join(', ')})`);
    counts.push('allure-results');
  }
  const secretCheck = allureSecretCheck(selection.choices, tfm);
  if (secretCheck) {
    // Allure.Reqnroll writes a result per scenario, none for the test classes next to them (plan v3, R-C377).
    const results = allureDirs.reduce((sum, dir) => sum + (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('-result.json')).length : 0), 0);
    if (results !== full.scenarios || results === 0) return fail(`allure-results holds ${results} results, expected one per scenario of the full run (${full.scenarios})`);
    counts.push(`allure-results: ${results} scenarios`);
    const failed = await runSecretCheck({ name, check: secretCheck, projectDir, testDir: testDirs[0], exec, env, logPath, sdk, fail });
    if (failed) return failed;
    counts.push('secret check: no secret in allure-results');
  }
  if ((selection.choices?.reports ?? []).includes('reportportal')) {
    // Plan 10e, R-C304: the ReportPortal extension loads (Directory.Build.targets, agent-net-nunit#100): switched on
    // without a server URL it stops the run, while the runs above (ReportPortal.json "enabled": false) passed. Only
    // that failure counts: the run's own part of the log must name the missing Server:Url.
    // env has no RP_* variable (dotnetEnvironment): only RP_ENABLED is set.
    const rpEnv = { ...env, RP_ENABLED: 'true' };
    const resultsDir = join(OUT_DIR, `${name}.reportportal`);
    rmSync(resultsDir, { recursive: true, force: true });
    const args = dotnetTestArgs({ filter: smokeFilter, resultsDir, settings: mainSettings });
    const logStart = statSync(logPath).size;
    const loaded = await runLogged(sdk.dotnet, args, { cwd: projectDir, env: rpEnv }, logPath);
    const rpLog = readFileSync(logPath).subarray(logStart).toString('utf8');
    const rpProblem = reportPortalLoadProblem(loaded, rpLog, selection.choices.runner[0]);
    if (rpProblem) return fail(rpProblem);
    counts.push('ReportPortal loads');
  }
  const downloads = csharpBrowserRuns(selection.choices);
  if (downloads.length > 0 && selenium) {
    if (playwrightDownloadsAllowed(process.env)) {
      for (const other of downloads) {
        const run = await countedRun(other, { filter: smokeFilter, runEnv: { ...env, BROWSER: other } });
        if (run.failed) return run.failed;
        if (run.executed !== smoke.executed) return fail(`the ${other} smoke run executed ${run.executed} tests, the smoke run ${smoke.executed}`);
      }
      counts.push(`smoke in ${downloads.join(', ')}`);
    } else {
      console.log(`  ${downloads.join(', ')} runs skipped (downloads only on CI or with HARNESS_PLAYWRIGHT_INSTALL=1)`);
      counts.push(`${downloads.join(', ')} runs skipped`);
    }
  } else if (downloads.length > 0 && playwright) {
    if (playwrightDownloadsAllowed(process.env)) {
      const script = join(projectDir, playwrightDir, 'bin', 'Debug', tfm, 'playwright.ps1');
      // Playwright's own browsers, no channel; in the CI cache folder when there is one.
      const browserEnv = { ...env, PW_CHANNEL: '', PLAYWRIGHT_BROWSERS_PATH: downloadedBrowsersPath(process.env, browsersDir) };
      const installed = await runLogged('pwsh', playwrightInstallArgs(script, downloads), { cwd: projectDir, env: browserEnv }, logPath);
      if (installed.code !== 0) return fail(installed.error ? `pwsh: ${installed.error}` : `playwright.ps1 install ${downloads.join(' ')}: exit code ${installed.code}`);
      for (const browser of downloads) {
        // The Reqnroll hooks launch the browser themselves (Hooks/PlaywrightHost.cs) and read it from BROWSER.
        const run = usesReqnroll(selection.choices)
          ? await countedRun(browser, { filter: smokeFilter, runEnv: { ...browserEnv, BROWSER: browser } })
          : await countedRun(browser, { filter: smokeFilter, settings: [`Playwright.BrowserName=${browser}`], runEnv: browserEnv });
        if (run.failed) return run.failed;
        if (run.executed !== smoke.executed) return fail(`the ${browser} smoke run executed ${run.executed} tests, the smoke run ${smoke.executed}`);
      }
      counts.push(`smoke in ${downloads.join(', ')}`);
    } else {
      console.log(`  ${downloads.join(', ')} runs skipped (downloads only on CI or with HARNESS_PLAYWRIGHT_INSTALL=1)`);
      counts.push(`${downloads.join(', ')} runs skipped`);
    }
  }
  if (seleniumChromeRun(selection.choices, webDriver)) {
    if (chromeInstalled(process.platform, process.env, existsSync) || playwrightDownloadsAllowed(process.env)) {
      const run = await countedRun('chrome', { filter: smokeFilter, runEnv: { ...env, BROWSER: 'chrome' } });
      if (run.failed) return run.failed;
      if (run.executed !== smoke.executed) return fail(`the chrome smoke run executed ${run.executed} tests, the smoke run ${smoke.executed}`);
      counts.push('smoke in chrome');
    } else {
      console.log('  chrome run skipped (Chrome is not installed; downloads only on CI or with HARNESS_PLAYWRIGHT_INSTALL=1)');
      counts.push('chrome run skipped');
    }
  }
  const evidenceCheck = reqnrollEvidenceCheck(selection.choices, tfm);
  const featuresDir = testDirs.map((dir) => join(projectDir, dir, 'Features')).find((dir) => existsSync(join(dir, 'Login.feature')));
  if (evidenceCheck && featuresDir) {
    // With Allure.Reqnroll the run has a token, so the results must leave a Playwright trace out (R-C376).
    const allureDir = secretCheck ? join(projectDir, testDirs[0], secretCheck.published) : undefined;
    const evidenceEnv = allureDir ? { ...env, ALLURE_TOKEN: 'harness-not-a-token' } : env;
    const failed = await runEvidenceCheck({ name, check: evidenceCheck, projectDir, featuresDir, exec, env: evidenceEnv, logPath, sdk, fail, allureDir });
    if (failed) return failed;
    counts.push(`evidence check: ${evidenceCheck.rows} failed rows kept and attached ${evidenceCheck.extensions.join(' + ')}`);
  }
  if (testcontainers) {
    // A plain `dotnet test` (10d-int expert): it must pass with the full run's tests and start no container. Without a
    // Docker daemon a start skips or fails its test; with one (HARNESS_DOCKER) docker events must list no Testcontainers
    // container created since the smoke run.
    const unfiltered = await countedRun('unfiltered', { settings: mainSettings });
    if (unfiltered.failed) return unfiltered.failed;
    const unfilteredProblem = csharpUnfilteredRunProblem({ executed: unfiltered.executed, full: full.executed });
    if (unfilteredProblem) return fail(unfilteredProblem);
    counts.push(`unfiltered: ${unfiltered.executed} tests`);
    if (RUN_DOCKER) {
      // A container of another Testcontainers user of this Docker daemon in the same minutes is a false alarm: the
      // harness lock keeps out other harness runs only.
      const until = daemonSeconds();
      if (until === undefined) return fail(`docker ${DOCKER_SYSTEM_TIME_ARGS.join(' ')} printed no time`);
      const created = probeSync('docker', testcontainersCreatedArgs(noContainersSince - 1, until + 1), { encoding: 'utf8' });
      appendLog(logPath, `> docker events: Testcontainers containers created since ${noContainersSince} (exit ${created.status})\n${created.stdout ?? ''}${created.stderr ?? ''}\n`);
      if (created.status !== 0) return fail(`docker events failed (exit code ${created.status})`);
      const ids = (created.stdout ?? '').split(/\s+/).filter(Boolean);
      if (ids.length > 0) return fail(`the smoke, full and unfiltered runs started ${ids.length} Testcontainers containers (${ids.join(', ')})`);
      counts.push('no container without the Docker filter');
    }
  }
  if (expect?.docker) {
    if (RUN_DOCKER) {
      const docker = await countedRun('docker', {
        filter: csharpCategoryFilter(selection.choices, 'Docker'), settings: mainSettings, runEnv: { ...env, REQUIRE_DOCKER: '1' },
      });
      if (docker.failed) return docker.failed;
      if (expect.dockerTests === undefined && docker.executed === 0) return fail('the docker run executed no test');
      if (expect.dockerTests !== undefined && docker.executed !== expect.dockerTests) {
        return fail(`the docker run executed ${docker.executed} tests, expected exactly ${expect.dockerTests}`);
      }
      counts.push(`docker: ${docker.executed} tests`);
    } else {
      console.log('  docker run skipped (HARNESS_DOCKER not set)');
      counts.push('docker run skipped');
    }
  }
  const containerFiles = existsSync(join(projectDir, 'Dockerfile'));
  if (Boolean(expect?.container) !== containerFiles) {
    return fail(`expect.container must be set exactly when the project has a Dockerfile (Dockerfile: ${containerFiles ? 'yes' : 'no'})`);
  }
  if (containerFiles) {
    if (RUN_DOCKER) {
      if (existsSync(join(projectDir, 'compose.yaml'))) {
        const config = await runLogged('docker', ['compose', 'config', '-q'], { cwd: projectDir }, logPath);
        if (config.code !== 0) return fail(`docker compose config failed (exit code ${config.code})`);
      }
      const problem = await containerSmoke(`harness-${name}`, ['--init', '--ipc=host'], projectDir, logPath);
      if (problem) return fail(problem);
      counts.push('container: smoke passed');
    } else {
      console.log('  container check skipped (HARNESS_DOCKER not set)');
      counts.push('container check skipped');
    }
  }
  return { result: 'PASS', note: `${webDriver ? `BROWSER=${webDriver}` : channel}, ${counts.join(', ')}`, csharpTiming: { restoreSeconds, buildSeconds, smokeSeconds } };
}

/**
 * Review 10g item 4 (R-C187): adds the feature of the evidence check next to Features/Login.feature, runs only its tag
 * (both rows must fail) and checks the evidence; returns the failed result, or undefined. The feature is removed in any
 * case and the project is rebuilt without it.
 */
async function runEvidenceCheck({ name, check, projectDir, featuresDir, exec, env, logPath, sdk, fail, allureDir }) {
  const feature = join(featuresDir, 'HarnessEvidenceCheck.feature');
  const evidenceDir = join(dirname(featuresDir), check.folder);
  const resultsDir = join(OUT_DIR, `${name}.evidence`);
  rmSync(evidenceDir, { recursive: true, force: true });
  if (allureDir) rmSync(allureDir, { recursive: true, force: true });
  rmSync(resultsDir, { recursive: true, force: true });
  writeFileSync(feature, EVIDENCE_CHECK_FEATURE);
  let problem;
  try {
    const built = await exec(dotnetBuildArgs(), 'dotnet build with the evidence check');
    if (built) return built;
    const outcome = await runLogged(sdk.dotnet, dotnetTestArgs({ filter: check.filter, resultsDir }), { cwd: projectDir, env }, logPath);
    if (outcome.error) return fail(`the evidence check run: ${outcome.error instanceof Error ? outcome.error.message : outcome.error}`);
    if (outcome.code === 0) return fail('the evidence check run passed: its rows must fail');
    const reports = existsSync(resultsDir) ? readdirSync(resultsDir) : [];
    const read = (file) => readFileSync(join(resultsDir, file), 'utf8');
    problem = evidenceCheckProblem(check, {
      files: existsSync(evidenceDir) ? readdirSync(evidenceDir) : [],
      failed: junitFailedTests(reports.filter((file) => file.endsWith('.junit.xml')).map(read)),
      attached: trxFailedResultFiles(reports.filter((file) => file.endsWith('.trx')).map(read)),
    });
    if (allureDir) problem ??= allureEvidenceProblem(check, existsSync(allureDir) ? readdirSync(allureDir) : []);
  } catch (error) {
    problem = `the evidence check: ${error instanceof Error ? error.message : error}`;
  } finally {
    rmSync(feature, { force: true });
  }
  if (problem) return fail(problem);
  return exec(dotnetBuildArgs(), 'dotnet build after the evidence check');
}

/**
 * Plan v3 (R-C375): adds the feature and the step definitions of the secret check to the test project, runs only its tag
 * (the row must fail) and searches the Allure results for its secrets; returns the failed result, or undefined. Both
 * files are removed in any case and the project is rebuilt without them.
 */
async function runSecretCheck({ name, check, projectDir, testDir, exec, env, logPath, sdk, fail }) {
  const root = join(projectDir, testDir);
  const feature = join(root, 'Features', 'HarnessSecretCheck.feature');
  const steps = join(root, 'StepDefinitions', 'HarnessSecretCheckSteps.cs');
  const published = join(root, check.published);
  const raw = join(root, check.raw);
  const resultsDir = join(OUT_DIR, `${name}.secret`);
  for (const dir of [published, resultsDir]) rmSync(dir, { recursive: true, force: true });
  let problem;
  try {
    mkdirSync(dirname(steps), { recursive: true });
    writeFileSync(feature, SECRET_CHECK_FEATURE);
    writeFileSync(steps, SECRET_CHECK_STEPS);
    const built = await exec(dotnetBuildArgs(), 'dotnet build with the secret check');
    if (built) return built;
    const runEnv = { ...env, [check.variable]: check.secrets.at(-1) };
    const outcome = await runLogged(sdk.dotnet, dotnetTestArgs({ filter: check.filter, resultsDir }), { cwd: projectDir, env: runEnv }, logPath);
    if (outcome.error) return fail(`the secret check run: ${outcome.error instanceof Error ? outcome.error.message : outcome.error}`);
    if (outcome.code === 0) return fail('the secret check run passed: its row must fail');
    const names = existsSync(published) ? readdirSync(published) : [];
    problem = allureSecretProblem(check, {
      files: Object.fromEntries(names.map((file) => [file, readFileSync(join(published, file), 'utf8')])),
      raw: existsSync(raw) ? readdirSync(raw) : [],
    });
  } catch (error) {
    problem = `the secret check: ${error instanceof Error ? error.message : error}`;
  } finally {
    rmSync(feature, { force: true });
    rmSync(steps, { force: true });
  }
  if (problem) return fail(problem);
  return exec(dotnetBuildArgs(), 'dotnet build after the secret check');
}

function allCombos() {
  return readdirSync(COMBOS_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.slice(0, -'.json'.length))
    .sort();
}

/**
 * QA QF-6 (R-P672): writes the probes of a failed combo that timed out or were refused to its log, and returns the log
 * path for the tail when the log belongs to this run (written since `startedAt`). A log left by an earlier run, when the
 * combo failed before resetting it, is replaced, not appended to.
 */
function writeProbeNotes(name, notes, startedAt) {
  const logPath = join(OUT_DIR, `${name}.log`);
  const current = existsSync(logPath) && statSync(logPath).mtimeMs >= startedAt;
  if (notes.length > 0) {
    mkdirSync(OUT_DIR, { recursive: true });
    (current ? appendFileSync : writeFileSync)(logPath, notes.map((note) => `--- ${note}`).join(''));
    return logPath;
  }
  return current ? logPath : undefined;
}

/** Runs the combo `name` once: its outcome with the seconds it took, printed as it ends. */
async function attemptCombo(name, timeoutMinutes, retry = false) {
  console.log(`> ${name} ...${retry ? ' (retry)' : ''}`);
  const started = performance.now();
  const startedAt = Date.now();
  comboStartedAt = startedAt;
  const guard = createComboGuard();
  let hung = false;
  let outcome;
  try {
    const language = comboLanguage(name);
    const run = language === 'typescript' ? runNodeCombo : language === 'python' ? runPythonCombo : language === 'csharp' ? runCsharpCombo : runCombo;
    const limited = await withTimeLimit(() => run(name), {
      ms: timeoutMinutes * 60_000,
      guard,
      kill: (pid) => stopProcesses(pid, `${name} did not finish in ${timeoutMinutes} min (HARNESS_COMBO_TIMEOUT_MINUTES)`, join(OUT_DIR, `${name}.log`)),
    });
    hung = limited.timedOut;
    if (limited.timedOut) {
      outcome = {
        result: 'FAIL',
        note: `timeout: still running after ${timeoutMinutes} min (HARNESS_COMBO_TIMEOUT_MINUTES), its processes were killed`,
      };
    } else {
      outcome = withCommandTimeouts(limited.outcome, guard.commandTimeouts);
    }
  } catch (error) {
    outcome = { result: 'FAIL', note: error instanceof Error ? error.message : String(error) };
  }
  hung ||= guard.probeHung || guard.commandTimeouts.length > 0;
  if (outcome.result === 'FAIL' && !outcome.logPath) {
    const logPath = writeProbeNotes(name, guard.notes, startedAt);
    if (logPath) outcome = { ...outcome, logPath };
  }
  if (outcome.note) outcome = { ...outcome, note: redact(outcome.note) };
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  console.log(`  ${outcome.result}${outcome.note ? ` (${outcome.note})` : ''} in ${seconds}s`);
  if (outcome.result === 'FAIL' && outcome.logPath) {
    console.log(`--- last ${LOG_TAIL_LINES} lines of ${outcome.logPath} ---\n${logTail(outcome.logPath)}\n---`);
  }
  return { ...outcome, seconds, hung };
}

async function main() {
  // Plan 9i (R-P642): minutes per combo before its processes are killed and it FAILs (0: no limit); the shard to run.
  let timeoutMinutes;
  let commandMinutes;
  let retries;
  let shard;
  try {
    timeoutMinutes = comboTimeoutMinutes();
    commandMinutes = commandTimeoutMinutes(timeoutMinutes);
    retries = comboRetries();
    shard = parseShard(process.env.HARNESS_SHARD);
  } catch (error) {
    // QA 9i follow-ups (R-P662): a settings error, not a combo failure: one line, no stack trace, exit code 2.
    console.error(`run-harness: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
  const available = allCombos();
  // Z3-10: without names on the command line, HARNESS_COMBOS (names separated by whitespace) is the list: the plan job
  // of ci.yml passes the affected combos this way, past the command-line limit of cmd.exe behind `npm run`.
  const requested = process.argv.length > 2 ? process.argv.slice(2) : combosFromEnv(process.env.HARNESS_COMBOS);
  const unknown = requested.filter((n) => !available.includes(n));
  if (unknown.length > 0) {
    console.error(`Unknown combo(s): ${unknown.join(', ')}. Available: ${available.join(', ')}`);
    return 1;
  }
  const listed = [...new Set(requested.length > 0 ? requested : available)];
  const names = shardCombos(listed, shard);
  if (shard) console.log(`shard ${shard.index}/${shard.count}: ${names.length} of ${listed.length} combos (HARNESS_SHARD)`);
  // QA 9i follow-ups (R-P663, R-P668): an empty list FAILs; an empty shard is a note, or an error in CI.
  const empty = nothingToRun(listed, names, shard, REQUIRE_ALL);
  if (empty?.error) {
    console.error(`run-harness: ${empty.error}`);
    return 1;
  }
  if (empty) {
    console.log(empty.note);
    return 0;
  }
  const lock = lockPath();
  if (lock) {
    await acquireLock(lock, { combos: names.length });
    console.log(`Harness lock: ${lock}`);
  } else {
    console.log('Harness lock off (HARNESS_LOCK)');
  }
  if (process.env.MAVEN_ARGS) console.log(`MAVEN_ARGS: ${process.env.MAVEN_ARGS}`);
  console.log(GITLEAKS ? `Secret scan: ${GITLEAKS}` : 'Secret scan skipped: HARNESS_GITLEAKS not set (not a SKIP; the combos still run)');
  console.log(
    timeoutMinutes > 0
      ? `Time limit per combo: ${timeoutMinutes} min (HARNESS_COMBO_TIMEOUT_MINUTES)`
      : 'Time limit per combo off (HARNESS_COMBO_TIMEOUT_MINUTES)',
  );
  commandLimitMs = commandMinutes * 60_000;
  console.log(`Time limit per command: ${commandMinutes > 0 ? `${commandMinutes} min` : 'off'} (HARNESS_COMMAND_TIMEOUT_MINUTES); retries per failed combo: ${retries} (HARNESS_RETRIES)`);

  removeStacks(STACKS_DIR);
  installHooks(STACK_HOOKS);

  const rows = [];
  const budget = retryBudget(retries);
  const results = join(OUT_DIR, 'results.json');
  writeResults(results, rows, { planned: names.length, shard, complete: false });
  for (const name of names) {
    // Files of an earlier run: those of this one are written only after a failure.
    for (const suffix of ['log', 'threads.log', 'attempt-1.log', 'attempt-1.threads.log']) rmSync(join(OUT_DIR, `${name}.${suffix}`), { force: true });
    const attempts = [await attemptCombo(name, timeoutMinutes)];
    if (budget.take(attempts[0])) {
      for (const suffix of ['log', 'threads.log']) {
        const path = join(OUT_DIR, `${name}.${suffix}`);
        if (existsSync(path)) renameSync(path, join(OUT_DIR, `${name}.attempt-1.${suffix}`));
      }
      attempts.push(await attemptCombo(name, timeoutMinutes, true));
    }
    const row = { name, ...combineAttempts(attempts) };
    if (row.result === 'FLAKY') console.log(`  FLAKY (${row.note})`);
    rows.push(row);
    writeResults(results, rows, { planned: names.length, shard, complete: rows.length === names.length });
  }

  const width = Math.max('combo'.length, ...rows.map((r) => r.name.length));
  console.log(`\n${'combo'.padEnd(width)} | result | seconds`);
  console.log(`${'-'.repeat(width)}-|--------|--------`);
  for (const r of rows) {
    console.log(`${r.name.padEnd(width)} | ${r.result.padEnd(6)} | ${r.seconds.padStart(7)}${r.note ? `  ${r.note}` : ''}`);
  }
  console.log(`\n${Object.entries(countResults(rows)).map(([result, count]) => `${result} ${count}`).join(', ')}`);
  reportToGitHub(rows);
  writeTimings(rows);
  return rows.some((r) => r.result === 'FAIL') ? 1 : 0;
}

/**
 * Writes `<out>/timings.json`: the duration of the first smoke run (`mvnw -B -q test -Psmoke -Denv=dev`, compile included)
 * of every passed combo, with the host it ran on. `harness/build-times.mjs` turns it into `catalog/java/build-time.json`.
 */
function writeTimings(rows) {
  const combos = Object.fromEntries(
    rows.filter((r) => r.result === 'PASS' && r.smokeSeconds !== undefined).map((r) => [r.name, r.smokeSeconds]),
  );
  const host = { os: `${process.platform}-${process.arch}`, cpus: availableParallelism(), node: process.version };
  // Plan 7i2: TypeScript combos under their own key (install and smoke seconds, package manager); Java stays in `combos`.
  const node = Object.fromEntries(rows.filter((r) => r.result === 'PASS' && r.nodeTiming !== undefined).map((r) => [r.name, r.nodeTiming]));
  const typescript = Object.keys(node).length === 0 ? {} : { typescript: node };
  // Plan 9i (N4): Python combos likewise under `python`.
  const py = Object.fromEntries(rows.filter((r) => r.result === 'PASS' && r.pythonTiming !== undefined).map((r) => [r.name, r.pythonTiming]));
  const python = Object.keys(py).length === 0 ? {} : { python: py };
  // Plans 10a, 10i: C# combos likewise under `csharp` (restore, build and first smoke-run seconds; build-times.mjs --language csharp).
  const cs = Object.fromEntries(rows.filter((r) => r.result === 'PASS' && r.csharpTiming !== undefined).map((r) => [r.name, r.csharpTiming]));
  const csharp = Object.keys(cs).length === 0 ? {} : { csharp: cs };
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(
    join(OUT_DIR, 'timings.json'),
    `${JSON.stringify({ command: `mvnw ${MAVEN_GOALS.join(' ')}`, host, combos, ...typescript, ...python, ...csharp }, null, 2)}\n`,
  );
}

const exitCode = await main();
process.exitCode = exitCode;
// Review R-5 (R-P669): a process of a timed-out combo that survived its kill would keep Node running after the summary,
// until the CI job times out (cancelled, not failed). The timer is unref'd, so it never delays a clean exit.
setTimeout(() => {
  console.error(`run-harness: processes the harness started are still running 30 s after the summary; exiting with code ${exitCode}`);
  process.exit(exitCode);
}, 30_000).unref();
