# Plan 5a: Secrets Protection (improvement B4) Implementation Plan

> **Resume note (remove at the end):** branch `plan/5a-secrets-protection` (stacked on `plan/3l-domain-presets`). Status
> is tracked by the task checkboxes below; local gitleaks binary for checks: `C:\Dev\tools\gitleaks-8.30.1\gitleaks.exe`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Improvement B4 of `docs/improvements.md` — protection against committed secrets. A new optional **Gitleaks**
option in the Code quality step generates a gitleaks configuration, a pre-commit hook that `init-git` switches on, and a
secret-scan job in each of the seven CI configurations. The `.env.example` template (plan 3c2) stays as it is: names
only, `.env` git-ignored.

**Architecture:**
- **Catalog data:** option `catalog/java/options/quality/gitleaks.yaml` (group `secrets`, new in
  `steps/quality.yaml`), version 8.30.1, MIT, free, `module: root`, no Maven artifacts, template folder
  `quality-gitleaks`. `catalogVersion` 2026.12.21.
- **Templates:** `quality-gitleaks/.gitleaks.toml`, `quality-gitleaks/.githooks/pre-commit`; `core/init-git.ps1` and
  `core/init-git.sh` become Handlebars templates (`{{#if has.gitleaks}}` hook setup; byte-identical output without the
  option); a `secrets` job in the seven CI templates; README "Secret scanning".
- **Generator:** files under `.githooks/` are written executable (like `mvnw` and `*.sh`), so the hook keeps its mode in
  the ZIP. No option id in the generator (`has.gitleaks` comes from the option id).
- **Harness:** `HARNESS_GITLEAKS=<gitleaks binary>` scans every generated project before its Maven build (any finding
  FAILs the combo); expect key `gitHook` runs the generated `init-git` and, with gitleaks, checks that the hook blocks a
  commit with a fake key. The repository CI downloads the pinned gitleaks (checksum) on both harness runners.

**Tech Stack:** Handlebars templates, POSIX sh / PowerShell, CI YAML / Groovy / Kotlin DSL, Vitest, Maven harness.

**Spec and facts:**
- Research: `docs/research/2026-12-11-plan-5a-secrets-protection.md` (versions, licences, local scans, CI design,
  deferrals).
