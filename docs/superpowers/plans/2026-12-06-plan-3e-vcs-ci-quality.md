# Plan 3e: VCS, CI (Jenkins) and Code Quality Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement spec step 17 (decisions.md "Крок 17 — CI/CD і VCS") as far as the roadmap entry for 3e goes ("VCS hosting, Jenkins and code-quality options"):
- a **Version control** step (17.1): GitHub (default), GitLab, Bitbucket, Azure DevOps Repos, each with its pull/merge request template and `CODEOWNERS` placeholder where the host reads one;
- the **CI/CD** step (17.2) becomes multi-select and gains **Jenkins** (declarative `Jenkinsfile`);
- a **Code quality** step (17.3): Spotless (default), Checkstyle, PMD, SpotBugs, Dependabot, Renovate.

Every allowed combination still builds and passes smoke offline. Every Maven quality tool the plan offers passes its own check (`mvnw verify -DskipTests`) on the generated code of every harness combo, with the rules the project ships.

**Architecture:**
- **New and changed wizard steps.**
  - `vcs` (order 15, single, **required**, default `github`). Required so that `applyRequiredDefaults` fills it in for every saved selection, share link and harness combo written before the step existed; `github-actions` and `dependabot` require `github`.
  - `ci` (order 16) becomes `select: multi` (GitHub Actions and Jenkins can live side by side, e.g. during a migration).
  - `quality` (order 17, multi, not required, default `spotless`).

  Option ids of existing steps do not change, so saved selections and share links stay valid.
- **Build plugins as catalog data.** A new artifact flag `plugin: true` marks a Maven build plugin or a tool engine the plugin runs. Such an artifact only gets its version property in the root POM `<properties>`; it is never a `<dependency>` and never a `dependencyManagement` entry. The POM fragment of the option (`pom/root/plugins.xml.hbs`) refers to the property (`${spotless.version}`, `${maven-checkstyle-plugin.version}`), the way `serenity-maven-plugin` already uses `${serenity.version}`. The wizard summary shows the coordinates with the note "build plugin". This keeps every tool version in the catalog (G11 re-verification, Java gating through variants) without a second hardcoded map like `PLUGIN_VERSIONS`.
- **Quality tools** run their `check` goals in the default phase `verify`, so `mvnw test -Psmoke` is unchanged; `mvnw verify -DskipTests` runs them all. Checkstyle, PMD and SpotBugs also check the test sources (in an AQA framework almost all code is there). Their rules live in the generated project (`config/checkstyle/checkstyle.xml`, `config/pmd/ruleset.xml`, `config/spotbugs/exclude.xml`), so the team owns and tunes them.
- **CI files.** With any Maven quality tool, the GitHub Actions workflow gains a `quality` job and the `Jenkinsfile` a `Quality` stage, both running `./mvnw -B verify -DskipTests`.
- **Derived flags** in `generate.ts`: `has.qualityChecks` (any of spotless, checkstyle, pmd, spotbugs) plus camel-case aliases (`githubActions`, `azureRepos`). Templates test only `has.<flag>`.
- **Harness:** a new `expect` key `verify: true` runs `mvnw -B -q verify -DskipTests -Denv=dev` after the smoke run and fails the combo when a check fails.

**Tech Stack:** TypeScript (engine, generator, app), Handlebars templates, Maven/Java 17–25 generated projects, Vitest, Playwright E2E, Maven harness, GitHub Actions YAML, Jenkins declarative pipeline.

