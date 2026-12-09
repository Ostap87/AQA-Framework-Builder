# Research: browser choice and browser matrix in CI (plan 3e3)

Checked 2026-12-08. "NOT VERIFIED" marks what could not be confirmed from a primary source or a local run.

## 1. How the generated projects choose the browser today

- Playwright: `PlaywrightFactory` launches `playwright.chromium()` (bundled Chromium).
- Selenium: `DriverFactory` builds `ChromeOptions` (`--headless=new`, `--window-size=1280,800`) and `new ChromeDriver(...)`; WebDriverManager, when chosen, calls `chromedriver().setup()`.
- Selenide: `SelenideFactory` sets `Configuration.browser = "chrome"`.
- Serenity BDD: `serenity.conf` has `webdriver.driver = chrome` with `goog:chromeOptions`.
- No configuration key names the browser; `browser.headless` exists. `ConfigLoader` precedence: system property, environment variable (dots and hyphens become `_`, upper case: `browser.name` → `BROWSER_NAME`), config file. A plain `browser` key cannot be added: in HOCON (`config-typesafe`) `browser = "x"` and `browser.headless = true` conflict, the later path turns `browser` into an object (https://github.com/lightbend/config/blob/main/HOCON.md#duplicate-keys-and-object-merging), so the new key is `browser.name`.

## 2. Engines

| Fact | Source |
|---|---|
| Playwright for Java has `chromium()`, `firefox()`, `webkit()`; `LaunchOptions.setChannel("msedge")` runs the installed Microsoft Edge. | https://playwright.dev/java/docs/browsers |
| The Playwright CLI `install-deps [browser...]` accepts `chromium`, `firefox`, `webkit`; `install msedge` installs Edge. | microsoft/playwright `packages/playwright-core/src/cli/program.ts` |
| `install msedge` when Edge is present: outside CI it prints "already installed" and exits 0; with `CI` set it reinstalls through `reinstall_msedge_stable_linux.sh` (apt, needs root or sudo; no arm64). | microsoft/playwright `packages/playwright-core/src/server/registry/index.ts`, `bin/reinstall_msedge_stable_linux.sh` |
| Playwright for Java downloads Chromium, Firefox and WebKit on the first `Playwright.create()`; locally all three are in `%LOCALAPPDATA%\ms-playwright`. | https://playwright.dev/java/docs/browsers; local check |
| Selenium Manager resolves drivers for Chrome, Firefox and Edge and downloads the browser itself (Chrome for Testing, Firefox, Edge since 4.14) when it is missing; cache `~/.cache/selenium`; Edge download on Windows needs administrator rights. | https://www.selenium.dev/documentation/selenium_manager/ (read from SeleniumHQ/seleniumhq.github.io `website_and_docs/content/documentation/selenium_manager.en.md`) |
| Selenium has no WebKit driver outside `safaridriver` on macOS. | https://www.selenium.dev/documentation/webdriver/browsers/ |
| Firefox headless argument `-headless`; Chrome/Edge `--headless=new`. | https://www.selenium.dev/documentation/webdriver/browsers/firefox/ , https://www.selenium.dev/documentation/webdriver/browsers/chrome/ |
| Selenide `Configuration.browser` accepts `chrome`, `firefox`, `edge`, `safari`. | https://selenide.org/javadoc/current/com/codeborne/selenide/Configuration.html |
| WebDriverManager `chromedriver()`, `firefoxdriver()`, `edgedriver()` resolve drivers only, not browsers. | https://bonigarcia.dev/webdriverManager/ |
| Serenity loads `serenity.conf` with `ConfigFactory.parseFile(...).resolveWith(ConfigFactory.systemProperties())`: environment variables never resolve, and the chain `driver = chrome` / `driver = ${?BROWSER_NAME}` / `driver = ${?browser.name}` throws `ConfigException$BugOrBroken` in typesafe-config 1.4.5 (reproduced locally in jshell and in the harness), after which Serenity uses the unresolved file. `webdriver.driver` accepts `chrome`, `firefox`, `edge`; a system property `webdriver.driver` overrides the file. | serenity-bdd/serenity-core `ConfigCache.java`; https://serenity-bdd.github.io/docs/guide/driver_config |
| Serenity reads `webdriver.capabilities` from the HOCON tree only (`W3CCapabilities` → `EnvironmentSpecificConfiguration.getConfig`), taking `environments.<active>.webdriver.capabilities` when the active `environment` has that section. `ChromiumOptionsBuilder` builds `ChromeOptions` when `browserName` is empty, so Edge needs `browserName = "MicrosoftEdge"` (locally: `ClassCastException` without it, a pass with it; a `-Dwebdriver.capabilities.browserName` system property had no effect). | serenity-bdd/serenity-core `W3CCapabilities.java`, `EnvironmentSpecificConfiguration.java`, `ChromiumOptionsBuilder.java` |
| A JUnit Platform `LauncherSessionListener` registered through `META-INF/services` runs when the launcher session opens, before test engines discover tests. | https://docs.junit.org/current/advanced-topics/launcher-api.html#launcher-session-listeners-custom |

## 3. CI matrix syntax

| CI | Mechanism | Source |
|---|---|---|
| GitHub Actions | `jobs.<id>.strategy.matrix`, `fail-fast`; `${{ matrix.<name> }}`. upload-artifact v4+ needs unique artifact names. | https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/run-job-variations ; https://github.com/actions/upload-artifact#breaking-changes |
| GitLab CI | `parallel:matrix` with variable arrays. | https://docs.gitlab.com/ci/yaml/#parallelmatrix |
| Azure Pipelines | `jobs.job.strategy.matrix` (named legs with variables, `$(BROWSER_NAME)`). | https://learn.microsoft.com/en-us/azure/devops/pipelines/yaml-schema/jobs-job-strategy |
| Bitbucket Pipelines | No matrix keyword; `parallel` groups of steps. | https://support.atlassian.com/bitbucket-cloud/docs/set-up-or-run-parallel-steps/ |
| CircleCI | `workflows.<w>.jobs[].matrix.parameters` over job `parameters`. | https://circleci.com/docs/reference/configuration-reference/#matrix |
| TeamCity | Matrix build feature; Kotlin DSL `features { matrix { param("env.BROWSER_NAME", listOf(value("chrome"), ...)) } }` (`MatrixFeature` in the core DSL package `jetbrains.buildServer.configs.kotlin`). | https://www.jetbrains.com/help/teamcity/matrix-build.html ; `configs-dsl-kotlin-latest` 2026.3-dsl15 (local compile) |
| Jenkins | Declarative `matrix { axes { axis { name; values } } stages { } }` inside a stage. | https://www.jenkins.io/doc/book/pipeline/syntax/#declarative-matrix |

## 4. Browsers on CI images

| Image | Browsers | Source |
|---|---|---|
| GitHub `ubuntu-24.04` (`ubuntu-latest`, also Azure `ubuntu-latest`) | Google Chrome, Chromium, Microsoft Edge, Firefox; ChromeDriver, Edge WebDriver, Geckodriver. | actions/runner-images `images/ubuntu/Ubuntu2404-Readme.md` |
| `cimg/openjdk:<n>.0-browsers` (GitLab, Bitbucket, CircleCI templates) | Google Chrome, Firefox; no Edge. | CircleCI-Public/cimg-openjdk `21.0/browsers/Dockerfile` |
| TeamCity and Jenkins agents | Whatever the agent has (self-managed). | — |

## 5. NOT VERIFIED

- `playwright install msedge` inside the cimg images (sudo, apt).
- Edge with WebDriverManager on images without Edge (WebDriverManager does not download browsers).
- The Allure Jenkins plugin across matrix cells.
- No generated pipeline ran on its service.
