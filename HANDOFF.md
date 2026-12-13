# Phase 5 · consolidated preparation for independent review

Codex · 2026-12-13 · claim released. [Draft PR #7](https://github.com/huzshk0707/Ops-2.0/pull/7) on `phase5/consolidated-acceptance` targets `phase4/integration-readiness` at `9b5d86bc8c2fea0ffeb80579e3011a98dda2483a`. Verified implementation `354fbab8049df47572b80cffed160eb9d6babce3`. The PR description pins the final documentation head, hosted results and [changed files](https://github.com/huzshk0707/Ops-2.0/pull/7/files). [Read-only registry](https://github.com/huzshk0707/Ops-2.0/blob/12f056faaa4597617d1b40f9afb0451ad9ee785e/builder-prompts/phase-5-consolidated-acceptance.md) · [Prior handoff](https://github.com/huzshk0707/Ops-2.0/blob/9b5d86bc8c2fea0ffeb80579e3011a98dda2483a/HANDOFF.md).

**NEXT STEP** — Independent review of the [release decisions and short ChatGPT handoff](docs/PHASE5-ROLLOUT.md). Hold installation until an authorized reviewer reconciles the [private catalog, recovery and exact atomic packet](docs/sql/phase5/README.md). No immediate operator test. Use the [single acceptance shift](docs/PHASE5-ACCEPTANCE.md) only after its gates.

## What changed

- A different proposal with the same reference no longer inherits a saved label. Search recognizes both the displayed and persisted codes. A property save holds its request lock through independent readback. Lost confirmation requires reconciliation and a refreshed session.
- The private operator launcher uses a separate loopback-only temporary build. Staging tools require private build mode. Write-test is off by default. No changes to public assets, templates, approved navigation, existing SQL sources, V1, Brain or PRs #2–6.
- The packet composes six reviewed bodies into one statement with a single visibility boundary. Offline generation checks all 14 source digests. Catalog and aggregate row comparisons, revocation and negative cases run on disposable data. No installer runs in the app or on a managed project.
- Staging metadata listing only confirmed the two migration identities, six table definitions at column-name/base-type level, RLS flags and four null-only checks. Reported row estimates differ from earlier counts. No remote SQL, roles, credentials, authority changes, migrations, real record access, deployment, merge or external sending.

## Development evidence

| Command or suite | Verified result |
|---|---|
| `npm ci --no-audit --no-fund`, `npm run verify:guards`, `npm run lint`, `npm run build` | Passed. Chunk size and native Vite loader warnings remain non-blocking. |
| `npm test` | 174 passed, zero failures or skips. Includes all 172 prior tests and two regression tests. |
| `node --test /tmp/oa5/v1/tests/task-agent-api.test.cjs /tmp/oa5/v1/tests/plan-agent-api.test.cjs` | 12 passed, zero failures or skips using locked dependencies in a disposable V1 archive at `d1c01a334e3c0a2b2c272cedc602569ef5002522`. Hosted CI additionally runs `bash scripts/verify-scoped.sh` on an isolated PostgreSQL socket. No real OAuth or Edge calls. |
| `node scripts/phase5-packet.mjs` and `sha256sum -c docs/sql/phase5/SHA256SUMS` | 14/14 accepted inputs and 3/3 release files matched. |
| `DISPOSABLE_PG_URL=postgresql://postgres@127.0.0.1:5432/oaktown_disposable_ci node scripts/verify-sql-disposable.mjs` | Isolated PostgreSQL 16.16, no network, container-local psql. All nine stages, 3A–C, 4A, 4C and 5B passed. Verified ACL and membership drift, conflict during installation, repeat refusal, Viewer reads, Editor save, preserved prior fingerprints, receipt and audit survival after revoke. |
| `node --import tsx scripts/private-preview.mjs --offline-check` | Fictional configuration built and removed. A separate loopback HTTP header check used a dummy key only. No authenticated staging exercise. |
| Built `dist` served by `python3 -m http.server 4173 --bind 127.0.0.1 --directory dist` with `PLAYWRIGHT_EXECUTABLE_PATH=/usr/bin/chromium`, `BASE_URL=http://127.0.0.1:4173` and `NOTICE_V1_DIR=/tmp/oa5/v1` | `node scripts/verify-browser.mjs` and `node scripts/verify-workday.mjs` passed. Desktop/mobile, cancellation, reused ref, three evidence channels, lookup, SOD, interruption, resume, completion and personal EOD. Hosted tests use Vite preview. |
| `node scripts/verify-notices.mjs` and `node scripts/verify-tools.mjs` | Three notice pages, two Firm Book sheets, nine ZIP filenames and eleven enclosed pages matched. Five renewal pages, condition and Page 8 previews, 19 DOCX parts, one Writer page and three packet members matched. Both viewport workflows and managed-mode fixture boundaries passed. |

First implementation CI on `a2c9a9e` passed [push](https://github.com/huzshk0707/Ops-2.0/actions/runs/49109816288) and [PR](https://github.com/huzshk0707/Ops-2.0/actions/runs/49109821676). Always use the latest PR description and head checks for final review.

## Pending

One fresh recovery decision, exact private catalog review, managed approval and installation, separately authorized fictional inputs and dedicated Editor, real REST and role checks, private source reconciliation, printing and original master review, password advisory, optional entitlement and private Brain content review, production compatibility, secure delivery and owner sign-off. The earlier backup waiver did not cover these migrations. Read-only gates, OAuth, live release and private knowledge publication remain unchanged.
