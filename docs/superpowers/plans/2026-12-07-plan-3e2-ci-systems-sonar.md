# Plan 3e2: Other CI Systems, Sonar and Azure Test Plans Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish spec step 17.2 (CI) and the Sonar part of 17.3:
- five more CI systems in the multi-select CI step: **GitLab CI**, **Azure Pipelines**, **Bitbucket Pipelines**, **TeamCity** (Kotlin DSL) and **CircleCI**, each with the same triggers as the GitHub Actions and Jenkins pipelines of plan 3e (pull request / push smoke, nightly regression, a manual run with suite and environment);
- the tests, the code checks and Sonar run as **parallel jobs** in every CI;
- **SonarQube Server / SonarQube Cloud** (`sonar`, Code quality step, new group `platforms`, ruling R-P1 of plan 3e);
- **Azure DevOps Test Plans** (`azure-test-plans`, TMS step), moved here by ruling R-P2 of plan 3d4, requiring Azure Pipelines.

Every allowed combination still builds, passes smoke offline and passes the enforcer's dependency convergence. The smoke-test counts of the existing harness combos do not change (CI files and the Sonar plugin add no tests).

**Architecture:**
- **One template module per CI** (`templates/java/ci-gitlab`, `ci-azure-pipelines`, `ci-bitbucket-pipelines`, `ci-teamcity`, `ci-circleci`), one file each, rendered only when the option is chosen. The templates read only `has.<flag>`, `project.*`, `javaVersion` and `defaultEnv`.
- **Generator aliases** for hyphenated ids: `gitlabCi`, `azurePipelines`, `bitbucketPipelines`, `azureTestPlans`. **Derived flags** `anyCi` (any CI option) and `webUi` (any browser engine, for the `-browsers` image and the Playwright system dependencies). `azure-test-plans` joins `has.tms`.
- **Sonar** is a root-POM plugin fragment (`templates/java/quality-sonar/pom/root/plugins.xml`) without executions plus a `sonar` job/stage/build type in every chosen CI.
- **Azure Test Plans** is a CI feature, not code: `PublishTestResults@2` always publishes the JUnit XML (Tests tab, Test Plans > Runs), and an optional `testPlan` job runs `AzureTestPlan@0` when the runtime parameter `testPlan` is set.
- Nothing in the engine changes: constraints are catalog data (`requiresAnyOf`, `fixStep`).

**Tech Stack:** TypeScript (generator), Handlebars templates, YAML/Kotlin CI files, Maven/Java 17–25 generated projects, Vitest, Playwright E2E, Maven harness; locally `ajv` + `yaml` against the official CI JSON schemas and `teamcity-configs-maven-plugin` for the Kotlin DSL.

**Spec:**
- `docs/superpowers/specs/2026-12-03-framework-builder-design.md` (steps 13.3, 17.2, 17.3).
- `docs/decisions.md`: step 17 (VCS, CI, Code quality), the 3e rulings block (R-P1 moves the other CIs and Sonar here), the 3d4 rulings block (R-P2 moves Azure Test Plans here).
- Roadmap: `docs/superpowers/plans/2026-12-04-plan-3a-runners-bdd.md`.
- Facts: `docs/research/2026-12-07-plan-3e2-ci-systems-sonar.md` (every source), `docs/research/2026-12-06-plan-3e-vcs-ci-quality.md`, `docs/research/2026-12-06-plan-3d3-tms.md` (§8).

## Versions (verified 2026-12-07)

