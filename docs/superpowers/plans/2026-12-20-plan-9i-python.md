# Plan 9i: Python presets, starters, PyPI tooling, `fb upgrade` and build-time estimates

> Written after the fact, at integration (review I-11). Plan 9i ran as five parallel streams plus a security follow-up,
> each with its own brief, QA and review; this file only points to where the result is recorded.

**Goal:** Python parity with Java and TypeScript in domain presets, starters and the catalog maintenance tools. Java and
TypeScript output stays byte-identical; the Python catalog moves to `catalogVersion` 2026.12.10.

**Streams (merged into `plan/9i-int` with `--no-ff`, in this order):**

| Stream | Branch | What | Decisions |
|---|---|---|---|
| N5 | `plan/9i-py-upgrade` | `fb upgrade` for Python projects (uv, Poetry, pip) | R-P580 … R-P592 |
| N3 | `plan/9i-py-pypi` | PyPI in `fb freshness`, `fb status`, `fb metrics` and the freshness bot | R-P540 … R-P559, R-P600 … R-P611 |
| N2 | `plan/9i-py-starters` | eight Python starters | R-P520 … R-P539 |
| N1 | `plan/9i-py-presets` | 14 Python domain presets, Domain notes in the README | R-P500 … R-P519b |
| N4 | `plan/9i-py-buildtime` | build-time estimates per package manager (uv measured, Poetry and pip derived) | R-P560 … R-P579 |
| bot split | `plan/9i-bot-split` | freshness bot split into a read-only check job and write jobs (security review RN3-1) | R-P650 … R-P659 |

**Where to read more:**

- [`docs/decisions.md`](../../decisions.md), section «Повторна перевірка (2026-12-20, план 9i …)»: the stream decisions
  above, the integration decisions R-P620 … R-P641 and the review follow-ups R-P642 … R-P648.
- The same file, section «Відкладені відомі обмеження (план 9i)»: what is still open (measuring the new combos,
  the build-time schema mechanism, security follow-ups of the bot split, and more).
- `CONTRIBUTING.md`: "Writing a domain preset", "PyPI: the freshness bot and metrics", "Python: the build-time
  estimate".
- `catalog/python/CHANGELOG.md`, entry 2026.12.10.