**Spec:**
- `docs/superpowers/specs/2026-12-03-framework-builder-design.md`: §5.2–5.6 and step 17.
- `docs/decisions.md`: step 17 ("CI/CD і VCS"), G8, G11, G13, the 3d3 rulings block.
- Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md` (entry 3e).
- Facts: `docs/research/2026-12-06-plan-3e-vcs-ci-quality.md`. Every version below was re-checked on Maven Central (`maven-metadata.xml`) and the Jenkins update center on 2026-12-06.

## Versions (verified 2026-12-06)

| Option id | Step | Variants / artifacts (`plugin: true`) | Notes |
|---|---|---|---|
| `github`, `gitlab`, `bitbucket`, `azure-repos` | vcs | none (`n/a`) | templates only. `github` default. |
| `github-actions` | ci | none | now `requiresAnyOf [github]` (fixStep `vcs`, alternative `jenkins`). |
| `jenkins` | ci | none (`2.580.3` shown as the tested-against LTS line) | `Jenkinsfile`, declarative. Jenkins LTS 2.580.3 (update center `stable/latestCore.txt`). Plugins named in the README: Pipeline, Git, JUnit, Timestamper, Workspace Cleanup, Allure Jenkins Plugin (with Allure). MIT. |
| `spotless` | quality | **3.12.0** `com.diffplug.spotless:spotless-maven-plugin` (2026-11-21) | default. Steps `removeUnusedImports`, `trimTrailingWhitespace`, `endWithNewline`, `lineEndings UNIX`. Apache-2.0. |
| `checkstyle` | quality | **14.5.0** `com.puppycrawl.tools:checkstyle` (2026-11-29), requiresAnyOf `[java-21, java-25]`; **12.3.1** (2025-12-31), requiresAnyOf `[java-17]` (the last release that runs on Java 17). Plugin `org.apache.maven.plugins:maven-checkstyle-plugin` **3.6.0** (2025-10-31). | LGPL-2.1-or-later (engine; the generated project only uses it at build time). |
| `pmd` | quality | **7.30.0** `net.sourceforge.pmd:pmd-core`, `pmd-java`, `pmd-javascript`, `pmd-jsp` (2026-11-27; the plugin's own 7.17.0 is replaced as the plugin documents). Plugin `maven-pmd-plugin` **3.28.0** (2025-10-10). | BSD-style (PMD), Apache-2.0 (plugin). |
| `spotbugs` | quality | **4.10.5.0** `com.github.spotbugs:spotbugs-maven-plugin` (2026-10-12; engine 4.10.5 by the plugin's default). | LGPL-2.1 (engine), Apache-2.0 (plugin). Find Security Bugs is not added (R-P8). |
| `dependabot` | quality | none | `.github/dependabot.yml` (maven + github-actions). `requiresAnyOf [github]`, alternative `renovate`. |
| `renovate` | quality | none | `renovate.json` (`config:recommended`). `conflictsWith [dependabot]`. The Renovate app/CLI is AGPL-3.0; only its config file is generated. |

Releases one or two days old are held back (G11): none of the versions above is newer than 2026-11-29.

## Global Constraints

- `packages/engine` and `packages/generator` stay pure: no `fs`, `path`, `process` or DOM. The purity test keeps passing.
- The catalog is data. No option id appears in engine logic. Templates test only `has.<flag>` / `here.<optionId>`. The derived flag `qualityChecks` is a list of option ids in `generate.ts`, like `utilities` and `tms`.
- Every new option YAML has `summary` (≤ 3 sentences) and `details` ("Why chosen … When not …") in `en` and `uk`, `verifiedAt: "2026-12-06"`, `sourceUrls`, `license.spdx`, `pricing` and `docsUrl`. Summaries and details never name a class ending in `Test`, `Factory` or `Page` unless such a template exists.
- G8: a disabled option has a reason (en and uk), a `fixStep` and, where one exists, `alternatives`.
- **Versions:** pins keep their version and scope; releases one or two days old are held back.
- **Defaults:** `github` (vcs) and `spotless` (quality) get `default: true`. `harness/combos/defaults-multi.json` gains them so that it keeps matching `defaultSelection()`. Other combos are explicit; `vcs: [github]` is filled in by `applyRequiredDefaults`.
- **Generated projects:** English only, no secrets, no real hosts or user handles (`CODEOWNERS` is a commented placeholder). Layers stay `tests → steps → pages / api / db → core`.
- **Quality bar:**
  - Every harness combo passes `mvnw test -Psmoke -Denv=dev` offline, including the enforcer.
  - Every new combo has an `expect` block measured from the harness output; quality combos set `verify: true`.
  - The browser ZIP stays byte-identical to the CLI ZIP.
- `catalogVersion` becomes `2026.12.9`, once, in Task 1.
- **Local host** (GitHub Actions is unavailable, so the local run replaces CI): `$env:MAVEN_ARGS='-DargLine=-Djdk.net.unixdomain.tmpdir=C:\no-such-dir-for-uds'`, `$env:HARNESS_OUT_DIR='C:\fbh'`, `$env:JAVA_HOME_17_X64='C:\Dev\jdks\jdk17'`, `$env:JAVA_HOME_25_X64='C:\Dev\jdks\jdk25'`, `$env:JAVA_HOME_21_X64=$env:JAVA_HOME`, `$env:HARNESS_REQUIRE_ALL='1'` — every combo runs, none SKIPs. E2E: `$env:PW_CHANNEL='msedge'; npm run app:e2e`. Never run `npx playwright install`.
- **Commits:** the repo-local identity (never change git config); every message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Co-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>`.

