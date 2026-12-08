# Research for plan 3g: Mobile step (Appium) and the Mobile + API starter

Checked on 2026-12-08. Every fact has a source; a fact that could not be checked is marked **NOT VERIFIED**.

## 1. Appium Java client versions

| Fact | Value | Source |
|---|---|---|
| Versions on Maven Central | latest `11.1.0`, then `11.0.0`, `10.1.1` (`lastUpdated` 20261130) | https://repo1.maven.org/maven2/io/appium/java-client/maven-metadata.xml |
| `11.1.0` published | POM `Last-Modified` 30 Nov 2026 (8 days old; the G11 holdback is 3 days) | https://repo1.maven.org/maven2/io/appium/java-client/11.1.0/java-client-11.1.0.pom |
| `11.0.0` published | 7 Oct 2026 | https://repo1.maven.org/maven2/io/appium/java-client/11.0.0/java-client-11.0.0.pom |
| `10.1.1` published | 20 Apr 2026 | https://repo1.maven.org/maven2/io/appium/java-client/10.1.1/java-client-10.1.1.pom |
| `11.1.0` dependencies | `selenium-api` `[4.50.0, 5.0)` (compile); gson 2.15.0, byte-buddy 1.18.17, slf4j-api 2.0.20, jspecify 1.0.1 (runtime) | the 11.1.0 POM above |
| `10.1.1` dependencies | `selenium-api`, `selenium-remote-driver`, `selenium-support` in `[4.42.0, 5.0)` | the 10.1.1 POM above |
| License | Apache-2.0 | the 11.1.0 POM (`<licenses>`) |
| Compatibility matrix | 11.0.0 ↔ Selenium 4.50.0; 10.1.1 ↔ 4.42.0–4.49.0. 11.1.0 is not in the table yet: its Selenium line is **NOT VERIFIED** beyond the POM range | https://github.com/appium/java-client/blob/master/README.md#compatibility-matrix |
| Server support | "A major release of the client guarantees support only for the Appium server API of the major server version that is current at the time of the release and of the previous major version." | same README, "Appium Server Compatibility" |
| Selenium pinning | the client uses an open range; the README points to "Transitive Dependencies Management" for pinning a fixed Selenium version | same README |

### 11.0.0 breaking changes (CHANGELOG)

Source: https://github.com/appium/java-client/blob/master/CHANGELOG.md

- The client depends on `selenium-api` only. Projects declare `selenium-support`, `selenium-remote-driver`, `http`, `json` and `os` themselves when they use them.
- `AppiumDriver` is no longer a `RemoteWebDriver`. HTTP classes moved to `io.appium.java_client.http`.
- The page factory is vendored into `io.appium.java_client.support` (`PageFactory`, `FindBy`, field decorators).
- `TouchAction` and `MultiTouchAction` were removed (use W3C actions or the drivers' `mobile:` gestures).
- The minimum server version is Appium 3.
- `java-client-selenium-bridge` is an optional module for code that needs a `RemoteWebDriver` or BiDi.

11.1.0 deprecates the server flags that Appium 4 removed and adds options capabilities (same CHANGELOG).

### Checked in the 11.1.0 jar (`jar tf`, `javap`)

- `io.appium.java_client.pagefactory.AppiumFieldDecorator(SearchContext, Duration)` and `io.appium.java_client.support.PageFactory.initElements(FieldDecorator, Object)` exist.
- `AndroidDriver(URL, Capabilities)` and `IOSDriver(URL, Capabilities)` exist. `AppiumDriver` extends `io.appium.java_client.remote.AppiumRemoteWebDriver`.
- `UiAutomator2Options` (`io.appium.java_client.android.options`) and `XCUITestOptions` (`io.appium.java_client.ios.options`) exist.
- The client ships its own JDK HTTP client (`io.appium.java_client.internal.http.JdkHttpClient`), so `selenium-http` is not needed.

## 2. Appium server and drivers (existing verification)

Source: `docs/verification/part-2-steps-5-7.md`, lines 17–21, 55–67 and 104–110, from npm on 2026-11-27.

- Appium server 4.0.2. Appium 4 needs Node `^22.22.2 || ^24.15.0 || >=26`.
- Drivers for Appium 4: UiAutomator2 10.4.2, XCUITest 13.8.5. The last drivers for Appium 3: UiAutomator2 8.7.3, XCUITest 12.22.8.
- Appium 2 is dropped (G10).
- Selenide-Appium 7.19.3 pulls java-client 11.0.0.
- Java client 11.x with an Appium **4** server: **NOT VERIFIED**. The CHANGELOG states a minimum of Appium 3, and 11.1.0 deprecates the server flags Appium 4 removed. No release note says "Appium 4 supported".

## 3. Cloud device farms

| Fact | Source |
|---|---|
| BrowserStack: W3C vendor block `bstack:options` with `userName` and `accessKey` | https://www.browserstack.com/docs/app-automate/capabilities |
| BrowserStack: credentials as environment variables `BROWSERSTACK_USERNAME`, `BROWSERSTACK_ACCESS_KEY` | https://www.browserstack.com/docs/app-automate/appium/getting-started/java/integrate-your-tests |
| BrowserStack: the app is uploaded first and referenced as `bs://<id>` | https://www.browserstack.com/docs/app-automate/appium/upload-app-from-filesystem |
| BrowserStack hub URL for App Automate: **NOT VERIFIED** (not found on the fetched pages); the project takes the URL from `APPIUM_URL` | — |
| Sauce Labs: W3C sessions are detected by the `sauce:options` block, which has `username` and `accessKey` | https://docs.saucelabs.com/dev/test-configuration-options/ |
| Sauce Labs: examples read `SAUCE_USERNAME`, `SAUCE_ACCESS_KEY` | same page |
| Sauce Labs endpoint e.g. `https://ondemand.us-west-1.saucelabs.com/wd/hub` (region-specific) | https://docs.saucelabs.com/basics/data-center-endpoints/ |
| LambdaTest is now "TestMu AI (Formerly LambdaTest)"; its Appium Java sample uses unprefixed capabilities (`isRealMobile`, `deviceName`) and credentials in the hub URL `https://user:key@mobile-hub.lambdatest.com/wd/hub`. The W3C vendor block for java-client 11: **NOT VERIFIED**, so it is deferred | https://www.testmuai.com/support/docs/appium-java/ |

## 4. The repository's own constraints

- Spec, `docs/superpowers/specs/2026-12-03-framework-builder-design.md`:
  - line 142: `framework-mobile (jar) → core`;
  - line 162: tests that need infrastructure get tags such as `@mobile` or `@cloud`, are not in smoke, and are skipped by an assumption (JUnit) or a `SkipException` (TestNG) when their prerequisites are missing.
- `docs/decisions.md`, step 5: `MobileDriverFactory`, capabilities per platform, a base screen object with `@AndroidFindBy` and `@iOSXCUITFindBy`.
- Plan 3f2, R-P1: the Mobile + API starter waits for a mobile step. A starter is a harness combo of catalog options (plan 3f, R-P6).
- Plan 3c: the existing pattern for tests that need infrastructure is Testcontainers. Those tests are tagged `docker`, excluded by the root Surefire `excludedGroups`, run by a `docker` profile, and checked by the harness `expect.docker`.
- Catalog Selenium line: `selenium-bom` 4.54.0 (`catalog/java/options/web/selenium.yaml`). Selenide and Serenity import the same BOM version. A test keeps every `selenium-bom` import on one version.
