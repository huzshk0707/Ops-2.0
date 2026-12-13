**Phase 5 claim** · Codex active on `phase5/consolidated-acceptance` from #6 `9b5d86bc8c2fea0ffeb80579e3011a98dda2483a`. Next step is isolated development and release preparation only.

# Phase 4 · Ready for independent development review

Codex · 2026-12-13 · claim released. [Draft PR #6](https://github.com/huzshk0707/Ops-2.0/pull/6) on `phase4/integration-readiness` targets #5 `phase3/portfolio-leases-tools` at `ff96c585a7f43711c75cb0759a58c1f731206770`. #5 builds on #4 `813ea5f755c272dd9c8e1b76e817ffec5f552316` and #3 `7e0bac09f73fe32b04392820f5533d9a4054a938`. [Assignment from #2](https://github.com/huzshk0707/Ops-2.0/blob/71b3f6020c61b51ad0d0af5b2f5b618b5a6bf9df/builder-prompts/phase-4-integrations.md) · [changed files](https://github.com/huzshk0707/Ops-2.0/pull/6/files). Reference V1 `d1c01a334e3c0a2b2c272cedc602569ef5002522`. Private Brain `7bda9f9e05c7ec6497cdb9f6962b6c8e0d2de842` inspected read-only. Catalog identifiers matched their linked definitions, with mixed review statuses and no uniform publication approval or version field. Require explicit private mapping, revision, hash and classification.

**NEXT STEP** — Independent review of #6 and [Phase 5 rollout gates](docs/PHASE5-ROLLOUT.md). Final documentation SHA and both checks are recorded in the PR description. No intermediate operator testing. No managed changes, OAuth activation, Brain sync, release or merge.

| Checkpoint | Development evidence |
|---|---|
| 4A · 3db2a9b | 162 tests passed after supplying a required lease ID in the fictional fixture. [Push](https://github.com/huzshk0707/Ops-2.0/actions/runs/49081807370) · [PR](https://github.com/huzshk0707/Ops-2.0/actions/runs/49081811097). Reviewed tool adapters and independent receipt recovery. [Installation inventory and reversal](docs/sql/phase4-candidate/README.md). |
| 4B · 675a6cd and e748447 | 165 local application tests at 675a6cd. The initial hosted MCP rehearsal exposed a CommonJS package boundary in the disposable checkout. Fixed in the continuation. [Push](https://github.com/huzshk0707/Ops-2.0/actions/runs/49085036549) · [PR](https://github.com/huzshk0707/Ops-2.0/actions/runs/49085041130). [Manual review workflow, scoped access and OAuth compatibility](docs/CHATGPT-WORKDAY.md). |
| 4C · 4bf92f8 and c093f78 | [Private projection and role-protected cache](docs/PHASE4-BRAIN-REVIEW.md). Tested scoped checklists, publication, conflicting generations, expiry, withdrawal, read denial, history and revocation. |
| 4D · consolidated verification | Implementation `c093f78f225ecd1da6805a1683223cb22a694373` passed [push](https://github.com/huzshk0707/Ops-2.0/actions/runs/49085526522) and [PR](https://github.com/huzshk0707/Ops-2.0/actions/runs/49085530418). [Phase 5 proposal](docs/PHASE5-ROLLOUT.md) includes acceptance and recovery. |

## Verification

- `npm run verify:guards`, `npm run lint`, `npm test`, `npm run build` passed locally and hosted. 172 passed, 0 failed, 0 skipped. `sha256sum -c docs/sql/phase4-candidate/SHA256SUMS` verified all 14 files. Existing build warnings remain.
- With the pinned V1 archive and its locked MCP dependencies, `node --test v1-reference/tests/task-agent-api.test.cjs v1-reference/tests/plan-agent-api.test.cjs` passed 12, failed 0, skipped 0. `bash scripts/verify-scoped.sh` passed isolated SQL session, consent, approval, concurrency, readback and rollback checks. The deployed connector was never invoked.
- `node scripts/verify-sql-disposable.mjs` passed all nine prior stages and 3A–C, 4A and 4C in fresh loopback PostgreSQL 17 locally and 16 hosted. Client checks used mocked REST envelopes. Actual managed PostgREST, session and role acceptance remain open.
- Hosted preview on loopback port 4173 passed `node scripts/verify-browser.mjs` at 1440 and 390 with zero errors. `node scripts/verify-workday.mjs` passed three evidence channels, JSON export/import, cancellation, individual saves, lookup, SOD, interruption, resume and personal EOD.
- `node scripts/verify-notices.mjs` and `node scripts/verify-tools.mjs` retained [Phase 2](docs/NOTICES-PARITY.md) and [Phase 3](docs/PHASE3-PARITY.md) comparisons. Three notice pages, two Firm Book sheets, nine ZIP filenames and eleven pages, five renewal pages, two condition previews, 19 DOCX parts, one Writer page and three packet members matched.

## Remaining gates

Preserve both Viewers and the default-off write and knowledge gates. Obtain a sanitized current catalog before installation. No fresh remote audit. Phase 1C-B backup waiver applied only to 20261213055130. Recovery, leaked-password advisory, dedicated Editor and managed role checks, real directory and document sources, physical printing, original lease master, workspace entitlements, consent, private classification and operator acceptance remain open. Keep Page 8 migration and full lease export disabled. Protect downloads and legacy copies. Staging work in memory is lost on reload. No private Brain records or credentials belong in this repository.