## Rulings taken while writing this plan (cost if wrong)

- **R-P1 (scope):** 3e covers the `vcs` step (four hosts), Jenkins in a multi-select `ci` step, and the `quality` step (Spotless, Checkstyle, PMD, SpotBugs, Dependabot, Renovate). Plan **3e2** gets the remaining CI systems of 17.2 (GitLab CI, Azure Pipelines, Bitbucket Pipelines, TeamCity Kotlin DSL, CircleCI), SonarQube/SonarCloud (needs a server or an account plus a token; nothing to verify offline), and the "parallel and matrix" line of 17.2. Error Prone and JaCoCo are not offered: neither is in decisions 17.3; Error Prone needs JDK 21 plus `.mvn/jvm.config` flags, and line coverage of a test framework measures nothing useful (research §1). Reason: the roadmap names only Jenkins; five more CI syntaxes, none of which can run here, would double the plan. Cost if wrong: one more plan.
- **R-P2 (steps):** `vcs` 15 (single, required, default `github`), `ci` 16 (multi), `quality` 17 (multi). `vcs` is required because `github-actions` now requires `github`: with an optional step a saved selection without a host would have its GitHub Actions choice disabled. Cost if wrong: a "no hosting" option later is one YAML file.
- **R-P3 (constraints):** `github-actions` and `dependabot` `requiresAnyOf [github]` (fixStep `vcs`; alternatives `jenkins` and `renovate`). `renovate` `conflictsWith [dependabot]` (two bots would open duplicate update PRs). Jenkins works with every host. Cost if wrong: a disabled card for a GitHub Actions user mirroring a repository elsewhere.
- **R-P4 (plugin artifacts):** the `plugin: true` flag (see Architecture). The property name follows the existing rule: `<artifactId>.version` when the artifact has its own version, `<option id>.version` otherwise. Cost if wrong: the engine's artifact model gets one more boolean; templates could later move to a plugin map without changing generated POMs.
- **R-P5 (Spotless):** only the steps that pass generated code unchanged: `removeUnusedImports`, `trimTrailingWhitespace`, `endWithNewline`, plus `<lineEndings>UNIX</lineEndings>`. No formatter (palantir-java-format would rewrite 86 files, google-java-format 122–123, Eclipse 126 — research §2); the README shows how to add one. `lineEndings UNIX` replaces the default `GIT_ATTRIBUTES_FAST_ALLSAME`, which fails without a Git repository on Windows (a fresh ZIP); `.gitattributes` already forces LF for every source file, so the check holds on every OS. Cost if wrong: a team that wants a formatter adds one line.
- **R-P6 (Checkstyle):** a project-owned curated ruleset (imports, naming, braces, common coding problems, modifiers, whitespace basics, line length 140), `severity error`, `failOnViolation`, `includeTestSourceDirectory`. Not `sun_checks.xml` (1 788 errors on generated code) and not `google_checks.xml` (3 913 warnings that never fail the build: noise without a gate). Engine by Java version: 14.5.0 needs Java 21 (since 13.0.0), so Java 17 gets 12.3.1 through a `requiresAnyOf [java-17]` variant (G8-style gating without a disabled card). Cost if wrong: a team that wants Google style replaces one file name.
- **R-P7 (PMD):** a project-owned ruleset of the `bestpractices`, `errorprone`, `multithreading` and `performance` categories minus rules that fight the framework's own design (measured in Task 4 and listed in the ruleset with a reason each), `includeTests`, `failOnViolation`, `printFailingErrors`. Engine 7.30.0 replaces the plugin's 7.17.0. Cost if wrong: one ruleset file to tune.
- **R-P8 (SpotBugs):** `threshold Medium`, `effort Default`, `includeTests`, and `config/spotbugs/exclude.xml` excluding only the bug patterns that are intrinsic to a test framework (measured in Task 4, each with a reason). Find Security Bugs is not added: its findings on test code (hard-coded passwords of a demo stub, predictable randoms for test data) are noise. Cost if wrong: a plugin dependency in one fragment.
- **R-P9 (verification of the quality tools):** the harness `expect` key `verify: true`. Besides the quality combos, a one-off local sweep runs `verify -DskipTests` with all four Maven tools added to **every** harness combo (Java 17, 21 and 25); its result is recorded in `docs/catalog-verification.md`. Fixes go into the rulesets or into the templates (never into the check configuration of one combo). Cost if wrong: a selection outside the sweep may fail a check — the team then edits a ruleset it owns.
- **R-P10 (CI):** GitHub Actions gets a separate `quality` job (`./mvnw -B verify -DskipTests`) so a style failure never hides test results; it runs on pull requests and manual runs, not on the nightly schedule. Jenkins: a declarative `Jenkinsfile` for a Linux agent (`sh './mvnw …'`): parameters `SUITE`/`ENV`, nightly `cron('H 2 * * *')` that switches the suite to `regression` (`currentBuild.getBuildCauses('hudson.triggers.TimerTrigger$TimerTriggerCause')`), stages Tests and Quality, `post { always { junit, archiveArtifacts, allure (with Allure), cleanWs() } }`. TMS uploads stay GitHub Actions-only; the README gives the same commands for Jenkins. The `Jenkinsfile` cannot be run here: NOT VERIFIED (research §3.4). Cost if wrong: a Jenkins user fixes one Groovy file.
- **R-P11 (VCS files):** GitHub `.github/pull_request_template.md` + `.github/CODEOWNERS`; GitLab `.gitlab/merge_request_templates/Default.md` + `.gitlab/CODEOWNERS` (code-owner approval is a Premium feature; the file is still shown); Bitbucket Cloud `.bitbucket/CODEOWNERS` only (description templates are a repository setting, not a file); Azure DevOps Repos `.azuredevops/pull_request_template.md` only (required reviewers are a branch policy). `CODEOWNERS` is a commented placeholder. The README gets a "Version control" section with the host's notes. Cost if wrong: one template per host.
- **R-P12 (AGENTS.md):** with a Maven quality tool, `AGENTS.md` tells agents to run `./mvnw verify -DskipTests` before handing over. Cost if wrong: one line.