| Option id | Step | Variants / artifacts | Scope, depth, notes |
|---|---|---|---|
| `sonar` | quality (`platforms`) | **5.9.0.7382** `org.sonarsource.scanner.maven:sonar-maven-plugin` (maven-metadata `latest` = `release`, POM of 2026-11-16) | build plugin, root POM, no executions. LGPL-3.0. The scanner runs on Java 21+; on Java 17 it provisions a JRE from the server (release notes). `mvnw sonar:help` resolves the prefix in a generated project. |
| `gitlab-ci` | ci | image `cimg/openjdk:<17\|21\|25>.0[-browsers]` | `.gitlab-ci.yml`. Free tier 400 compute minutes/month. |
| `azure-pipelines` | ci | `ubuntu-latest`, `JavaToolInstaller@0` (pre-installed JDK), `Cache@2`, `PublishTestResults@2` | `azure-pipelines.yml`. One free Microsoft-hosted job (1,800 min/month) for private projects on request. |
| `bitbucket-pipelines` | ci | image `cimg/openjdk:<n>.0[-browsers]`, predefined `maven` cache | `bitbucket-pipelines.yml`. Free 50 build minutes/month. |
| `teamcity` | ci | Kotlin DSL `version = "2026.03"` (DSL 2026.3-dsl15) | `.teamcity/settings.kts`. Pricing NOT VERIFIED (buy page renders client-side). |
| `circleci` | ci | `cimg/openjdk:<n>.0[-browsers]`, config `version: 2.1` | `.circleci/config.yml`. Free plan 30,000 credits/month. |
| `azure-test-plans` | tms | `PublishTestResults@2`, `AzureTestPlan@0` | Azure DevOps "Basic + Test Plans" access ($52/user/month) or a Visual Studio Enterprise / Test Professional subscription. |

G11: 5.9.0.7382 is 21 days old; nothing is held back. The Docker image tags are major-version tags (`17.0`, `21.0`, `25.0`) that CircleCI refreshes; no holdback applies to images.

## Global Constraints

- `packages/engine` and `packages/generator` stay pure; the purity test keeps passing.
- The catalog is data. No option id appears in engine logic. Templates test only `has.<flag>`.
- Every new option YAML has `summary` (≤ 3 sentences) and `details` ("Why chosen … When not …") in `en` and `uk`, `verifiedAt: "2026-12-07"`, `sourceUrls`, `license.spdx`, `pricing`, `docsUrl`.
- G8: every disabled state has a reason (en, uk) and a `fixStep`.
- `catalogVersion` 2026.12.11 → **2026.12.12** (once).
- Generated CI files contain no secrets: tokens come from CI variables/credentials and every Sonar job is skipped (or a no-op) without a token.
- Generated files end with a final newline; YAML parses; the CI files validate against the official schemas where one exists.
- Harness smoke counts of existing combos stay the same; new combos get counts measured from real runs.

## Rulings

