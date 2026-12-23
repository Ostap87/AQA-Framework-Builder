# Plan Y1a: the two hardening branches in one PR

**Goal:** merge `plan/hardening-fu` (`bfcc2f70`, Java and TypeScript) and `plan/hardening-py` (`488bffcd`, Python) into
one PR on `main` 5f04eb9 (#82). Both were developed, tested and security-reviewed on their own on #77; the work here is
the merge and the checks on the fresh `main`.

**Out of scope:** the Testcontainers ports on 127.0.0.1 (plan Y1b), FU-9…FU-12 and FU-15, C#, `catalogVersion` and the
changelogs (raised at integration).

## Constraints

- Both sides keep their behaviour; checked logic changes only for a conflict or a review finding.
- The decision numbers of the branches stay: R-J540…R-J551, R-T440…R-T449, R-T460…R-T463, R-P680…R-P691.
- `expect` values come from harness runs, not from arithmetic.
- Output changes only in combos with auth, CI or compose; every `cs-*` combo is byte-identical.

## Tasks

- [x] Merge `plan/hardening-fu`: `docs/decisions.md` and `generate-typescript-infrastructure.test.ts` keep both blocks,
      `generate-typescript-quality.test.ts` keeps the stricter gitleaks pattern of `main`.
- [x] Merge `plan/hardening-py`: `docs/decisions.md` keeps both blocks; the Python block cites R-T460 and R-T463 (the
      final numbers of R-T450 and R-T453 of the TypeScript branch); the limitations closed by R-P680 are marked.
- [x] Read the auto-merged templates: the `docker` jobs of #79 use no secret, so R-J541 and R-T443 hold for them.
- [x] Decision numbers are unique; typecheck, catalog validation, changelog check and the tests of the touched files.
- [x] Output of all 424 combos against `main`; actionlint on the generated workflows; `app:build`.
- [x] QA; security review of the merged diff; their findings fixed (R-T700, R-T701, R-P800) and rechecked.
- Harness of the changed combos with `HARNESS_DOCKER=1`, the full `npm test` and CI: numbers in the report of the PR.