## Review Focus

- `plugin: true` artifacts never reach `<dependencies>`, `dependencyManagement`, the annotation processor path or the enforcer's convergence rule.
- The Checkstyle variant picked for Java 17 is 12.3.1, for Java 21/25 14.5.0.
- The quality checks pass on every harness combo (sweep) and fail when a rule is broken (a unit test proves the fragment is wired: the harness `verify` run on a combo).
- Old selections without `vcs` open with `github` and keep GitHub Actions enabled.
- The browser ZIP equals the CLI ZIP.

## Tasks

### Task 1: Catalog — steps, options, schema, `plugin` artifacts

**Files:** `catalog/java/catalog.json` (2026.12.9), `catalog/java/steps/{vcs,ci,quality}.yaml`, `catalog/java/options/vcs/*.yaml`, `catalog/java/options/ci/jenkins.yaml`, `catalog/java/options/ci/github-actions.yaml` (constraint), `catalog/java/options/quality/*.yaml`, `catalog/java/schema/option.schema.json`, `packages/engine/src/types.ts`, `packages/generator/src/pom.ts`, `packages/app/src/components/Summary.tsx`, `packages/app/src/i18n/ui.ts`.

- [x] `MavenArtifact.plugin?: boolean` (+ schema). `pom.ts`: `moduleArtifacts` and `dependencyManagement` skip plugin artifacts; `versionProperties` keeps them.
- [x] Steps and options as in the Versions table; `ci` → multi.
- [x] Summary: plugin artifacts carry the note "build plugin" / "плагін збірки".
- [x] Tests: `pom.ts` unit test (a plugin artifact gives a property and no dependency); real-catalog test (steps, orders, option count, Checkstyle variants by Java version, GHA disabled without GitHub); app Summary test.

