# Plan 7c2 research: protocols (GraphQL, gRPC, data formats, WebSocket, SOAP, FHIR, streaming) for TypeScript projects

Date: 2026-12-14. Plan: `docs/superpowers/plans/2026-12-14-plan-7c2-ts-protocols.md`. Versions from the npm registry
(`npm view <package> version`) on the day; no pre-releases. Scope: the protocols row of the user-approved parity list,
without the protocols that need Docker (Kafka and RabbitMQ come with Testcontainers in plan 7c3).

## 1. Java feature → TypeScript analog (this stage)

| Java (step `protocols`) | TypeScript (7c2) | Notes |
|---|---|---|
| GraphQL over REST Assured | graphql-request 7.4.0 + graphql 16.15.0 | A minimal GraphQL client; `gql` documents, typed `request<T>()`. |
| grpc-java | @grpc/grpc-js 1.14.7 + @grpc/proto-loader 0.8.1 | The official pure-JavaScript gRPC; the `.proto` is loaded at run time. |
| protobuf-java | protobufjs 8.8.1 | Loads a `.proto` and encodes, decodes and verifies messages. |
| Apache Avro | avsc 5.7.9 | Avro schemas (`.avsc`) and the binary encoding in pure JavaScript. |
| WebSocket (OkHttp, Tyrus) | ws 8.23.2 | The WebSocket client and server of the Node ecosystem. |
| Playwright WebSocket | Playwright `page.routeWebSocket` (built in) | No package; mocks the server side of a page's WebSocket. |
| SOAP over REST Assured | soap 1.14.2 | A WSDL-driven client (`createClientAsync`, `<Operation>Async`). |
| HAPI FHIR | fhir-kit-client 2.0.3 + @types/fhir 0.0.44 | A FHIR R4 REST client; the types are the official FHIR resource types. |
| Streaming manifests (HLS, DASH) | m3u8-parser 7.2.1 + mpd-parser 1.4.1 | The parsers of video.js; `@types/m3u8-parser` 7.2.6, mpd-parser ships no types. |
| Kafka, RabbitMQ | — (plan 7c3) | Need a broker: with Testcontainers and the Docker infrastructure of the harness. |
| Prowide SWIFT | — | Java only; no maintained JavaScript library for SWIFT MT/MX messages. |

## 2. Lab results (Windows, Node.js 24.24.0, npm 11.21.3, TypeScript 6.0.3, Playwright Test 1.65.2)

A generated `ts-defaults-node24-single` project with the nine options: one client per option under
`src/protocols/<area>/` (`graphql`, `grpc`, `protobuf`, `avro`, `websocket`, `soap`, `fhir`, `streaming`), one spec per option under `tests/protocols/` against an in-process stub, all green, `tsc
--noEmit` clean.

- **graphql-request:** `new GraphQLClient(url).request<T>(document, variables)`; GraphQL errors reject with a
  `ClientError` carrying `response.errors`. A stub answering `POST` with `{ data }` / `{ errors }` is enough; no GraphQL
  server package is needed.
- **@grpc/grpc-js + proto-loader:** `loadSync(proto, { keepCase, longs: String, enums: String, defaults, oneofs })`
  and `loadPackageDefinition` give a client constructor; the in-process server binds `127.0.0.1:0`
  (`bindAsync` returns the port) with `ServerCredentials.createInsecure()`. A missing user ends with
  `status.NOT_FOUND`.
- **protobufjs:** `loadSync(path)` → `lookupType`; `verify` returns an error string for a wrong field type,
  `encode(...).finish()` / `decode` round-trip.
- **avsc:** CommonJS, so a default import under ESM (`import avro from 'avsc'`); `avro.Type.forSchema(schema)`,
  `toBuffer` / `fromBuffer` / `isValid`. The binary is plain Avro, without the 5-byte schema-registry header.
- **ws:** `new WebSocketServer({ host: '127.0.0.1', port: 0 })`, `server.address().port`; the client waits for
  `open` and collects messages. The optional peers `bufferutil` and `utf-8-validate` are not needed.
- **Playwright `routeWebSocket`:** the route handler can `ws.send()` on connect without `connectToServer()`;
  verified on Chromium (Microsoft Edge channel), Firefox and WebKit (`ts-yarn-protocols-firefox-webkit-single`).
- **soap:** `listen(server, path, service, wsdl)` serves a WSDL-described service on a plain `http.Server`;
  `createClientAsync(wsdl, {}, endpoint)` takes a WSDL URL (`.../users?wsdl`) or a local file, each operation gets an
  `<Operation>Async` method, and a fault rejects with `root.Envelope.Body.Fault`.
- **fhir-kit-client:** `new Client({ baseUrl })`, `read({ resourceType, id })`, `search({ resourceType,
  searchParams })` returns a searchset `Bundle`; a 404 rejects with `response.status` and the `OperationOutcome` in
  `response.data`.
- **m3u8-parser / mpd-parser:** `new Parser()`, `push`, `end`, `manifest`; `mpd-parser.parse(xml, { manifestUri })`.
  mpd-parser ships no declaration file, so the project declares the used subset in `mpd-parser.d.ts`.

## 3. Installation findings

- **graphql-request 7.4.0 declares the peer `graphql: 14 - 16`**: graphql 17.1.0 is the latest, but it breaks the peer
  (npm `ERESOLVE`), so the option pins graphql 16.15.0.
- **@grpc/proto-loader 0.8.1 depends on protobufjs `^7.5.5`**: the nested protobufjs 7.6.6 has `postinstall: node
  scripts/postinstall` (a version check only). npm 11 blocks it and warns, pnpm 12 fails (`ERR_PNPM_IGNORED_BUILDS`)
  until it is ruled on, so the variant lists `blockedScripts: [protobufjs]` (npm `allowScripts`, pnpm `allowBuilds`).
  The standalone protobufjs 8.8.1 has no install script.
- **Engines:** soap `node >=20.19`, fhir-kit-client `>=20`, m3u8-parser and mpd-parser `^22.13 || >=24`; every Node
  option of the catalog (22, 24, 26) satisfies them.
- No option needs `acceptPeers`; all nine install with npm 11, pnpm 12 and Yarn 4 without warnings except the blocked
  script above.

## 4. Where the files go

- Clients under `src/protocols/<area>/`, the shared in-process HTTP stub helper `src/protocols/httpStub.ts` (from the
  shared template folder `protocols-http`, rendered once even when several options list it), specs under
  `tests/protocols/`, the manifest fixtures under `tests/protocols/fixtures/streaming/`.
- Data files (`.proto`, `.wsdl`, `.avsc`) sit next to their client and are copied verbatim; the code finds them with
  `import.meta.dirname`, so the paths hold in both layouts.
- Multi-module: a `framework-protocols` library module and a `protocols-tests` module (kinds `protocols` and
  `tests-protocols`); `playwright-websocket` belongs to the UI module (it needs `page`) and requires a Playwright web
  option.
- Non-browser specs run once, in the `no-browser` Playwright project, as the API specs.
- The import specifier of a multi-module project grows with the artifactId: the `fitImport` helper prints an import
  with several names on one line when it fits in 120 characters, otherwise one name per line, as Prettier does.