- **R-P1 — scope.** 3e2 ships the five CIs, Sonar, parallel jobs and Azure Test Plans. TMS result uploads (TestRail, Qase, Xray, Zephyr Scale, Allure TestOps) stay in the GitHub Actions workflow of plan 3d3; with any other CI the README says to run the same Maven command and upload step there. Azure Test Plans is the exception: it is a feature of Azure Pipelines. *Cost if wrong:* an upload step per CI later.
- **R-P2 — VCS constraints (catalog data).** `gitlab-ci` `requiresAnyOf [gitlab]`; `azure-pipelines` `requiresAnyOf [azure-repos, github, bitbucket]` (the repositories Azure Pipelines builds with triggers); `bitbucket-pipelines` `requiresAnyOf [bitbucket]`; `circleci` `requiresAnyOf [github, bitbucket, gitlab]`; `teamcity` no constraint (any Git URL); all with `fixStep: vcs`. `azure-test-plans` `requiresAnyOf [azure-pipelines]` with `fixStep: ci`. *Cost if wrong:* a disabled card for an unusual setup.
- **R-P3 — parallel yes, matrix no.** Tests, code checks and Sonar are separate jobs that run in parallel in every CI (GitLab `stage: test`, Azure jobs without `dependsOn`, a Bitbucket `parallel` group, TeamCity independent build types, CircleCI workflow jobs). A browser matrix is deferred to a new roadmap item **3e3** ("browser choice and matrix runs"): the generated code is Chrome-only today, so a matrix would run the same browser N times. A JDK matrix is rejected: the project targets one Java version. *Cost if wrong:* a matrix after 3e3.
- **R-P4 — Sonar.** `sonar-maven-plugin` 5.9.0.7382 in the root build without executions (a normal build never contacts a server). The CI job runs `./mvnw -B verify sonar:sonar -DskipTests -Denv=<default>` only when a token exists, never on the nightly run, with a full clone (blame data). `SONAR_HOST_URL` absent means SonarQube Cloud, which also needs `SONAR_ORGANIZATION`; `SONAR_PROJECT_KEY` is optional (the default is `groupId:artifactId`). Jenkins reads the token from the credential named by `SONAR_CREDENTIALS_ID` (Credentials Binding). *Cost if wrong:* one job per CI.
- **R-P5 — Azure Test Plans.** `PublishTestResults@2` (JUnit, `**/TEST-*.xml`) always runs, so tests can be associated with test cases in the web portal (the documented route for Java). The runtime parameter `testPlan` (`none` by default) switches the pipeline to a `testPlan` job with `AzureTestPlan@0` (`testLanguageInput: JavaMaven`, plan/suite/configuration ids as parameters) instead of the `tests` job. How `AzureTestPlan@0` invokes Maven (wrapper, profile, system properties) is NOT VERIFIED. *Cost if wrong:* the optional job needs adjusting; the published results still work.
- **R-P6 — validation.** Unit tests parse every CI file (YAML with merge keys) and check triggers, jobs and parameters. Locally (not in CI, no new dependencies): `ajv` 8 against the official schemas of GitLab CI, Azure Pipelines (task inputs checked per task; template expressions flattened), Bitbucket Pipelines, CircleCI and GitHub Actions; TeamCity `settings.kts` compiled with `teamcity-configs-maven-plugin:2026.3-dsl15:generate` against the public core DSL plus stubs of the bundled-plugin DSL (`script`, `xmlReport`, `schedule`, `vcs`), which only a TeamCity server serves. No pipeline was run on its service. *Cost if wrong:* a pipeline error on first run, fixed in the template.
- **R-P7 — CircleCI nightly by parameter.** `pipeline.trigger_source` is deprecated (support ended 2026-08-01) and `pipeline.trigger.type` is not available for GitLab; the config declares a boolean pipeline parameter `nightly` (default `false`) that the schedule trigger sets. CircleCI schedule triggers are not available for GitLab projects (README note). *Cost if wrong:* one `when` clause.

## Review Focus

- No secret in any generated file; every Sonar job is skipped (or a no-op) without a token.
- Triggers per CI: smoke on pull request/push, regression on schedule, manual run with suite and environment.
- The Azure template's `${{ }}` expressions (written `$\{{` in Handlebars) and the CircleCI `{{ checksum }}` keys survive rendering.
- TeamCity: no `${` in the rendered Kotlin except `${'$'}` (Kotlin string templates).
- Old selections: no option id changes; GitHub Actions and Jenkins files change only with `sonar`.

## Tasks

### Task 1: Research

- [x] `docs/research/2026-12-07-plan-3e2-ci-systems-sonar.md`: versions, CI syntax per system, Sonar, Azure Test Plans, validation tools, NOT VERIFIED facts.

### Task 2: Catalog

**Files:** `catalog/java/options/ci/{gitlab-ci,azure-pipelines,bitbucket-pipelines,teamcity,circleci}.yaml`, `catalog/java/options/quality/sonar.yaml`, `catalog/java/options/tms/azure-test-plans.yaml`, `catalog/java/options/ci/github-actions.yaml` (alternatives), `catalog/java/steps/quality.yaml` (`platforms` group), `catalog/java/catalog.json`, `packages/cli/test/real-catalog.test.ts`, `packages/cli/test/freshness-command.test.ts`.

