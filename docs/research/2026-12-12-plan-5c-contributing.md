# Research: contributing guide, catalog schemas and PR validation (plan 5c, improvement C3)

Date: 2026-12-12. Scope: make it easy and safe for outside contributors to add or update a catalog tool (option) of
`catalog/java`: a guide, editor validation while editing the YAML, and a pull-request check with clear messages.

## 1. What the repository already has

- **JSON Schemas** (draft 2020-12) in `catalog/java/schema/`: `option`, `step`, `starter`, `preset`, `metrics`,
  `build-time`, `changelog`. The engine's `validateCatalog` (ajv `Ajv2020`, `allErrors`, strict mode) compiles exactly
  these files, then runs cross-reference rules a JSON Schema cannot express (unknown option and step references,
  duplicate ids, one `current` version, one version and scope per Maven coordinate, required steps have a default,
  criteria declared by the step, metrics cover the `githubRepo`s, the changelog replays to the catalog). So the
  schemas already are the single source of truth for the shape; there are no zod or hand-written TS shape validators to
  keep in sync. `catalog.json` (`catalogVersion`, `language`) has no schema.
- The schemas carry almost no `description`s (four), so an editor shows no help on hover. Some rules live only in TS:
  `sourceUrls` non-empty and `verifiedAt` format (also in the schema), criterion `source` must be https (in the
  schema). Option and step ids have no pattern in the schema although every id in the catalog is kebab case
  (`^[a-z0-9]+(-[a-z0-9]+)*$`, the starter and preset schemas already require it).
- **Issues carry no location**: `CatalogIssue` is `{ optionId?, stepId?, message }`; starter, preset, metrics and
  changelog issues have only a message. Messages of schema errors contain the JSON pointer
  (`option /versions/0/version must be string`).
- **Loaders**: `loadCatalogFromDir` (CLI) and `catalogFromFiles` (app) read `catalog.json`, `steps/*.yaml`,
  `options/**/*.yaml`, `starters/*.json`, `presets/*.yaml`, `metrics.json`, `build-time.json`, `changelog.yaml`. A YAML
  syntax error throws without the file name. A file with another extension (`options/web/foo.yml`) or in another place
  is silently ignored — a contributor's new option could simply not exist without any error.
- **Tests that guard the catalog**: `packages/cli/test/real-catalog.test.ts` validates the real catalog (empty issue
  list) and other suites check generation. The changelog (plan 5b) is replayed against the catalog, so a data change
  without `fb changelog add` fails `npm test`.
- **Harness**: 156 combos in `harness/combos/*.json` (a selection plus `expect`); every non-hidden option is selected by
  at least one combo except `mssql`, `oracle` (db) and `testrail`, `zephyr-scale` (tms); their hidden auto options
  `flyway-oracle`, `flyway-sqlserver`, `testcontainers-mssql`, `testcontainers-oracle` are therefore never generated.
  Nothing enforces coverage.
- **CI**: `ci.yml` (push and pull_request, `permissions: contents: read`; jobs unit, app e2e, harness on Ubuntu and
  Windows), `catalog-freshness.yml` (weekly bot, `permissions: {}` with per-job permissions). Actions pinned by major:
  `actions/checkout@v7`, `actions/setup-node@v7` (Node 24, npm cache), `actions/setup-java@v6`,
  `actions/upload-artifact@v7`. `packages/app/test/workflows.test.ts` parses the workflows and asserts their shape.
- **Docs**: the README has developer sections (checks, harness, changelog); there is no `CONTRIBUTING.md`, no PR
  template and no issue templates. Conventions are spread over the spec (§9 "Catalog maintenance"), the plan docs'
  Global Constraints and `docs/decisions.md`.

## 2. Editor integration

- **VS Code + Red Hat YAML** (`redhat.vscode-yaml`, yaml-language-server 2.x): supports JSON Schema draft-04, draft-07,
  2019-09 and 2020-12. A schema is associated by a modeline (`# yaml-language-server: $schema=<path>`, relative to the
  YAML file), an IntelliJ-compatible `# $schema: <path>` comment, an inline `$schema` property, or the
  `yaml.schemas` setting (key = schema path, relative paths resolved from the workspace root; value = glob or list of
  globs, `!` excludes). It shows `description` on hover and offers completion of `enum` values and property names.
  Source: https://github.com/redhat-developer/yaml-language-server#associating-schemas.
- **VS Code JSON** (built in): the `json.schemas` setting maps `fileMatch` globs to a schema `url` (starters,
  `catalog.json`, `metrics.json`, `build-time.json`).
