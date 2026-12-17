# Plan 9g–9h: Python parity, stages 7–8 — other web engines, infrastructure Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** stages 9g and 9h of the user-approved Python list (`files/python-parity-list.md`, rows 5, 19 and 24): the
Python web engines next to Playwright (`selenium`, `seleniumbase`, `stagehand`, `browser-use`), `axe-selenium`, and the
step `infrastructure` (containers, remote and cloud browsers, authentication, secrets). Java and TypeScript output stays
byte-identical; a Python selection without the new options generates the same files as plan 9b apart from
`catalogVersion`.

**Architecture:** as plan 9c–9f (catalog data, templates in `templates/python/<template>/`, generator helpers keyed by
tables, not option ids). The TypeScript stages 7g (`origin/plan/7g-ts-web-engines`, rulings R-T300 … R-T313) and 7h
(`origin/plan/7h-ts-infrastructure`) are the reference for the design of the same option ids; every difference is a
ruling.

**Tech Stack:** as plan 9b–9f, plus selenium, seleniumbase, stagehand (Browserbase), browser-use, axe-selenium-python
or axe-core injection, testcontainers / docker images, Authlib, hvac, boto3; current releases, pinned, checked on PyPI
on the day (G11: no release younger than 3 UTC days relative to `verifiedAt`, `verifiedAt` in UTC).

## Global Constraints

- All Global Constraints of plan 9c–9f apply unchanged (step orders, identity, purity, option texts en / uk, pins, uv /
  Poetry / pip and `single` / `multi`, the shared Docker / tagged-runs mechanism R-P119–R-P124, TDD, no
  `playwright install`, `PW_CHANNEL=msedge`, no push / PR / CI / full harness, the user's folders, shared files edited
  only by the coordinator, add-only edits in shared templates).
- Base: `plan/9g-python` (this plan on top of `plan/9b-python` 81fd684). Stream branches from it. 9h streams branch from
  `plan/9g-python` too; `selenium-grid` waits for the 9g integration.
- Option ids: Java / TypeScript ids where the role matches (`selenium`, `stagehand`, `axe-selenium`, `docker`, `podman`,
  `playwright-server`, `azure-playwright`, `browserstack-web`, `sauce-labs-web`, `testmu-ai-web`, `selenium-grid`,
  `auth0`, `okta`, `keycloak`, `entra-id`, `generic-oidc`, `hashicorp-vault`, `aws-secrets-manager`), otherwise the PyPI
  name (`seleniumbase`, `browser-use`).
- Tests that call an LLM or a paid cloud never run in `pytest`, `pytest -m smoke`, the harness or CI by default: they
  sit behind a tagged run (`taggedRuns: [ai]` or a cloud tag, as TypeScript R-T306) and fail with a clear message
  without the key. Smoke tests check the configuration only.
- A library that cannot run without a vendor account or a non-Python runtime that the project cannot pin is not added
  as a full option: record a ruling (dependency-only option, or excluded) with the evidence. Nothing is invented.
- Web engines and the `browsers` step: follow TypeScript R-T305 (engine browser from `BROWSER`, `chrome` default,
  `edge`, `firefox`; the driver from Selenium Manager; `conflictsWith` the Playwright browser options where they would
  multiply the runs) unless Python needs a different design (ruling).

## Streams

| Stream | Stage | Worktree / branch | Scope | R-P block |
|---|---|---|---|---|
| L1 | 9g | `C:\Dev\AQA-py9g1` / `plan/9g-py-l1` | `selenium`, `seleniumbase`; later `axe-selenium` | R-P240 … R-P259 |
| L2 | 9g | `C:\Dev\AQA-py9g2` / `plan/9g-py-l2` | `stagehand`, `browser-use` | R-P260 … R-P279 |
| M1 | 9h | `C:\Dev\AQA-py9h1` / `plan/9h-py-m1` | containers, remote and cloud browsers; later `selenium-grid` | R-P280 … R-P299 |
| M2 | 9h | `C:\Dev\AQA-py9h2` / `plan/9h-py-m2` | authentication, secrets | R-P300 … R-P319 |

## Tasks

### Task L1 — Selenium and SeleniumBase (stage 9g)

