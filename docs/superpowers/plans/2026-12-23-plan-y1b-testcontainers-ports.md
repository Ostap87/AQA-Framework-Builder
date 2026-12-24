# Plan y1b: Testcontainers publish their ports on 127.0.0.1

**Goal:** a generated project never opens the ports of its test containers to the network when the Docker engine is
local. The compose files already publish on 127.0.0.1; this plan does the same for Testcontainers in Java, Python and
TypeScript. With a remote engine, Testcontainers Cloud or tests in a container everything stays as before.

**One rule for the three languages:** the engine is local when the tests reach it on `localhost` or `127.0.0.1` (or
through a socket or named pipe), they do not run in a container and the server version does not contain
`testcontainerscloud`.

## Tasks

- [x] Inventory of every Testcontainers container in `templates/java`, `templates/python` and `templates/typescript`.
- [x] Java: `tests.support.LoopbackPorts`, registered through `META-INF/services` (R-J610…R-J613).
- [x] Python: every container goes through `publish_port` of `docker_runtime.py` (R-P810…R-P816).
- [x] TypeScript: `localContainer(Class, image)` in `src/docker/localContainer.ts` (R-T710…R-T715).
- [x] Ryuk in Python and TypeScript, an exception the user approved (R-P817, R-T716, R-T717). A new Testcontainers version
  needs this checked again.
- [x] A generator test per language, `packages/generator/test/generate-testcontainers-ports-*.test.ts`, red first.
- [x] Live check of the published address of each kind of container before and after the change.
- [x] Live check of Ryuk in Python and TypeScript: address, clean-up after a killed run.
- [x] Byte identity of all harness combos against the base; `cs-*` without differences.

The harness of the changed combos with `HARNESS_DOCKER=1`, the QA verdict and the verdict of the independent security
review are conditions of the merge; their results are in the pull request.

## Not in this plan

- The startup limit of the Oracle container tests.
