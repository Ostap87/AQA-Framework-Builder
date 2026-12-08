# Research: plan 3e2 — GitLab CI, Azure Pipelines, Bitbucket Pipelines, TeamCity, CircleCI, Sonar, Azure Test Plans

Checked 2026-12-07. Builds on `docs/research/2026-12-06-plan-3e-vcs-ci-quality.md` (§4 other CI systems, §7 pricing,
§11 SonarQube) and `docs/research/2026-12-06-plan-3d3-tms.md` (§8 Azure DevOps Test Plans). Every fact has a source;
facts that could not be checked against a primary source are marked **NOT VERIFIED**.

## 1. Versions

| Item | Value | Source |
|---|---|---|
| `org.sonarsource.scanner.maven:sonar-maven-plugin` | **5.9.0.7382** (`latest` = `release`; POM `Last-Modified` 2026-11-16, 21 days old, G11 holds nothing back) | https://repo1.maven.org/maven2/org/sonarsource/scanner/maven/sonar-maven-plugin/maven-metadata.xml |
| SonarScanner for Maven release notes | 5.9.0.7382 of 2026-11-16 ("Support SonarQube AU region"); runtime: Java 21 or later, Java 17 removed; Java 11+ works with JRE auto-provisioning | https://docs.sonarsource.com/sonarqube-server/analyzing-source-code/scanners/sonarscanner-for-maven |
| TeamCity Kotlin DSL | `version = "2026.03"` in `settings.kts` of TeamCity 2026.3; DSL artifacts `org.jetbrains.teamcity:configs-dsl-kotlin-latest` and `teamcity-configs-maven-plugin` **2026.3-dsl15** (lastUpdated 2026-12-03) | https://www.jetbrains.com/help/teamcity/kotlin-dsl.html, https://download.jetbrains.com/teamcity-repository/org/jetbrains/teamcity/teamcity-configs-maven-plugin/maven-metadata.xml |
| Docker image for GitLab CI, Bitbucket Pipelines, CircleCI | `cimg/openjdk:<17\|21\|25>.0` and `-browsers` (tags updated 2026-11-18). `-browsers`: Node.js, Google Chrome Stable, Firefox, Xvfb (entrypoint), user `circleci` with UID 1001 and passwordless sudo | https://hub.docker.com/r/cimg/openjdk/tags, https://github.com/CircleCI-Public/cimg-openjdk (README, `21.0/browsers/Dockerfile`), https://github.com/CircleCI-Public/cimg-base (`24.04/Dockerfile`: `useradd --uid=1001`) |
| Microsoft-hosted `ubuntu-latest` (Azure Pipelines, same images as GitHub runners) | JDK 8, 11, 17 (default), 21, 25 (`JAVA_HOME_<n>_X64`); Node.js 22 | https://github.com/actions/runner-images/blob/main/images/ubuntu/Ubuntu2404-Readme.md |

## 2. GitLab CI (`.gitlab-ci.yml`)

Source: https://docs.gitlab.com/ci/yaml/ (keyword reference).

- `workflow:rules` with `$CI_PIPELINE_SOURCE` controls which pipelines run (`merge_request_event`, `schedule`, `web` for
  "Run pipeline").
- `variables:` with `value`, `options` and `description` prefills a pipeline variable and offers a drop-down when a
  pipeline is run manually ("`options` … selectable in the UI when running a pipeline manually"; only for default,
  not job, variables).
- `artifacts:reports:junit` collects JUnit XML for the merge request widget and the pipeline Tests tab; reports are
  uploaded whatever the job result; `artifacts:when: always` and `expire_in` apply to `paths`. Double-star globs in
  `reports:junit` (`**/target/surefire-reports/TEST-*.xml`): **NOT VERIFIED** against a running GitLab (the reference
  examples use plain paths; GitLab artifact paths support doublestar globs).
- `cache:key:files` (up to 10 files) and `cache:paths` (within the project directory) — Maven local repository moved
  into the project with `-Dmaven.repo.local`.
