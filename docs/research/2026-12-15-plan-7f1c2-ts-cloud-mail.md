# Research for plan 7f1c2: the Utilities step for TypeScript (cloud storage and mail)

Probe run on 2026-12-15 (Windows 11, Node.js 24 through fnm; npm 11, pnpm 12 and Yarn 4 through Corepack; Docker
Desktop with Docker Engine 29; Microsoft Edge as the browser). Steps:

- A prototype project with the six options and one spec each ran its smoke tests offline and its `@docker` tests
  against real containers.
- Three generated projects ran `typecheck`, `lint`, `format:check` (where chosen), `test`, `test:smoke` and
  `test:docker` (see the "Перевірено" line of plan 7f1c2 in `docs/decisions.md`).

This is the second half of the Utilities step. Stage 7f1c1 brought the libraries that work offline; this stage brings
the clients that need a service, with the service in a container for the `@docker` tests.

## The Java step and its TypeScript analogs

| Java (`utilities`) | TypeScript | Why |
|---|---|---|
| AWS SDK for Java 2 (S3) (`aws-sdk`) | `@aws-sdk/client-s3` 3.1189.0 | The official modular AWS SDK v3, with its own types |
| MinIO Java SDK (`minio`) | `minio` 8.0.7 | The MinIO JavaScript SDK, with its own types |
| Azure SDK for Java (Blob Storage) (`azure-sdk`) | `@azure/storage-blob` 12.34.0 | Microsoft's official client |
| Google Cloud Storage (`google-cloud`) | `@google-cloud/storage` 9.0.0 with `google-auth-library` 11.4.0 | Google's official client; the auth library is needed by the emulator tests (see below) |
| Angus Mail (`angus-mail`) | `nodemailer` 10.6.6 | The e-mail library of Node.js: SMTP, attachments, a stream transport for offline checks |
| GreenMail (`greenmail`) | Mailpit (`axllent/mailpit:v1.35.1`), no npm package | A test SMTP server with a REST API; GreenMail has no Node.js port and MailHog is no longer maintained |

The test services start through Testcontainers 12.2.2 (a dev dependency, as in plans 7c3 and 7d1):

| Option | Service in the `@docker` tests |
|---|---|
| `aws-sdk-s3`, `minio` | RustFS `rustfs/rustfs:1.0.7` (S3-compatible), through `GenericContainer` |
| `azure-storage-blob` | Azurite `mcr.microsoft.com/azure-storage/azurite:3.38.0`, through `@testcontainers/azurite` 12.2.2 |
| `google-cloud-storage` | `fsouza/fake-gcs-server:1.56.1`, through `@testcontainers/gcloud` 12.2.2 |
| `mailpit` | `axllent/mailpit:v1.35.1`, through `GenericContainer` |

## Findings of the prototype

- **No MinIO server image.** MinIO no longer publishes images of its server, and the repository of LocalStack (the
  usual AWS emulator) is archived. RustFS is an S3-compatible server under Apache-2.0 with current images; both S3
  options share its helper `src/utilities/s3TestServer.ts` (template folder `util-s3-server`).
- **RustFS readiness.** `/health` answers before the S3 API does: for a short while the API returns 503. The wait
  strategy polls `/health/ready`.
- **S3 addresses.** A server in a container needs path-style addresses (`forcePathStyle: true`); the S3 helper turns
  them on whenever `S3_ENDPOINT` is set.
- **S3 region.** An explicit region overrides the SDK's own lookup (`AWS_REGION`, a profile in `~/.aws/config`), and
  without `followRegionRedirects` a request to a bucket in another region fails with a 301. The helper therefore sets
  the region only from `S3_REGION`, or for an `S3_ENDPOINT` server (`AWS_REGION` or `us-east-1`).
- **MinIO listing.** A recursive `listObjectsV2` yields objects only (no prefixes), so the spec collects the names in a
  loop without a condition (the Playwright ESLint rule `no-conditional-in-test`).
- **Azure 404.** `RestError.code` is undefined for a missing blob; the spec checks `exists()` and `statusCode`.
- **Google credentials.** `@google-cloud/storage` always looks for Google credentials. Against fake-gcs-server
  `createBucket` works without them, but `file.save` fails with "Could not load the default credentials". The spec
  passes `new PassThroughClient()` of `google-auth-library` as `authClient`, so the library is a direct dependency.
- **Mailpit.** It needs no npm package: the helper `src/utilities/mailpit.ts` starts the container and reads messages
  with `fetch` through its REST API (`/api/v1/messages`, `/api/v1/search`, `/api/v1/message/{id}`, `/api/v1/send`,
  `DELETE /api/v1/messages`). With
  Nodemailer chosen the spec also sends a message over SMTP and reads it back; without it, only the HTTP API is used.
- **Nodemailer offline.** `streamTransport` with `buffer: true` builds the message without a server, so the smoke test
  checks the envelope, a header and an attachment.

## Findings of the generated projects

- **Two copies of google-auth-library (pnpm).** The storage client asks for `google-auth-library ^11.3.1`. pnpm 12,
  with its minimum release age, resolved that range to an older release than the project's own pin, so the project had
  two copies and `typecheck` failed: `PassThroughClient` of one copy is not the `AuthClient` of the other (TS2322). The
  option pins the transitive copy with `pinDependencies` (plan 7d4): npm `overrides`, pnpm `overrides` in
  `pnpm-workspace.yaml`, Yarn `resolutions`. After that npm, pnpm and Yarn each install one copy.
- **Release age (G11).** Yarn 4 quarantined `@google-cloud/storage` 9.1.0, published the day before. Four packages were
  younger than three days, so the catalog takes the newest release that is at least three days old:

  | Package | Newest | Taken |
  |---|---|---|
  | `@aws-sdk/client-s3` | 3.1190.0 (2026-12-14) | 3.1189.0 (2026-12-10) |
  | `@google-cloud/storage` | 9.1.0 (2026-12-14) | 9.0.0 (2026-11-12) |
  | `google-auth-library` | 11.4.1 (2026-12-14) | 11.4.0 (2026-12-08) |
  | `nodemailer` | 10.6.7 (2026-12-13) | 10.6.6 (2026-12-09) |

- **npm audit.** It reports ten findings, none in code that this stage writes:
  - seven moderate ones through Testcontainers 12.2.2 (archiver → glob, minimatch), shared by every option with
    Docker tests since plan 7c3; Testcontainers 12.2.3 fixes them but is younger than three days;
  - three high ones through `minio` 8.0.7 (`query-string` 7 → `decode-uri-component` 0.2, and `stream-json` 1). The
    fixes are in new major versions of those packages, outside the ranges of the newest MinIO SDK, so no override is
    taken. The packages parse URLs and JSON of the storage the tests talk to.
- **Deprecated transitive packages.** npm and pnpm warn about `glob` 10.5.0 (through Testcontainers, as in plan 7c3) and
  `node-domexception` 1.0.0 (through the Google client).
- **Template files without `.hbs`** are copied as they are, so `s3.ts` and `mailpit.ts` must be Prettier-clean and end
  with a new line (found by `format:check`).

## Node.js 22

Testcontainers 12 asks for Node.js 22.22, so the five options with a container get the `warnWith node-22` constraint of
the existing Docker options. Nodemailer works on any supported Node.js. The Yarn combo runs on Node.js 24.