- [ ] `selenium` (selenium 4.x, Selenium Manager, a pytest fixture `driver` in the project's fixtures, page objects for
      the demo pages, the same login test marked smoke as `playwright-web`, screenshot on failure).
- [ ] `seleniumbase` (the role of Java `selenide`: its pytest plugin and `sb` fixture, page objects, smoke login test);
      decide and rule how it coexists with `selenium` (own pin of selenium or shared one, as Java keeps one line).
- [ ] Browser selection, CI templates (browsers present on the runners, no Playwright install when only WebDriver
      engines are chosen, as TypeScript R-T308), README / TUTORIAL sections.
- [ ] Generator tests; identity; new combos (for example `py-selenium-single`, `py-seleniumbase-poetry-multi`) run once
      with Edge.
- [ ] After the 9f integration (step `nonfunctional` exists): `axe-selenium` (axe-selenium-python if maintained,
      otherwise axe-core injection through `execute_script` — rule), `requiresAnyOf [selenium, seleniumbase]`.

### Task L2 — Stagehand and browser-use (stage 9g)

- [ ] `stagehand` (Browserbase's Python SDK, not the Java `stagehand`): verify on the day how the current Python SDK
      runs a local browser (local mode, bundled server, or Browserbase only). Mirror TypeScript R-T306 if local mode
      exists (page objects with locators in the default run, `act` / `extract` tests behind `taggedRuns: [ai]`, a
      clear failure without the API key); otherwise rule.
- [ ] `browser-use` (AI agent on a local Chromium / Edge through CDP): an agent task against the demo SUT behind
      `taggedRuns: [ai]`, a configuration smoke test, `.env` keys for the LLM provider; the default run never calls an
      LLM.
- [ ] README / TUTORIAL (costs, keys, how to run the `ai` run), CI (the `ai` run is not in CI, as TypeScript).
- [ ] Generator tests; identity; new combos run once (the default run only).

### Task M1 — containers, remote and cloud browsers (stage 9h)

- [ ] Step `infrastructure` (order 22, en / uk texts as the Java step).
- [ ] `docker` (Dockerfile on `mcr.microsoft.com/playwright/python` of the pinned Playwright, compose for the tests),
      `podman`, `playwright-server` (`connect` to a remote Playwright server), `azure-playwright` (verify Python support
      on the day; rule if absent), `browserstack-web`, `sauce-labs-web`, `testmu-ai-web` (cloud runs behind a tagged
      run, credentials from `.env` / CI secrets, never on PRs).
- [ ] After the 9g integration: `selenium-grid` (`requiresAnyOf [selenium, seleniumbase]`, Grid in Docker behind the
      `docker` tag).
- [ ] Generator tests; identity; new combos run once.

### Task M2 — authentication and secrets (stage 9h)

- [ ] `auth0`, `okta`, `keycloak`, `entra-id`, `generic-oidc` (Authlib client credentials / `storage_state` for the
      web engines, as TypeScript 7h `auth-client`), Keycloak in Docker behind the `docker` tag where Java / TypeScript
      run it.
- [ ] `hashicorp-vault` (hvac), `aws-secrets-manager` (boto3; shares the boto3 pin with `aws-sdk` of 9f — rule the
      merge order).
- [ ] Generator tests; identity; new combos run once.

### Integration (coordinator, per stage)

- [ ] Merge the stream branches into the stage branch; resolve overlaps.
- [ ] `catalogVersion` and changelog entry, decisions, README, CONTRIBUTING, roadmap.
- [ ] typecheck, targeted vitest, `catalog:validate`, Java / TypeScript identity, the new combos once, app e2e Python.
- [ ] QA review and an independent expert review per stream; findings fixed.
- [ ] Push, cancel CI, draft PR stacked on the 9b PR.

## Report format (every stream)

As plan 9c–9f: commits; rulings in the stream's block (Ukrainian, "— ціна помилки: …"); known limitations (Ukrainian);
verification; doc lines for the shared files.

## Next stage (not in this plan)

9i (presets, starters, PyPI freshness bot, `fb metrics` / `status` / `upgrade`, build time estimate for Python).
