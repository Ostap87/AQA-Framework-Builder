# Research: plan 7f2 — non-functional checks for TypeScript

Date: 2026-12-14. Machine: Windows 11, Node.js 22.24.0 / 24.24.0 / 26.15.0, Docker 29.10.1, Microsoft Edge 159.
Versions come from `npm view <package> version license engines`, Docker Hub and GitHub releases on that day.

## Packages, images and binaries

| Option | What | Version | Licence | Engines / notes |
| --- | --- | --- | --- | --- |
| axe-playwright | `@axe-core/playwright` (+ `playwright-core` 1.65.2 as its peer) | 4.14.1 | MPL-2.0 | Node >= 22.12 |
| playwright-visual | Playwright Test `toHaveScreenshot` | 1.65.2 | Apache-2.0 | no package |
| k6 | `grafana/k6` image, `@types/k6` | 2.4.0 / 2.4.1 | AGPL-3.0-only / MIT | image from 2026-11-12 |
| gatling-js | `@gatling.io/core`, `http`, `cli` | 3.16.102 | Apache-2.0 | bundle: Oracle GraalVM 25.0.5.1, ~408 MB |
| artillery | `artillery` | 2.0.34 | MPL-2.0 | Node >= 22.18; own Playwright 1.62.1 |
| lighthouse | `lighthouse` | 13.8.0 | Apache-2.0 | Node >= 22.19 |
| zap | `zaproxy/zap-stable` image | 2.17.1 | Apache-2.0 | image from 2026-11-29 |
| dependency-audit | package manager audit; OSV-Scanner image / action | 2.7.1 | Apache-2.0 | `ghcr.io/google/osv-scanner` |
| toxiproxy | `ghcr.io/shopify/toxiproxy`, `@testcontainers/toxiproxy`, `toxiproxy-node-client` | 2.13.0 / 12.2.2 / 4.1.0 | MIT / MIT / ISC | Testcontainers 12 asks Node >= 22.22 |

## Prototype results (`C:\Dev\tmp-7f2-proto`, removed at the end)

- axe on Edge: 0 violations on the login and home pages of the demo SUT.
- Lighthouse through the debugging port of the browser Playwright launched (Edge): performance 1, accessibility 1,
  best practices 0.96, SEO 0.9; chrome-launcher is not needed.
- k6 2.4.0 in Docker ran the TypeScript scenario natively against the demo SUT through `host.docker.internal`:
  25 requests, 0 % failed, exit 0; `tsc` with `@types/k6` is clean.
- Gatling JS 3.16.102: the CLI downloads the bundle into the Gatling home; runs passed on Node 22.24.0, 24.24.0 and
  26.15.0. On Windows the JVM failed with `Unable to establish loopback connection` while its Unix domain socket lived in
  the user's temp folder; `jdk.net.unixdomain.tmpdir=<folder>` (passed by the CLI as a system property) fixes it.
- Artillery 2.0.34: the HTTP scenario and the Playwright-engine scenario (channel msedge) passed, 0 failed users. Its
  TypeScript processor is bundled as CommonJS, which fails in a `"type": "module"` project unless `dist/package.json`
  says `"type": "commonjs"`. Install scripts: `@playwright/browser-chromium` (downloads Chromium), `unix-dgram`
  (native), `fsevents`, `protobufjs`.
- Toxiproxy 2.13.0 with host port forwarding (`testcontainers/sshd`): 3 tests passed. `createProxy` takes
  `{ name, upstream }`.
- ZAP 2.17.1 baseline in Docker: FAIL 0, WARN 10, PASS 58, HTML and JSON reports written.
- `npm audit --audit-level=high`: 18 moderate, exit 0. OSV-Scanner v2.7.1 in Docker (`scan source
  --lockfile=package-lock.json`): 10 medium vulnerabilities, exit 1 (it has no severity threshold).
- `toHaveScreenshot` without a baseline fails the run (also with `CI=1`) and writes it; with
  `--update-snapshots=all` the run writes the baseline and passes.

## Design questions and answers

- Smoke, full and separate scripts: smoke runs the configuration specs of each tool and one axe check; every tool has
  its own script; a11y and visual are tagged runs; Toxiproxy is `@docker` (R-T501…R-T503, R-T511).
- Harness: tagged runs twice, `HARNESS_NONFUNCTIONAL=1` for the tool scripts (R-T512, R-T513).
- Visual baselines: per OS; CI baselines in the Playwright image (R-T512, R-T514).
- Lighthouse and the browser channel: Playwright launches the browser, Lighthouse connects (R-T508).
- Audit per package manager with a generator test for npm, pnpm and Yarn (R-T510).
- CI: the nonfunctional job in all seven CI templates; GitHub Actions fully (R-T514).