- `image:docker:user` sets the container user (Docker and Kubernetes executors only).
- `parallel:matrix` runs a job once per variable combination (≤ 200). Not used (R-P3 of the plan).
- Schedules are created in the UI (Build > Pipeline schedules); `$CI_PIPELINE_SOURCE == "schedule"` identifies them.
- Pricing (research 3e §7): Free tier 400 compute minutes/month on GitLab.com.

## 3. Azure Pipelines (`azure-pipelines.yml`)

- `PublishTestResults@2`: `testResultsFormat: JUnit`, `testResultsFiles` (default `**/TEST-*.xml`), `mergeTestResults`,
  `failTaskOnFailedTests`, `testRunTitle`, `publishRunAttachments`. Results go to the Tests tab and to Test Plans > Runs.
  https://learn.microsoft.com/en-us/azure/devops/pipelines/tasks/reference/publish-test-results-v2?view=azure-pipelines
- `Cache@2` Maven example: `MAVEN_CACHE_FOLDER: $(Pipeline.Workspace)/.m2/repository`,
  `MAVEN_OPTS: '-Dmaven.repo.local=$(MAVEN_CACHE_FOLDER)'`, key `maven | "$(Agent.OS)" | **/pom.xml`.
  https://learn.microsoft.com/en-us/azure/devops/pipelines/release/caching?view=azure-devops
- `JavaToolInstaller@0` with `jdkSourceOption: PreInstalled`, `versionSpec`, `jdkArchitectureOption: x64` selects a
  preinstalled JDK and sets `JAVA_HOME`.
  https://learn.microsoft.com/en-us/azure/devops/pipelines/tasks/reference/java-tool-installer-v0?view=azure-pipelines
- Scheduled triggers `schedules: - cron:` with `branches` and `always: true`; runtime `parameters:` with `values:` give a
  drop-down at "Run pipeline"; `Build.Reason` is `Schedule` for scheduled runs (research 3e §4). `pr:` triggers work for
  GitHub and Bitbucket Cloud; Azure Repos needs a build-validation branch policy instead (research 3e §4).
- Repositories: Azure Repos Git, GitHub, GitHub Enterprise Server, Bitbucket Cloud, other Git (no PR trigger).
  https://learn.microsoft.com/en-us/azure/devops/pipelines/repos/?view=azure-devops — **NOT VERIFIED** beyond research 3e.
- Pricing: one free Microsoft-hosted job (1,800 min/month) for private projects, granted on request (research 3e §7).

## 4. Azure DevOps Test Plans

- Java (Maven and Gradle) tests can be associated with test cases only in the Azure DevOps web portal (not in Visual
  Studio): a pipeline run's Tests tab > Associate Test Case, or the test case's Associated Automation tab. "As long as you
  … report the test results with the Publish Test Results task, the automated tests are available for association";
  a test must run once first.
  https://learn.microsoft.com/en-us/azure/devops/test/associate-automated-test-with-test-case?view=azure-devops
- `AzureTestPlan@0` runs the automated tests of a test plan: `testSelector: automatedTests`,
  `testPlanOrRunSelector: testPlan`, `testPlan`, `testSuite`, `testConfiguration`, `testLanguageInput: JavaMaven`,
  `pomFilePath`. https://learn.microsoft.com/en-us/azure/devops/pipelines/tasks/reference/azure-test-plan-v0?view=azure-pipelines
  How the task invokes Maven (wrapper or `mvn`, profiles, system properties): **NOT VERIFIED**.
- Access: managing test plans needs "Basic + Test Plans" (paid, $52/user/month per research 3d3 §8) or a Visual Studio
  Enterprise / Test Professional subscription.
  https://learn.microsoft.com/en-us/azure/devops/test/run-automated-tests-from-test-hub?view=azure-devops

## 5. Bitbucket Pipelines (`bitbucket-pipelines.yml`)

- Test reports: "pipelines will automatically detect and show any failures … JUnit and Maven Surefire XML formats"
  (directories `surefire-reports` and others, research 3e §4); the Tests page is in open beta on Standard and Premium.
  https://support.atlassian.com/bitbucket-cloud/docs/test-reporting-in-pipelines/
- `image: name:` with `run-as-user` (integer UID; default 0, root).
  https://support.atlassian.com/bitbucket-cloud/docs/docker-image-options/
