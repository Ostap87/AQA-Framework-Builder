# Research for plan 7f1d1: the Quality step for TypeScript (dependency updates, secret scanning, SonarQube)

Під час злиття в main: catalogVersion 2026.12.24 (у стеку було .19).

Probe run on 2026-12-19 (Windows 11, Node.js 24 through fnm; npm 11, pnpm 12 and Yarn 4 through Corepack; Docker
Desktop; Gitleaks 8.30.1; Microsoft Edge as the browser). Steps:

- A prototype project ran `@sonar/scan` 5.1.0 against a local SonarQube Community Build container (no Java installed:
  the scanner downloads a JRE from the server) and against an empty `SONAR_HOST_URL` (it then targets SonarQube Cloud).
- The pre-commit hook and the `gitleaks dir` scan ran on generated projects with and without a fake AWS key.
- Three generated projects ran install, `typecheck`, `lint` and `format:check` (where chosen) and the tests (see the
  "Перевірено" line of plan 7f1d1 in `docs/decisions.md`).

This is the first half of the Quality step. Stage 7f1d2 brings the stricter linting, Biome, Knip and Husky with
lint-staged.

## The Java step and its TypeScript analogs

| Java (`quality`) | TypeScript | Why |
|---|---|---|
| Checkstyle, PMD, SpotBugs, Spotless | ESLint + typescript-eslint, Prettier (plan 7a) | Already there; now in the group `checks` |
| Dependabot (`dependabot`) | `dependabot` — `.github/dependabot.yml` for the `npm` ecosystem (and `github-actions` with that CI) | Same service; the npm ecosystem also reads pnpm and Yarn lock files |
| Renovate (`renovate`) | `renovate` — `renovate.json` with `config:recommended` | Same bot, every code host |
| Gitleaks (`gitleaks`) | `gitleaks` 8.30.1 — `.gitleaks.toml`, `.githooks/pre-commit`, a CI job | Same binary and same hook as Java; no npm package |
| Sonar (`sonar`, Maven/Gradle plugin) | `sonar` — `@sonar/scan` 5.1.0 (bin `sonar-scanner-npm`), `sonar-project.properties`, a CI job | The official SonarScanner for npm; the old `sonarqube-scanner` package was renamed to `@sonar/scan` |

New groups of the `quality` step: `checks` (ESLint, Prettier), `updates` (Dependabot, Renovate), `platforms` (Sonar)
and `secrets` (Gitleaks), as for Java.

## Findings

- **Dependabot** works only on GitHub (`requiresAnyOf github`, alternative Renovate). One `npm` entry at the root
  covers single and multi (workspaces); minor and patch updates are grouped weekly, majors come separately. With GitHub
  Actions a `github-actions` entry is added.
- **Renovate** conflicts with Dependabot (duplicate pull requests). `config:recommended` already groups the
  typescript-eslint and Playwright monorepos and updates the `packageManager` field.
- **Gitleaks.** `gitleaks git --pre-commit --staged` scans the staged changes; without the binary the hook only warns,
  so a fresh clone can still commit, and the CI job is the gate. The hook is a POSIX `sh` script that Git for Windows
  runs with its own shell. It must be committed as executable (100755): the generator now writes `.githooks/*` with
  mode 0755, and `init-git.sh` / `init-git.ps1` set `core.hooksPath .githooks` (unless another hooks path is already
  set, then they warn) and record the bit with `git update-index --chmod=+x`.
  The CI job downloads the pinned release and checks its SHA-256, as Java does; the full history is fetched.
- **SonarQube.**
  - `@sonar/scan` reads `SONAR_TOKEN` and `SONAR_HOST_URL`; an empty `SONAR_HOST_URL` (a CI variable that exists but is
    blank) is taken as a URL and fails, so every CI script unsets empty `SONAR_HOST_URL` and `SONAR_ORGANIZATION`.
  - Without `sonar.projectKey` the scanner takes the `package.json` name; `SONAR_PROJECT_KEY` overrides it through
    `${SONAR_PROJECT_KEY:+-Dsonar.projectKey=...}`.
  - `sonar-project.properties` sets `sonar.sources` and `sonar.tests` to `.`, marks the spec files as tests
    (`sonar.test.inclusions` from the layout's test globs, so `multi` is covered) and excludes them, the reports,
    `node_modules` and generated code from the sources. No coverage: it means nothing in a test framework.
  - The job never runs on schedules (nightly) and runs only when `SONAR_TOKEN` exists. GitHub Actions, Azure Pipelines
    and GitLab run it on pull (merge) requests and manual runs, Bitbucket on pull requests only, CircleCI on every push,
    Jenkins on every non-timer build and TeamCity on every commit — each the same as its test trigger (README lists the
    chosen CIs).
- **CI specifics.**
  - Azure Pipelines maps `$(VAR)` into `env` and unsets values that are still the literal `$(VAR)`.
  - Jenkins: a `Sonar` stage after the tests (not on timer builds, only with `SONAR_CREDENTIALS_ID`, through
    `withCredentials`, so the Credentials Binding plugin is needed) and a secret-scan stage first.
  - TeamCity: project parameters (`env.SONAR_TOKEN` as a password), a `Sonar` build type with its own install step
    and a `SecretScan` build type that checks out on the agent (gitleaks needs the `.git` folder). Kotlin DSL strings
    write a literal `$` as `${'$'}`.
  - Bitbucket Pipelines: the `sonar` and `secrets` steps run in the pull-request pipeline only, as for Java.
  - CircleCI: the jobs run in the `tests` workflow, not in the nightly one.
  - GitLab CI/CD: rules `$CI_PIPELINE_SOURCE != "schedule" && $SONAR_TOKEN`; the secrets job clears the cache and
    `before_script` and marks the checkout as a safe directory.

## Rejected

- `sonarqube-scanner` (the old name of `@sonar/scan`; deprecated).
- Husky for the gitleaks hook: plan 7f1d2 adds Husky for lint-staged; the gitleaks hook stays a plain `.githooks`
  script, identical to Java, so it needs no npm install.
- Betterleaks and TruffleHog: newer or heavier; Gitleaks 8.x is what Java uses.
