# Plan 7e3: TypeScript parity, stage 7 — ReportPortal and test management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the TypeScript `reports` step gets ReportPortal, and a new step `tms` (Test management) gets Qase and Allure
TestOps, the analogs of the Java options. Xray, Zephyr Scale, TestRail and Azure Test Plans follow in plan 7e4. Java
output stays byte-identical. Existing TypeScript selections change only by the catalog stamp (and the new step in the
TUTORIAL).

**Architecture:** three options. `reportportal` (step `reports`, template folder `reportportal`) adds
`src/reporting/reportPortal.ts`, which returns the agent's reporter entry only when `RP_ENABLE=true`, and the settings
in `env.ts`. `qase` (step `tms`, template folder `tms-qase`) adds the reporter to `playwright.config.ts` only when
`QASE_MODE` is not `off`, and an example test linked with the `QaseID` annotation. `allure-testops` (step `tms`, no
template folder, `requiresAnyOf` allure-playwright) wraps the GitHub Actions run in `allurectl watch`. Decisions
R-T134 … R-T139 in `docs/decisions.md`. Research in `docs/research/2026-12-14-plan-7e3-ts-reports-tms.md`.

**Tech Stack:** as plan 7e2; @reportportal/agent-js-playwright 5.5.0, playwright-qase-reporter 2.10.0, allurectl 2.24.3.

## Global Constraints

- Branch `plan/7e3-reports`, on top of `plan/7e2-config-logging`; its own PR after the PRs before it are merged.
- Java byte-identity for all Java combos; TypeScript combos change only in `catalogVersion` and the TUTORIAL step list,
  except the combos that get the new options.
- Package versions at least three days old (G11).
- TDD for the generator; expert subagent review.

## Tasks

### Task 1: catalog

- [x] Step `tms` (order 14; quality, vcs, ci and learning move down), options `reportportal`, `qase`,
      `allure-testops` (en/uk texts, license, pricing, sources, `verifiedAt`); `allure-testops` requires
      allure-playwright.
- [x] `catalogVersion` 2026.12.13 with a changelog entry.

### Task 2: templates

- [x] `reportportal`: `src/reporting/reportPortal.ts` and, with the examples, `tests/reporting/reportportal.spec.ts`.
- [x] `tms-qase`: `tests/tms/qase.spec.ts` (with the examples).
- [x] Core: `env.ts` (settings, envalid and convict entries), `playwright.config.ts` (reporters), `.env.example`,
      `.gitignore` (`build/qase-report/`), README (Reports, Test management, the added options).
- [x] GitHub Actions: RP and Qase variables from secrets, allurectl install and `allurectl watch`.

### Task 3: tests, harness and verification

- [x] Generator tests (`ReportPortal, Qase and Allure TestOps (plan 7e3)`): dependencies, reporters, env.ts with
      envalid and convict, `.gitignore`, workflow, README, the `requiresAnyOf` state; ReportPortal in the per-option
      file table.
- [x] Generated projects: npm single (ReportPortal, Qase, envalid), npm single without examples (ReportPortal,
      convict), Yarn 4 `multi` (allure-playwright, Allure TestOps, GitHub Actions): install, typecheck, lint,
      `format:check`, `test`, `test:smoke`; RP and Qase start-up errors and `QASE_MODE=report` probed by hand.
- [x] Combos: new `ts-reportportal-qase-single` and `ts-yarn-allure-testops-multi`.
- [ ] Typecheck, all unit tests, `catalog:validate`, Java identity, the new `ts-*` combos with `HARNESS_REQUIRE_ALL=1`;
      app build and e2e.
- [ ] Expert subagent review; findings fixed.
