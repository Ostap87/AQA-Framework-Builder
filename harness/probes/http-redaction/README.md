# Probe of `api.HttpRedaction` (plan z1, finding 2)

`HttpRedactionProbeTest.java` checks on a generated Java project that planted credentials (bearer token, API key,
cookies) do not reach the REST Assured log or `allure-results`, and that the test still sends the real request and
gets the real response. The harness does not run it: a test like this inside the generated project would change the
test counts of every combination with REST Assured. Run it by hand when the version of REST Assured or of Allure
changes in the catalog, or when `HttpRedaction.java.hbs` changes.

## How to run

1. Generate a project with REST Assured, JUnit 5 or 6 and Maven, for example the harness combinations
   `allure3-junit6-single` (Allure 3) and `api-extras-junit5-single` (Allure 2). Generate it once for each version of
   REST Assured that the catalog offers (current, previous, newer).
2. Copy `HttpRedactionProbeTest.java` next to `UserSmokeTest.java` of the project (`src/test/java/.../tests/api`).
   Replace `PKG` in the first line with the package of `UserSmokeTest`, and `BASE` in the import with the base
   package of the project (the package of `UserSmokeTest` without `.tests.api`).
3. Run `./mvnw test -Dtest=HttpRedactionProbeTest -Dprobe.allure=true` (without `-Dprobe.allure=true` in a project
   that has no Allure).

The test passes when nothing leaks. Its output has one `PROBE-…` line for each check.

## What it reports and does not fail on

- `PROBE-LOG PLANTED-COOKIE-5 printed (documented)`: REST Assured prints the cookies of `cookie(...)` in its log; it
  can hide headers only.
- `PROBE-VALIDATION-LOG … responseHeaders=printed`: REST Assured 5 and 6 print the response headers as they are in the
  log of a failed check (`enableLoggingOfRequestAndResponseIfValidationFails`); REST Assured 7 masks them.

Both limits are in the README of the generated project and in the Javadoc of `HttpRedaction`.
