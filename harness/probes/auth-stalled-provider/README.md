# Probe: an identity provider that hangs (plan w3)

`AuthStalledProviderProbeTest.java` checks that `AuthClient` gives up after 30 seconds on a provider that stops inside its
response, that parallel tests share this failure (one request, not one after another), and that a waiting test can be
interrupted. The harness does not run it, because it waits for the real limit. Run it by hand when `AuthClient` changes.

1. Generate a Maven and JUnit project with `AuthClient`, for example `infra-playwright-server-auth0-junit5-java25-multi`.
2. Copy the file into a tests package of the project; replace `PKG` with that package and `BASE` with the base package.
3. Run `./mvnw test -Dtest=AuthStalledProviderProbeTest -Dsurefire.failIfNoSpecifiedTests=false` (about 35 seconds).

The line `PROBE-STALL` must say `requests=1`, about 0 seconds for the interrupted test and 30 for the others.
