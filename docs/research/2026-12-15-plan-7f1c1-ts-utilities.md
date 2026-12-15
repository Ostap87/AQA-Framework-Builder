# Research for plan 7f1c1: the Utilities step for TypeScript (offline libraries)

Probe run on 2026-12-15 (Windows 11, Node.js 24 and 22 through fnm; npm 11, pnpm and Yarn through Corepack; Microsoft
Edge as the browser). Steps:

- A prototype project with the eight libraries and one spec each ran 15 tests (8 smoke), the full project 22 tests,
  75 with `--repeat-each=5` and 15 on Node.js 22.24.
- Three generated projects ran `typecheck`, `lint`, `format:check`, `test` and `test:smoke` (see the "Перевірено" line of plan 7f1c1 in `docs/decisions.md`).

The step is split in two. This stage (7f1c1) brings the libraries that work offline. Cloud storage (S3, Azure Blob,
Google Cloud Storage, MinIO) and mail (nodemailer with Mailpit) need Docker emulators and come in stage 7f1c2.

## The Java step and its TypeScript analogs

| Java (`utilities`) | TypeScript | Why |
|---|---|---|
| Guava, Commons Lang3, Commons Text | `lodash` 4.18.1 (with `@types/lodash` 4.17.28) | The most used utility library of npm. es-toolkit is the smaller ESM rewrite, mentioned in the option text |
| — (java.time) | `dayjs` 1.11.23 | Dates are a library job in JavaScript until Temporal is in every supported Node.js. Day.js is small, immutable and typed |
| jsoup | `cheerio` 1.2.0 | The HTML parser of Node.js with CSS selectors |
| Apache PDFBox | `pdfjs-dist` 6.5.438 | Mozilla's engine. pdf-parse wraps an older copy of it |
| Nimbus JOSE + JWT | `jose` 6.3.1 | JWT, JWS, JWE and JWK with no dependencies, on the Web Crypto API |
| JSch | `ssh2` 1.17.0 (with `@types/ssh2` 1.15.6) | A pure JavaScript client and server: the example runs against a server in the test process |
| Mockito, Mockito for JUnit | `sinon` 22.1.0 (with `@types/sinon` 22.0.2) and `msw` 3.0.10 | Playwright Test has no mocks. Sinon covers stubs, spies and fake timers; MSW covers HTTP calls of the test process |
| Awaitility | built in: `expect.poll`, `toPass` | Read-only default of the step |
| Surefire rerun, TestNG retry, JUnit Pioneer | built in: `retries` | Read-only default; `playwright.config.ts` already sets 2 on CI |
| Bouncy Castle | built in: `node:crypto` | Read-only default |
| Commons IO | built in: `node:fs/promises` | Read-only default |
| Lombok, MapStruct, Manifold, ClassGraph, Reflections, Hibernate Validator | — | Compile-time Java tools with no TypeScript counterpart. Validation lives in the Assertions step (Zod, Ajv) |
| AWS SDK, Azure SDK, Google Cloud, MinIO, Angus Mail, GreenMail | stage 7f1c2 | They need Docker emulators |

## Findings of the prototype

- **ssh2 is CommonJS.** Node.js ESM cannot import its named exports (`import { Server } from 'ssh2'` fails at run
  time), so the code imports the default export (`import ssh2 from 'ssh2'`, `new ssh2.Client()`) and the types
  separately (`import type { Client, ConnectConfig } from 'ssh2'`).
- **ssh2 install scripts.** The install script of `ssh2` and that of its optional dependency `cpu-features` only build
  a faster native cipher. Without them ssh2 uses its JavaScript one, and the example runs the same, so both are
  blocked:
  - npm: `allowScripts: false`;
  - pnpm: `allowBuilds: false`;
  - Yarn: does not run dependency scripts at all (`YN0004`).
- **The SSH test server.** It makes an ed25519 host key per start (`ssh2.utils.generateKeyPairSync`), listens on port 0
  of 127.0.0.1 and answers a table of commands; an unknown command exits 127. `close()` ends the open connections
  first, or `server.close()` waits for them.
- **pdf.js 6.**
  - Node.js loads the legacy build (`pdfjs-dist/legacy/build/pdf.mjs`).
  - The `isEvalSupported` option is gone.
  - The document proxy has no `destroy`; the loading task does, so `pdfText` calls `loading.destroy()` in `finally`.
  - pdf.js takes over the buffer it reads, so it gets a copy.
  - The engines of the package say `>=22.13.0 || >=24`.
- **MSW 3.**
  - `http` and `HttpResponse` come from `msw/http`, `setupServer` from `msw/node`.
  - `onUnhandledRequest` is renamed to `onUnhandledFrame`.
  - It intercepts `fetch` and `node:http` of the test process, and Playwright's `request` fixture too: the fixture
    runs in the worker on `node:http`, so while the server listens a `request.get` to a stubbed host gets the mock,
    and with `onUnhandledFrame: 'error'` a call to a real service fails (found in review). The README says to keep
    real API tests out of that `describe`.
  - A page in the browser is not intercepted, so the README points to `page.route` for the browser.
  - The engines say `>=22.12.0`.
- **Day.js plugins** are imported with their `.js` extension (`dayjs/plugin/utc.js`); without it Node.js ESM does not
  resolve them.
- **lodash** is CommonJS too: `import lodash from 'lodash'`.
- **Sinon fake timers** need `clock.tickAsync` when the code awaits promises between timers; `sinon.restore()` after
  each test removes the stubs and the fake clock.
- **The Playwright ESLint rules** want a blank line between `beforeAll`, `afterEach` and `afterAll` hooks (MSW spec).

## Node.js 22

pdf.js and MSW need a newer 22.x than the floor of the build option (`engines` of the generated project). Both get a
`warnWith node-22` constraint, as MQTT and OPC UA did in plan 7f1b: `.nvmrc` and CI take the latest 22.x. The Yarn
combo on Node.js 22 leaves them out.
