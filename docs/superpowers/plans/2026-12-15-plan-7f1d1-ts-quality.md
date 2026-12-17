# Plan 7f1d1: TypeScript parity — the Quality step (dependency updates, secret scanning, SonarQube) Implementation Plan

Під час злиття в main: catalogVersion 2026.12.24 (у стеку було .19).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** TypeScript gets the Dependabot, Renovate, Gitleaks and Sonar options of the Java `quality` step. Java output
stays byte-identical; existing TypeScript selections change only by the catalog stamp and the step text quoted in
TUTORIAL.md.

**Architecture:**

- **Groups and options.** The `quality` step gets the Java groups:

  | Group | Options |
  |---|---|
  | `checks` | `eslint`, `prettier` (existing) |
  | `updates` | `dependabot` (requires GitHub), `renovate` (conflicts with Dependabot) |
  | `platforms` | `sonar` (`@sonar/scan` 5.1.0, script `sonar`) |
  | `secrets` | `gitleaks` 8.30.1 (binary, no npm package) |

- **Templates.** `quality-dependabot` (`.github/dependabot.yml`), `quality-renovate` (`renovate.json`),
  `quality-gitleaks` (`.gitleaks.toml`, `.githooks/pre-commit`), `quality-sonar` (`sonar-project.properties`); the
  init-git scripts enable the hook; every CI template gets a `sonar` and a `secrets` job (see the research for the
  per-CI details).
- **Generator.** Files under `.githooks/` are written with mode 0755.
- **Harness.** TypeScript combos accept `expect.gitHook`; `runNodeCombo` checks it as for Java (`checkGitHook`).
- **README.** A Sonar subsection, "Secret scanning" and "Dependency updates".
- **Records.** Decisions R-T177 … R-T183 in `docs/decisions.md`; the research is in
  `docs/research/2026-12-15-plan-7f1d1-ts-quality.md`.

**Tech Stack:** as plan 7f1c2, plus `@sonar/scan` 5.1.0 and Gitleaks 8.30.1 (CI and the optional local hook).

## Tasks

- [x] **Task 1 — tests first.** `packages/generator/test/generate-typescript-quality.test.ts`: files per option, the
  hook mode, init-git, the jobs of all seven CIs, the empty-variable handling of Sonar, output without the options
  unchanged.
- [x] **Task 2 — catalog.** Four option files, groups of the step, `catalogVersion` 2026.12.19, changelog entry
  (source "plan 7f1d1").
- [x] **Task 3 — templates.** Config files, the hook, init-git, the CI jobs (GitHub Actions, GitLab CI/CD, Azure
  Pipelines, Bitbucket Pipelines, CircleCI, Jenkins, TeamCity), README sections.
- [x] **Task 4 — harness.** `gitHook` for TypeScript combos; combos `ts-quality-sonar-gitleaks-dependabot-single` (npm,
  GitHub with GitHub Actions and Azure Pipelines), `ts-pnpm-quality-renovate-multi` (pnpm `multi`, Bitbucket with
  Bitbucket Pipelines and CircleCI) and `ts-yarn-quality-renovate-single` (Yarn, GitLab with GitLab CI/CD, Jenkins and
  TeamCity), all with Gitleaks and Sonar and `gitHook: true`.
- [x] **Task 5 — verification.** vitest, typecheck, app e2e, `catalog:validate`, identity check of every combo,
  harness of the three new combos with `HARNESS_GITLEAKS`, a Sonar scan against a local SonarQube.
- [x] **Task 6 — review** by a code-review subagent; fixes; records in `docs/decisions.md`.