- Predefined `maven` cache, `pull-requests:` pipelines, `custom:` pipelines with `variables` (`default`,
  `allowed-values`), `parallel:` step groups, YAML anchors, `artifacts:` globs; schedules are created in the UI for a
  branch or a custom pipeline (research 3e §4).
- Pricing: Free 50 build minutes/month (research 3e §7).

## 6. TeamCity Kotlin DSL (`.teamcity/settings.kts`)

- `import jetbrains.buildServer.configs.kotlin.*`, `version = "2026.03"`, `project { buildType(X) }`,
  `object X : BuildType({ name = …; steps { script { scriptContent = "…" } } })`, `id` required for inline build types.
  https://www.jetbrains.com/help/teamcity/kotlin-dsl.html
- Schedule trigger, `select` parameters, `xmlReport` (Surefire) build feature, `artifactRules`, `vcs` trigger: names
  from the DSL API; checked by compiling the generated `settings.kts` with `teamcity-configs-maven-plugin:generate`
  2026.3-dsl15 locally (see the plan's execution notes). Behaviour on a server: **NOT VERIFIED**.
- Pricing: TeamCity On-Premises Professional is free for a small number of agents and build configurations; TeamCity
  Cloud is paid. The exact limits were not re-checked (the buy page renders client-side): **NOT VERIFIED** (research 3e
  §7 also left the free-tier terms unchecked). https://www.jetbrains.com/teamcity/buy/

## 7. CircleCI (`.circleci/config.yml`)

- `version: 2.1`, pipeline `parameters` (`string`, `boolean`, `integer`, `enum`), `workflows` with `when`,
  `restore_cache`/`save_cache` with `{{ checksum "pom.xml" }}`, `store_test_results`, `store_artifacts`.
  https://circleci.com/docs/reference/configuration-reference/
- Surefire reports: copy `.*/target/surefire-reports/.*xml` into `~/test-results/junit/` (`when: always`), then
  `store_test_results: path: ~/test-results`. https://circleci.com/docs/guides/test/collect-test-data/
- `pipeline.trigger.type` is `schedule` for schedule triggers (`pipeline.trigger_source` is deprecated); schedules are
  created in project settings (Triggers) or via the API. https://circleci.com/docs/reference/variables/,
  https://circleci.com/docs/guides/orchestrate/schedule-triggers/
- Pricing: Free plan 30,000 credits/month (research 3e §7).

## 8. SonarQube Server and SonarQube Cloud

- `mvn verify org.sonarsource.scanner.maven:sonar-maven-plugin:sonar` (or `sonar:sonar` when the plugin is in the
  POM). The scanner reads `SONAR_TOKEN` and `SONAR_HOST_URL` from the environment; without a host URL it defaults to
  SonarQube Cloud; Cloud also needs `sonar.organization`; `sonar.projectKey` defaults to `groupId:artifactId`.
  https://docs.sonarsource.com/sonarqube-cloud/advanced-setup/ci-based-analysis/sonarscanner-for-maven,
  https://docs.sonarsource.com/sonarqube-server/analyzing-source-code/scanners/sonarscanner-for-maven
- Pricing: SonarQube Cloud free up to 50k private LOC, Team from $34/month; SonarQube Server Community Build free
  (LGPL-3.0), paid editions above (research 3e §11).

## 9. Local validation tools

- JSON schemas: GitLab CI (`https://gitlab.com/gitlab-org/gitlab/-/raw/master/app/assets/javascripts/editor/schema/ci.json`),
  Azure Pipelines (`https://raw.githubusercontent.com/microsoft/azure-pipelines-vscode/main/service-schema.json`),
  Bitbucket Pipelines and CircleCI (SchemaStore, `https://json.schemastore.org/bitbucket-pipelines.json`,
  `https://json.schemastore.org/circleciconfig.json`). `yaml` 2.9.1 and `ajv` 8.20.0 are already dependencies.
- TeamCity: `teamcity-configs-maven-plugin:generate` compiles `settings.kts` and writes the XML settings.
- No Docker, GitLab runner, Bitbucket, Azure DevOps, TeamCity server or CircleCI account is available here: none of the
  pipelines was run for real (**NOT VERIFIED**).