### Task 2: VCS templates and README section

**Files:** `templates/java/vcs-{github,gitlab,bitbucket,azure-repos}/…`, `templates/java/core/README.md.hbs`, `packages/generator/src/generate.ts`.

- [x] Files per R-P11; README "Version control".
- [x] Tests: generator test per host (paths present, other hosts' files absent).

### Task 3: Jenkins and the CI quality job

**Files:** `templates/java/ci-jenkins/Jenkinsfile.hbs`, `templates/java/ci-github-actions/.github/workflows/tests.yml.hbs`, README "Continuous integration".

- [x] Per R-P10. Tests: snapshot-style assertions on the Jenkinsfile (suite switch, allure only with Allure, quality stage only with a Maven quality tool) and on the workflow's `quality` job.

### Task 4: Quality tools

**Files:** `templates/java/quality-{spotless,checkstyle,pmd,spotbugs,dependabot,renovate}/…`, generator derived flag, README "Code quality", `templates/java/agents-md/AGENTS.md.hbs`.

- [x] POM fragments, rulesets, exclude filter, bot configs.
- [x] Local sweep (R-P9); tune rulesets / fix templates until every combo passes; record removed rules with reasons.
- [x] Tests: generator tests (fragments, config files, flags); Dependabot ecosystems follow the CI choice.

### Task 5: Harness

**Files:** `harness/run-harness.mjs` (`verify` key), `harness/combos/defaults-multi.json`, new `harness/combos/quality-*.json`.

- [x] Combos: all Maven tools on Java 17 (Checkstyle 12.3.1) single-module classic; on Java 21 multi-module Cucumber with Jenkins + GitLab; on Java 25 TestNG/Serenity mix; Azure Repos + Renovate. Each `verify: true`, counts measured.

### Task 6: App E2E

**Files:** `packages/app/e2e/wizard.spec.ts`.

- [x] Version control defaults to GitHub; choosing GitLab disables GitHub Actions and Dependabot with a reason; Code quality ticks Spotless.

### Task 7: Docs and verification

**Files:** `docs/decisions.md`, `docs/catalog-verification.md`, `README.md`, roadmap.

- [x] 3e rulings block, step 17 status, "Відкладені відомі обмеження (план 3e)"; full harness with real JDKs 17/21/25 and `HARNESS_REQUIRE_ALL=1`; PR comment with the local results.

## Execution notes (2026-12-06)

- Tasks 1-4 landed in one commit (`356fd68`); the harness `verify` key in `67aa9f3`, the e2e checks in `7d949f3`. The Task 4 sweep and the Task 5 quality combos were finished in a follow-up commit.
- R-P9 as built: a one-off script added Spotless, Checkstyle, PMD and SpotBugs to every harness combo and ran `mvnw -B verify -DskipTests -Denv=dev` with each combo's JDK (17, 21 or 25). The first run (report mode) found template issues (an unused import, long lines, a trailing blank line, missing final newlines, a lower-case constant) and the rules listed with a reason in `config/pmd/ruleset.xml` (35) and `config/spotbugs/exclude.xml` (13 patterns). Checkstyle `LineLength` ignores comment lines and URLs. The strict run (no report flags) passed every combo; see `docs/catalog-verification.md`.
- Task 5 as built: the "Java 25 TestNG/Serenity mix" became two combos because Serenity needs JUnit 6: `quality-java25-testng-multi` (TestNG, multi-module, GitHub Actions + Jenkins, Renovate) and `quality-serenity-azure-java25-single` (Serenity, Azure Repos, Jenkins, Renovate). Measured `expect` counts: `quality-all-java17-single` 25, `quality-cucumber-jenkins-gitlab-multi` 65 (72 without profile), `quality-java25-testng-multi` 67 (70), `quality-serenity-azure-java25-single` 23 (26).