- Improvements list: `docs/improvements.md` (B4); decisions: `docs/decisions.md` ("План 5a").
- Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`. Process template: plans 3i–3l.

## Versions (verified 2026-12-11)

| Option | Tool | License |
|---|---|---|
| `gitleaks` | gitleaks **8.30.1** (Linux x64 tarball SHA-256 `551f6fc8…f2470eb`) | MIT |

## Global Constraints

- `packages/engine` and `packages/generator` stay pure; the purity test keeps passing.
- The catalog is data: no option id in engine, generator or app logic. Templates test only `has.<flag>`.
- A selection without the new option generates the same files as before apart from `catalogVersion`.
- Every harness combo passes `mvnw test -Psmoke -Denv=dev` with no external service. The browser ZIP equals the CLI ZIP.
- Every new catalog text has `en` and `uk`.
- Generated CI YAML stays valid against the official schemas (GitHub, GitLab, Bitbucket, CircleCI; Azure parses) and the
  TeamCity Kotlin DSL compiles.

## Rulings

- **R-P1 — gitleaks, run as the pinned release binary.** gitleaks 8.30.1 (MIT, single binary, no runtime) is the
  scanner. gitleaks-action is not used: it needs a licence key for organisation repositories. The Docker image is not
  used as a CI job image either: entrypoint handling differs per CI. Every CI job downloads the Linux x64 tarball of the
  GitHub release, checks the pinned SHA-256 and runs it. gitleaks is in security-patch-only mode; Betterleaks (its
  successor) is deferred until a stable v2.
- **R-P2 — option in the Code quality step, own group.** `gitleaks` is a multi-select option of the `quality` step in a
  new group `secrets` ("Secret scanning"), not selected by default (it adds a hook developers must install a tool for).
  It needs no VCS host or CI: without a CI it generates the config and the hook only.
- **R-P3 — a plain Git hook, not the pre-commit framework.** `.githooks/pre-commit` is POSIX `sh` (Git for Windows runs
  hooks with its own `sh`, so it works on Windows and Linux without Python or Go). `init-git` sets `core.hooksPath` to
  `.githooks` unless the repository already has a hooks path (then it prints how to add the hook). The hook runs
  `gitleaks git --pre-commit --staged --redact --verbose`; when gitleaks is not on PATH it prints a warning and lets the
  commit through — the CI job is the gate, and a fresh clone without gitleaks can still commit. `git commit --no-verify`
  skips it once. The README shows the pre-commit framework snippet as an alternative (not generated: it cannot coexist
  with `core.hooksPath`).
- **R-P4 — `.gitleaks.toml` extends the default rules; the allowlist is build output only.** The scan of all 201
  generated projects of the 3l harness found nothing outside `target/`. `.env.example` is **not** allowlisted: it holds
  names only, so a finding there is a real secret. False positives are handled with `gitleaks:allow`, `.gitleaksignore`
  or a project allowlist (README).
- **R-P5 — the CI job scans the full history.** `gitleaks git` reads `git log -p`, so each job fetches the whole history
  (shallow clones would hide old commits) and runs on pull requests, pushes and manual runs, not on the nightly schedule.
  GitLab and Bitbucket mark the checkout as a `safe.directory` (the `cimg/openjdk` user differs from the clone owner).
  A large history can be limited with `--log-opts` or a baseline (README).
- **R-P6 — init-git scripts become templates.** `init-git.ps1` / `init-git.sh` turn into `.hbs` files whose output is
  byte-identical without the option; with it they set the hooks path and record the executable bit of
  `.githooks/pre-commit`. The generator marks files under `.githooks/` executable (path rule, no option id).
- **R-P7 — verification without a mandatory gitleaks install.** A generator test scans generated projects (broad
  selections) for common secret patterns. The harness scans every generated project with the real gitleaks when
  `HARNESS_GITLEAKS` names the binary (the repository CI downloads the pinned one on Linux and Windows) and prints
  "secret scan skipped" otherwise (not a combo SKIP, so `HARNESS_REQUIRE_ALL` is unaffected). The `gitHook` expect key
  runs the generated `init-git` (always) and, with gitleaks, checks that the hook blocks a commit with a fake AWS key.
- **R-P8 — fix found during verification: CircleCI nightly job list.** Validating the generated CircleCI configs
  against the schema showed that plan 3j's `nightly-regression` workflow was invalid YAML when non-functional checks and
  a browser matrix were both selected (`- nonfunctional` was written before the matrix block of the tests job). The
  matrix block now comes first; a generator test parses that combination. Selections without both are unchanged.

## Review Focus

- No diff for selections without `gitleaks` apart from `catalogVersion` (init-git output byte-identical).
- The seven CI jobs use the same version and checksum as the catalog (a test compares them).
- The hook never blocks a commit when gitleaks is missing; it blocks one with a finding.

## Tasks

### Task 1: Research
- [x] Versions, licences, local scan of the 3l harness projects, CI design (research doc).

### Task 2: Catalog, templates, generator (TDD)
- [x] Tests first: files, executable hook, init-git output, CI jobs, version/checksum consistency, secret patterns.
- [x] Option `gitleaks`, group `secrets`, `catalogVersion` 2026.12.21.
- [x] `quality-gitleaks` templates, init-git `.hbs`, `.githooks/` executable, README section.
- [x] `secrets` job in GitHub Actions, GitLab CI, Bitbucket, CircleCI, Azure Pipelines, Jenkins, TeamCity.
- [x] CircleCI nightly job list with a browser matrix and non-functional checks (R-P8).

### Task 3: Harness and repository CI
- [x] `HARNESS_GITLEAKS` scan, `gitHook` expect key, header docs; combos `secrets-gitleaks-spotless-java17-single`,
  `secrets-gitleaks-testng-java25-multi`, `secrets-gitleaks-api-bitbucket-azure-single` (JDK 17, 25 and 21; all seven
  CI systems).
- [x] `.github/workflows/ci.yml`: download the pinned gitleaks on both harness runners.

### Task 4: Docs and verification
- [x] CI schema validation and TeamCity DSL compile of the generated files.
- [x] Roadmap, improvements (B4 done), decisions (uk), README.
- [ ] `npm test`, typecheck, app E2E, full harness; PR.
