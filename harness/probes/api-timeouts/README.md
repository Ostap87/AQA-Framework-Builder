# Probe of the API client timeouts (plan w3)

`ApiTimeoutsProbeTest.java` checks on a generated Java project that every API client gives up on a server that accepts
the connection and never answers, and on one that stops in the middle of the response body. The harness does not run it:
the test waits for real timeouts and would change the test counts of every combination with an API client. Run it by hand
when the version of an HTTP library or the JDK changes in the catalog, or when a client template changes.

## How to run

1. Generate projects with Maven, JUnit and examples that together have all clients, for example the harness combinations
   `api-clients-junit6-multi` (REST Assured, Retrofit, OkHttp, Java HttpClient), `playwright-api-junit6-multi` and
   `api-extras-junit5-single` (the previous REST Assured).
2. Copy `ApiTimeoutsProbeTest.java` into `src/test/java/.../tests/api` of the project (the API tests module). Replace `PKG`
   in the first line with that package and `BASE` in the strings with the base package of the project.
3. Run `./mvnw test -Dtest=ApiTimeoutsProbeTest -Dsurefire.failIfNoSpecifiedTests=false`.

The output has one `PROBE-TIMEOUT` line for each client and server; the test passes when every line says `gave-up`.
