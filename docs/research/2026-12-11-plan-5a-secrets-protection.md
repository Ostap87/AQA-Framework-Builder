# Plan 5a research — secrets protection (improvement B4)

Date: 2026-12-11. Method: GitHub release pages and API of `gitleaks/gitleaks`, `gitleaks/gitleaks-action`,
`betterleaks/betterleaks` and `pre-commit/pre-commit`; the gitleaks README and `.pre-commit-hooks.yaml` of tag v8.30.1;
Docker Hub tags of `zricethezav/gitleaks`; the winget and Scoop manifests; the release binary
`gitleaks_8.30.1_windows_x64.zip` (checksum checked) run locally against every project of the plan-3l harness output
(201 generated projects) and against scratch repositories. Anything not fetched or run this session is marked
**NOT VERIFIED**.

## 0. Summary / recommendation

Improvement B4 of `docs/improvements.md`: "optional pre-commit with gitleaks + the `.env.example` template". The
`.env.example` template already exists (plan 3c2: names only, no values, `.env` and `.env.*` git-ignored except
`.env.example`), so B4 adds the scanner:

* a new option **Gitleaks** in the Code quality step (new group "Secret scanning"), MIT, free, not selected by default;
* `.gitleaks.toml`: the built-in gitleaks rules (`[extend] useDefault = true`) plus a narrow allowlist of build output;
* `.githooks/pre-commit`: a POSIX `sh` hook (Git for Windows runs it with its own `sh`) that scans the staged changes with
  `gitleaks git --pre-commit --staged`; `init-git.sh` / `init-git.ps1` set `core.hooksPath` to `.githooks` in the
  generated repository;
* a `secrets` job (stage / step / build) in each of the seven CI configurations: it downloads the pinned gitleaks
  8.30.1 Linux binary, checks its SHA-256 and scans the whole git history.

No generated project of the 3l harness has a finding with the default rules (§3), so the allowlist only covers build
output (`target/`), which is git-ignored anyway but is scanned by `gitleaks dir` after a build.

## 1. Tools and versions

| Tool | Version (2026-12-11) | Licence | Notes |
|---|---|---|---|
| gitleaks | **8.30.1** (2026-03-21) | MIT | 31.7k stars. README: "feature complete… future releases will be security patches only", focus moved to Betterleaks. Assets for linux/darwin/windows x64/arm64 and `gitleaks_8.30.1_checksums.txt` (SHA-256). |
| Docker image | `zricethezav/gitleaks:v8.30.1`, `ghcr.io/gitleaks/gitleaks:v8.30.1` | MIT | alpine 3.22 with git; `ENTRYPOINT ["gitleaks"]`, `safe.directory '*'`. |
| gitleaks-action | v3 (2026-05-30, Node 24) | commercial licence key | Needs the `GITLEAKS_LICENSE` secret (free key, sign-up form) for repositories of an **organisation**. Not used. |
| Betterleaks | 1.10.1 stable; 2.0.0-rc.19 | MIT | The successor by the gitleaks author, created 2026-02; v2 is still a release candidate. Deferred (§5). |
| pre-commit framework | 4.7.0 (2026-10-13) | MIT | Python. The gitleaks repository offers hooks `gitleaks` (builds from source: needs Go), `gitleaks-docker` and `gitleaks-system` (gitleaks on PATH); all run `gitleaks git --pre-commit --redact --staged --verbose`. `pre-commit install` refuses to install while `core.hooksPath` is set. |
| Package managers | winget `Gitleaks.Gitleaks` 8.30.1, Scoop `gitleaks` 8.30.1, Homebrew `gitleaks` | — | For the README install line. |

SHA-256 of `gitleaks_8.30.1_linux_x64.tar.gz` (from `gitleaks_8.30.1_checksums.txt`):
`551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb`. The Windows x64 zip downloaded here matched its line
(`d29144deff3a68aa93ced33dddf84b7fdc26070add4aa0f4513094c8332afc4e`).

