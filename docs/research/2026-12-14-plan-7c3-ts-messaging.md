# Plan 7c3 research: message brokers (Kafka, RabbitMQ) with Testcontainers for TypeScript projects

Date: 2026-12-14. Plan: `docs/superpowers/plans/2026-12-14-plan-7c3-ts-messaging.md`. Versions from the npm registry
(`npm view <package> version`) and Docker Hub on the day; no pre-releases. Scope: the two protocols of the
user-approved parity list that need a broker, moved out of plan 7c2.

## 1. Java feature → TypeScript analog (this stage)

| Java (step `protocols`, group `messaging`) | TypeScript (7c3) | Notes |
|---|---|---|
| Kafka clients + Testcontainers Kafka | @confluentinc/kafka-javascript 1.11.1 + @testcontainers/kafka 12.2.2 | Confluent's client on librdkafka, KafkaJS-compatible API, own types. |
| RabbitMQ amqp-client + Testcontainers RabbitMQ | amqplib 2.4.4 + @testcontainers/rabbitmq 12.2.2 | The usual AMQP 0-9-1 client of Node; ships its own types since 2.x. |
| Testcontainers (JUnit `@Testcontainers`, tag `docker`) | testcontainers 12.2.2 (Node) | Tests tagged `@docker`, run by `test:docker`; they skip without Docker. |

kafkajs 2.2.4 was the usual pure-JavaScript choice, but its last release is from February 2023 and it is no longer
maintained; Confluent's client keeps the KafkaJS API shape (`KafkaJS.Kafka`, producer, consumer, admin), so examples
written for kafkajs carry over.

## 2. Lab results (Windows, Docker 29.10.1, Node.js 24 and 26, npm 11, pnpm 12, Yarn 4, Playwright Test 1.65.2)

- **@confluentinc/kafka-javascript 1.11.1:** its install script (`node-pre-gyp install --fallback-to-build`) downloads
  a prebuilt librdkafka binding for the Node ABI (127, 137, 147: Node 22, 24, 26) on win32-x64, Linux (glibc and musl)
  and macOS. ESM import: `import { KafkaJS } from '@confluentinc/kafka-javascript'`. Verified on Node 24 (npm, Yarn)
  and Node 26 (pnpm).
- **Kafka container:** `new KafkaContainer('confluentinc/cp-kafka:8.4.1').start()` (version 8 runs in KRaft mode, no
  ZooKeeper); the brokers are `${container.getHost()}:${container.getMappedPort(9093)}`. Producing to a topic created
  through the admin client and consuming from the beginning works in a few seconds after the start.
- **RabbitMQ container:** `new RabbitMQContainer('rabbitmq:4.4.1-management-alpine').start()`, then
  `container.getAmqpUrl()`; durable queues, `sendToQueue` with `persistent`, `get` with `noAck: false` and `ack`.
- **No Docker:** `getContainerRuntimeClient()` rejects; the specs call it once in `beforeAll` and `test.skip` the
  `@docker` describe, so a machine without Docker reports skipped tests instead of failures (checked with
  `DOCKER_HOST=tcp://127.0.0.1:1`).
- **Playwright JSON report:** `spec.tags` lists the tags without `@` (`["docker"]`), skipped tests included, so the
  harness can prove that the smoke and full runs held no container test.

## 3. Installation findings

- **Install scripts that must run:** the Confluent client needs its script. npm 11 runs it but warns about scripts not
  ruled on (`allowScripts` `{ name: true }` silences it), pnpm 12 fails with `ERR_PNPM_IGNORED_BUILDS` unless
  `allowBuilds` has `name: true`, and Yarn 4 skips it unless `dependenciesMeta` has `{ built: true }` (the binding is
  then missing at run time). Hence the new catalog field `allowedScripts`, mapped per package manager.
- **Install scripts that must not run:** testcontainers pulls ssh2 (optional cpu-features with `node-gyp rebuild`) and,
  through its modules, protobufjs; none is needed by the tests, so the variants list
  `blockedScripts: [cpu-features, protobufjs, ssh2]`.
- **Engines:** testcontainers 12 and its modules declare `node >=22.22`; the Node.js 22 option allows older 22.x
  releases, so both options carry a `warnWith [node-22]` constraint. amqplib asks for `>=18`.
- **Deprecated transitive package:** testcontainers depends on archiver, which pulls glob 10.5.0; npm prints a
  deprecation warning only.

## 4. Parallel workers and the file lock (Windows)

- The first `test:docker` run failed with `EBUSY` on `%TEMP%\testcontainers-node-<uid>.lock`: testcontainers writes
  that file before it takes the lock (proper-lockfile), and with `fullyParallel` every `@docker` test got its own
  worker process, so several processes wrote it at once.
- Fix: `test:<tag>` runs with `--workers=1`, and each `@docker` describe uses
  `test.describe.configure({ mode: 'default' })`, so its tests run in order in one worker and share one container.
  One worker also bounds the memory of the brokers.

## 5. Where the files go

- Clients under `src/protocols/kafka/` and `src/protocols/rabbitmq/`, specs under `tests/protocols/`, the shared Docker
  helper `src/docker/dockerRuntime.ts` (template folder `docker-tests`, rendered once when both options are chosen).
- Multi-module: the clients go to the `framework-protocols` module, the specs to `protocols-tests`, the Docker helper to
  the core module; npm packages live in the root `package.json`.
- Each spec has smoke tests of the message mapping that need no broker, and a `@docker` describe with the container.

## 6. Errors of the brokers (found in review)

- **amqplib emits `'error'` on the connection and the channel** when the server closes the channel (`404 (NOT-FOUND)`
  for a missing queue, `406` for a bad ack) or the connection drops; with no listener Node throws it from the socket
  handler and the Playwright worker dies. The helper listens on both, keeps the first failure and rejects the read in
  progress and every later read with it (checked: `consume` on a missing queue, then a second call).
- **A message that is not JSON** used to be acked before parsing, so it was lost. The helper now parses first; a bad
  message fails the read and is nacked with requeue after `cancel`, like surplus and late messages, so it stays in the
  queue and the consumer does not get it back at once.
- **Kafka:** a throw from `eachMessage` makes the client retry the same message, so a bad event stops the read and
  rejects it with `A Kafka event on "<topic>" is not JSON: <value>`.
