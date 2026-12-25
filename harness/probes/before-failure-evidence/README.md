# Probe: evidence of a failed set-up method

Checks a generated Java project with a web UI library: when `@BeforeEach` / `@AfterEach` (JUnit) or a configuration
method (TestNG) fails while the browser is open, the screenshot and the page source are saved and the original error
stays the reported one.

1. Generate a project with Playwright, Selenide or Selenium (without BDD) and copy `BeforeFailureProbeJunit.java` or
   `BeforeFailureProbeTestng.java` into `tests/ui/<library>/` as `BeforeFailureProbeTest.java`.
2. Replace the placeholders:

   | Placeholder | Playwright | Selenide | Selenium |
   | --- | --- | --- | --- |
   | `PKG` | the package of the folder | the same | the same |
   | `SUPERCLASS` | `PlaywrightTest` | `SelenideTest` | `SeleniumTest` |
   | `OPEN` | `page.navigate` | `com.codeborne.selenide.Selenide.open` | `driver.get` |
   | `OPENER` (TestNG) | `openPage` | `startBrowser` | `startBrowser` |

3. Run `./mvnw test -Dtest=BeforeFailureProbeTest -Dsurefire.failIfNoSpecifiedTests=false`. The build must fail with
   the `PROBE-ORIGINAL` errors, and `target/screenshots` and `target/page-sources` must hold:
   - JUnit: one file each for `beforeFails`, `afterFails` and `testAndAfterFail` (no `-2` file);
   - TestNG: `BeforeFailureProbeTest.body` (the test skipped by the failed `@BeforeMethod`); with `-Dprobe.after=true` in
     the test JVM also `BeforeFailureProbeTest.cleanUp`.
   With Playwright, `target/traces` and `target/videos` hold one file per failed test, named after the first failure.
   With Allure, `target/allure-results` holds the attachments.