## 2. gitleaks behaviour checked locally (8.30.1, Windows)

* `gitleaks git --pre-commit --staged --redact --verbose --no-banner` in a repository **without any commit** (the first
  commit of `init-git`) works: "0 commits scanned", scans the staged content, exit 0 when clean, exit 1 with a staged
  AWS access key (rule `aws-access-token`, the secret printed as `REDACTED`).
* Configuration precedence: `--config`, `GITLEAKS_CONFIG`, `GITLEAKS_CONFIG_TOML`, then `<target>/.gitleaks.toml`, so
  both the hook and the CI scan of `.` pick up the project file without a flag.
* Config format of 8.25+: `[extend] useDefault = true`; global `[[allowlists]]` (the old `[allowlist]` still works);
  `gitleaks:allow` comment on a line; `.gitleaksignore` with finding fingerprints; `--baseline-path`.
* `gitleaks git` reads `git log -p`: a shallow clone only scans the fetched commits, so the CI jobs fetch the full history
  (GitHub `fetch-depth: 0`, GitLab `GIT_DEPTH: "0"`, Bitbucket `clone: depth: full`, Azure `fetchDepth: 0`; CircleCI
  `checkout`, Jenkins and TeamCity agent-side checkout clone the full history by default — **NOT VERIFIED** on the services).

## 3. Scan of the generated projects

`gitleaks dir` (default rules) over all 201 projects of the plan-3l harness output (`C:\fbh`, after their Maven builds):
14 findings, **all** `generic-api-key` in `target/protobuf-maven-plugin/.../incremental-build-cache/3.0/previous.json`
(build output: hashes of the generated sources). No finding in generated sources, configuration, `.env.example`,
the Keycloak realm (`aqa-tests-local-only-secret`) or the Vault dev token (`aqa-local-only-root-token`). Hence the
allowlist of `.gitleaks.toml` lists only build output (`target/`, `.allure/`); `.env.example` is **not** allowlisted
(it must never hold a value, so a finding there is real).

## 4. CI design

* One `secrets` job per CI, on pull requests / pushes / manual runs, not on the nightly schedule (like `quality` and
  `sonar`). It needs no secret, so it always runs.
* Same POSIX script everywhere: `curl` the pinned Linux x64 tarball from the GitHub release, `sha256sum -c` against the
  pinned checksum, `tar -xzf`, then `gitleaks git --redact --verbose --no-banner .`. The tools are present on the images
  and agents the templates already use (`cimg/openjdk`, `ubuntu-latest`); Jenkins and TeamCity agents need `curl`, `tar`
  and `sha256sum` (coreutils) — documented.
* gitleaks-action is not used (licence key for organisations); the Docker image is not used as a job image (entrypoint
  handling differs per CI; Bitbucket and CircleCI would need extra settings), the binary works the same in all seven.
* GitLab and Bitbucket clone as another user than the `cimg/openjdk` user, so the job marks the checkout as a
  `safe.directory` first (otherwise `git log` stops with "dubious ownership"). **NOT VERIFIED** on the services.

## 5. Deferred

* **Betterleaks** as an alternative option: wait for a stable v2 (the gitleaks author's successor; same config format
  is planned to stay compatible). Switching later is a catalog change plus the templates.
* **pre-commit framework** file (`.pre-commit-config.yaml`): not generated — it needs Python and either Go, Docker or
  gitleaks on PATH, and cannot coexist with `core.hooksPath`; the README shows the snippet for teams that use it.
* **TruffleHog** (AGPL-3.0, verifies secrets against live services) and **detect-secrets** (Python, baseline workflow):
  not offered; one scanner is enough for the goal and gitleaks has no runtime dependency.
* Server-side protection (GitHub push protection / secret scanning, GitLab secret push protection): platform settings,
  mentioned in the README, not generated.
