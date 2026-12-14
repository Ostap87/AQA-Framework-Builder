# Plan 7h: TypeScript parity — the `infrastructure` step Implementation Plan

> **Resume note (remove when the plan is done):** work happens in the clone `C:\Dev\AQA-X7h`, branch
> `plan/7h-ts-infrastructure` from `origin/plan/ts-parity`; draft PR into `plan/ts-parity`. Finished tasks are ticked
> below; generated test projects and probes live in `C:\Dev\tmp-7h-*` (outside the repository, deleted at the end).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the TypeScript catalog gets the `infrastructure` step of Java, without Selenium Grid (it needs the Selenium
runner of plan 7g): Docker or Podman files, a Playwright server, four cloud browser services, five identity providers
and two secret stores. Java output stays byte-identical; existing TypeScript selections change only by the catalog
stamp.

**Architecture:** no new catalog field and no option id in `packages/*`. Step `infrastructure` (order 17, `learning`
moves to 18), select multi, optional, no default. Visible options keep the Java ids: `docker`, `podman`,
`playwright-server`, `azure-playwright`, `browserstack-web`, `sauce-labs-web`, `testmu-ai-web`, `keycloak`, `auth0`,
`okta`, `entra-id`, `generic-oidc`, `hashicorp-vault`, `aws-secrets-manager`; the hidden `auth-client` (autoInclude of
every identity provider) carries the shared token client. Container tests are tagged `@docker` (Testcontainers, as plan
7c3), tests of paid or external services `@cloud` (a new tagged run `test:cloud`). The harness gets the TypeScript
`expect` keys `cloud` and `container`. Research: `docs/research/2026-12-14-plan-7h-ts-infrastructure.md`; decisions
R-T400 … in `docs/decisions.md`.

**Tech Stack:** @azure/playwright 1.1.6, @azure/identity 4.14.1, browserstack-node-sdk 1.81.8,
@aws-sdk/client-secrets-manager 3.1189.0, testcontainers / @testcontainers/vault / @testcontainers/localstack 12.2.2;
images mcr.microsoft.com/playwright:v1.65.2-noble, node:<22.24.0|24.24.0|26.15.0>-trixie-slim,
quay.io/keycloak/keycloak:26.8.2, hashicorp/vault:2.2.2, localstack/localstack:4.14.0.

## Global Constraints

- Branch `plan/7h-ts-infrastructure`; draft PR into `plan/ts-parity`; merged only by the user.
- Java byte-identity for all Java combos (packages/** not touched by this plan except tests).
- No `npx` in templates of the project's own commands: `pm.run` / `pm.exec`.
- No secrets: credentials from environment variables, `.env.example` with empty values, local containers with values
  marked `local-only`.

## Tasks

### Task 1: research and probes

- [x] Versions, licenses, engines, install scripts, weekly downloads (`npm view`, 2026-12-14).
- [x] Probes: Keycloak, Vault, LocalStack (4.14.0 and 2026.11.3), Playwright server in a container, Azure config
  offline.

### Task 2: catalog

- [x] `steps/infrastructure.yaml`, `learning` order 18.
- [x] 15 option files (14 visible + `auth-client`), en/uk texts, licenses, sources, `verifiedAt: "2026-12-14"`.
- [x] `typescript-catalog.test.ts`: the step list and the options without packages.

### Task 3: templates

- [x] Core: `env.ts`, `.env.example`, `playwright.config.ts` (`connectOptions`), `tsconfig.json` (the Azure config),
  README section "Infrastructure", the `@cloud` tagged run in the npm scripts paragraph.
- [x] `infra-containers` (Dockerfile, .dockerignore, compose.yaml), `infra-remote-playwright`, `infra-browserstack`,
  `infra-sauce`, `infra-testmu`, `infra-azure-playwright`, `infra-auth`, `infra-auth-cloud`, `infra-keycloak`,
  `infra-secrets`, `infra-vault`, `infra-aws-secrets`.
- [x] Prettier, ESLint and `tsc` clean in the generated projects.

### Task 4: generator tests

- [x] `packages/generator/test/generate-typescript-infrastructure.test.ts`: image tag = @playwright/test, Node.js
  stage per build option, compose services exactly the chosen ones, no npx with pnpm/Yarn, no secrets, multi + pnpm,
  one Testcontainers version, connect options, cloud scripts.

### Task 5: harness

- [x] `expect.cloud` (test:cloud runs, lists the @cloud tests, executes none) and `expect.container` (compose config,
  docker build, smoke inside the image).
- [x] Combos `ts-infra-docker-single`, `ts-infra-auth-multi`, `ts-infra-secrets-single`, `ts-infra-cloud-single`,
  `ts-infra-no-examples-single` with exact counts.
- [ ] Every ts-* combo with `HARNESS_DOCKER=1`, 0 SKIP.

### Task 6: app

- [x] e2e: the Infrastructure step in the wizard, ZIP = CLI.

### Task 7: documentation and catalog version

- [x] decisions R-T400 …, "Відкладені відомі обмеження (план 7h)", CONTRIBUTING (harness keys).
- [x] catalogVersion 2026.12.10 and the changelog entry.

### Task 8: review and checks

- [ ] Expert review, `npm test`, `typecheck`, `catalog:validate`, `app:build`, `app:e2e`, Java identity.
- [ ] Manual `docker build` + `docker compose run` of `ts-infra-docker-single`.
