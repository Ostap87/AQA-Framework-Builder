# Plan y2: preset wording F1-F5, F8 and F11 (Java, TypeScript, Python)

**Goal:** the government, media, edtech and medical presets name the accessibility laws that apply and say where DRM can
really be tested. Only the texts, `sourceUrls` and `verifiedAt` of these presets change.

## Global constraints

- Generated READMEs show only `en`; `uk` is shown in the wizard. No backticks in preset texts.
- Texts that are the same in several languages stay word for word identical; only the media how-to sentence differs.
- `catalogVersion`, changelogs, templates and the C# catalog are not touched. Output changes only in the README of the
  `*preset-government*`, `*preset-media*`, `*preset-edtech*` and `*preset-medical*` combos of the three languages.

## Tasks

- [x] Compare the reviewed "current" texts with `main` 5f04eb9: none of the changes was there yet.
- [x] Re-open the primary sources (2026-12-23); see R-J627 for the pages that could not be opened directly.
- [x] Test first: `packages/cli/test/preset-wording.test.ts` (9 of 11 tests failed on the old texts).
- [x] F1: Section 508 and ADA Title II in government (note 1, axe reasons, sources).
- [x] F2, F3, F11: the media DRM note split in two, with a branded-browser how-to per language.
- [x] F4, F5: the WebKit reason; the Ukrainian wording.
- [x] F8: edtech note 1, the medical accessibility note and axe reasons, the media axe reasons, sources.
- [x] QA and review round 1: the Widevine flag, the schools exemption, Ukrainian wording, two sources, full expected
  texts in the test.
- [x] QA and review round 2: Ukrainian word order in the Widevine and schools sentences, the media dates pinned.
- [x] Decisions R-J620 to R-J632, R-T720, R-P820.

## Checks

`npm test`, `npm run typecheck`, `npm run catalog:validate`, `npm run catalog:changelog -- --check`, output identity of
all harness combos against `main`, harness of the changed combos.
