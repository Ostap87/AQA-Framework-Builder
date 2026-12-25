# Probe of the credential mask of Karate (plan w3)

`KarateRedactionProbeTest.java` checks on a generated Java project that planted credentials (headers, cookies, JSON and
form fields) do not reach the HTML, JUnit XML, Cucumber JSON and JSON Lines reports of Karate, and that the server still
gets the real values. The harness does not run it. Run it by hand when the version of Karate changes in the catalog, or
when `karate-config.js.hbs` changes.

## How to run

1. Generate the harness combination `karate-junit6-single`.
2. Copy `KarateRedactionProbeTest.java` into `src/test/java/.../tests/api` and replace `PKG` in the first line with that
   package.
3. For the log, add `<logger name="karate" level="TRACE"/>` and `<logger name="io.karatelabs" level="TRACE"/>` before
   `<root` in `src/test/resources/logback-test.xml`.
4. Run `./mvnw test -Dtest=KarateRedactionProbeTest`, then search the console output and `target/logs/run.log` for
   `PLANTED-`: there must be no match. `VISIBLE-MARK` must be there, or the log holds no bodies and proves nothing.