- **IntelliJ IDEA**: JSON Schema mappings in *Settings → Languages & Frameworks → Schemas and DTDs → JSON Schema
  Mappings*, or a `# $schema: ./path.json` comment at the top of a YAML file
  (https://www.jetbrains.com/help/idea/yaml.html#use-schema-keyword).
- **Options**: (a) a modeline in each of the ~250 data files — works in every editor but touches every file, changes
  the bytes the changelog tooling and the freshness bot rewrite, and must be kept right when a file moves; (b) a
  committed `.vscode/settings.json` mapping plus `.vscode/extensions.json` recommending the extension — zero data
  changes, one place to maintain, can be tested; IntelliJ users add the mapping once (documented). Chosen: (b).
- An inline `$schema` property is not an option: the schemas use `additionalProperties: false` and the loaders would
  carry the key into the catalog.

## 3. Pull-request validation and annotations

- GitHub workflow commands: `::error file={name},line={line},col={col},title={title}::{message}` (also `warning`,
  `notice`) create annotations shown on the PR's "Files changed" tab. Property values escape `%`, CR, LF, `:` and `,`
  (`%25`, `%0D`, `%0A`, `%3A`, `%2C`); the message escapes `%`, CR and LF (actions/toolkit `command.ts`).
  `$GITHUB_STEP_SUMMARY` takes Markdown for the job summary.
  Source: https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands.
- **Line numbers**: the `yaml` package (already a dependency) parses with `parseDocument` + `LineCounter`, and
  `doc.getIn(path, true)` returns the node with its `range`; JSON files can be parsed by the same parser (JSON is
  YAML 1.2), so one code path maps an ajv `instancePath` (or the parent path plus `params.additionalProperty`) to a
  line and column in any catalog file.
- **Diff-aware checks**: the job can extract the base branch's catalog (`git archive <base> catalog/java | tar -x`)
  and compare option by option: a new or changed option must have a recent `verifiedAt`; the Markdown summary lists
  added, changed and removed options for the reviewer.
- **Where to run it**: a separate workflow on `pull_request` with a `paths` filter keeps the existing `ci.yml` untouched
  and gives the catalog check its own status line; read-only token; no secrets (safe for forks).
- **Templates**: `.github/pull_request_template.md` (checklist) and issue forms in `.github/ISSUE_TEMPLATE/*.yml`
  (`name`, `description`, `title`, `labels`, `body` with `markdown`, `input`, `textarea`, `dropdown`, `checkboxes`;
  `config.yml` with `blank_issues_enabled` and `contact_links`).
  Source: https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-issue-forms.

## 4. Contributor guide content (from the spec §9 and the plans' Global Constraints)

- File layout: `options/<step>/<id>.yaml` (file name = id, folder = step), required fields, `en`/`uk` texts (summary
  = what it is, details = "Why chosen … When not …"), `status`, `pricing.model`, `license.spdx` and `restrictive`
  (a paid or restrictive option is never a default), `depth` (`full` | `wired` | `dependency`) and `module`,
  `versions` (one `current`; `previous`/`newer` optional; `versionLine`/`versionHold` for the freshness bot),
  `verifiedAt` and `sourceUrls` (the Maven Central `maven-metadata.xml` the version was read from), `docsUrl`,
  `githubRepo` (then `fb metrics --write`), `criteria`, `constraints` (`requiresAnyOf` / `conflictsWith` need
  `fixStep`; `warnWith`), `autoInclude`, `templates`.
- Every data change: `fb changelog add` (plan 5b) and a `catalogVersion` bump; a harness combo that selects the new
  option; `npm test`, `npm run typecheck`, the combo in the harness.
- Templates and generator code: Global Constraints (pure engine and generator, catalog is data, byte-identical output
  unless intended, every generated project compiles and its smoke tests pass).
- Language: the repository's docs are English with decisions in Ukrainian; the wizard is bilingual. A guide in English
  plus a Ukrainian translation serves both audiences. A placeholder `uk` text is not possible (the schema requires a
  non-empty `uk`), so contributors who do not write Ukrainian give their best attempt (machine translation allowed,
  said in the PR) and reviewers correct it.

## 5. Sources

- yaml-language-server README, "Associating schemas" and supported drafts (2.1.0).
- JetBrains IntelliJ IDEA help, YAML → "Use $schema keyword".
- GitHub Docs, "Workflow commands for GitHub Actions"; actions/toolkit `packages/core/src/command.ts` (escaping).
- GitHub Docs, "Syntax for issue forms", "Creating a pull request template for your repository".