- [x] Failing tests: real catalog has 144 ids; constraints of R-P2 give the expected disabled states with `fixStep`.
- [x] Implement; run `npx vitest run packages/cli`.

### Task 3: Generator and templates

**Files:** `packages/generator/src/generate.ts`, `templates/java/ci-*/**`, `templates/java/ci-github-actions/.github/workflows/tests.yml.hbs`, `templates/java/ci-jenkins/Jenkinsfile.hbs`, `templates/java/quality-sonar/pom/root/plugins.xml`, `templates/java/core/README.md.hbs`, `packages/generator/test/generate-ci.test.ts`, `generate-tms.test.ts`.

- [x] Failing tests (17): each CI file exists only when chosen; triggers, parameters, parallel jobs, test reports and artifacts; Sonar job per CI only with `sonar`; Azure Test Plans job and conditions; TeamCity build types and no stray `${`; README sections.
- [x] Implement; run `npx vitest run packages/generator`.
- [x] Commit.

### Task 4: Local validation

- [x] Schema validation (R-P6) of every generated CI file of the four new combos; TeamCity compile; `mvnw sonar:help` in a generated project.
- [x] Fix what they find (TeamCity: build types may not read script-level values → `object Reports`; CircleCI: deprecated `pipeline.trigger_source` → R-P7).

### Task 5: Harness

- [x] Combos `ci-gitlab-sonar-cucumber-multi`, `ci-azure-test-plans-serenity-java25-single`, `ci-bitbucket-pipelines-java17-single`, `ci-teamcity-circleci-playwright-multi`; run the full harness (0 FAIL, 0 SKIP).

### Task 6: Docs

- [x] Roadmap (3e2 done; 3e3 added), `docs/decisions.md` (3e2 block, step 17 and 13.3 state, known limits), `docs/catalog-verification.md`, `README.md`.

## Self-review

- Spec coverage: 17.2 all CI systems of the spec (GitHub Actions and Jenkins in 3e, the other five here), parallel jobs (matrix deferred by R-P3), 17.3 Sonar, 13.3 Azure Test Plans.
- No option id in engine logic; constraints are catalog data; generator aliases are naming only.
- Every ruling has a cost if wrong; every unverified fact is marked in the research doc and listed as a known limit.

## Execution notes

- Commits: `f54d530` (catalog 2026.12.12, seven options, generator flags, five CI templates, Sonar fragment, tests), `c28e9a7` (TeamCity and CircleCI fixes, four harness combos), `acf4925` (docs), then the e2e update and these notes.
- Deviations: R-P7 was added during execution (CircleCI `pipeline.trigger_source` is deprecated, so the nightly run is selected by a boolean pipeline parameter `nightly` set by the schedule trigger). The TeamCity artifact rules moved into `object Reports { const val RULES }` because a Kotlin `object` must not capture the script class instance (found by compiling the DSL).
- Local validation: `ajv` against the official schemas of GitLab CI, Azure Pipelines (task inputs checked separately), Bitbucket Pipelines, CircleCI and GitHub Actions — all VALID; TeamCity `settings.kts` compiled with `teamcity-configs-maven-plugin:2026.3-dsl15:generate` against the public core DSL and stubs for the bundled-plugin DSL — 4 build types; `./mvnw sonar:help` in a generated project on JDK 17 — BUILD SUCCESS (plugin prefix resolves).
- Harness on `c28e9a7` (templates unchanged afterwards): 111 PASS, 0 SKIP, 0 FAIL; new combos smoke 65 / 23 / 24 / 67. `npm test` 1488 tests, `npm run typecheck` clean, `npm run app:e2e` 44/44 (Edge channel).
- Not run for real: no pipeline on GitLab, Azure DevOps, Bitbucket, TeamCity or CircleCI; no Sonar analysis against a server (see known limits in `docs/decisions.md`).
