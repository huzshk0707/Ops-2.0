**Phase 3 claimed by Codex** · phase3/portfolio-leases-tools · base and latest verified 813ea5f755c272dd9c8e1b76e817ffec5f552316. Next step 3A, then 3B and 3C per PR #2.

# Oaktown Ops · Phase 2 handoff

**2026-12-13 · Codex · claim released for review.** [Draft PR #4](https://github.com/huzshk0707/Ops-2.0/pull/4) on `phase2/notices-firm-book` is stacked on [PR #3](https://github.com/huzshk0707/Ops-2.0/pull/3) at `7e0bac09f73fe32b04392820f5533d9a4054a938`. Verified implementation commit `55b7abf8eff83ab2f0333a7969ce5c968ed3d440`. The PR description records CI on the final documentation head.

**NEXT STEP** — Review the [Phase 2 parity matrix, fictional screenshots and document checks](docs/NOTICES-PARITY.md). Stop at review. No merge, deployment, production traffic, live testing, account changes or additional migrations. Maintain Live disabled, Staging write-test off and Brain sync inactive.

## Verified inputs

- [Phase 2 assignment](https://github.com/huzshk0707/Ops-2.0/blob/0773f425b2fd67e4d022ed20b09fba6762825a55/builder-prompts/phase-2-notices-firm-book.md) from PR #2, read only. The code baseline is PR #3. See the [previous handoff](https://github.com/huzshk0707/Ops-2.0/blob/7e0bac09f73fe32b04392820f5533d9a4054a938/HANDOFF.md) for Phase 1 evidence.
- V1 `huzshk0707/Oaktown-ops` at `d1c01a334e3c0a2b2c272cedc602569ef5002522`, v0.5.6 including PR #98. No V1 changes.
- The [Phase 1C-B receipt](https://github.com/huzshk0707/Ops-2.0/blob/0773f425b2fd67e4d022ed20b09fba6762825a55/builder-prompts/phase-1c-b-installation-checkpoint.md) records installation of `20261213055130_phase1c_reviewed_execution_staging`. The owner waived the staging backup. No backup or restore rehearsal was performed. Phase 2 made no remote database requests. Editor provisioning and managed Editor/Viewer testing remain deferred.

## Automated development verification

| Command | Result |
|---|---|
| `npm ci` in CI, `npm run verify:guards` and `npm run lint` | Passed |
| `npm test` | 73 passed, 0 failed, 0 skipped. Includes 18 adapted V1 tests and 7 new boundary tests, plus existing Phase 1 tests including mocked transports. |
| `npm run build` | Passed. Existing Vite configuration and chunk size warnings are non-blocking. |
| `python3 -m http.server 4183 --bind 127.0.0.1 --directory dist` then `BASE_URL=http://127.0.0.1:4183 PLAYWRIGHT_EXECUTABLE_PATH=/usr/bin/chromium node scripts/verify-browser.mjs` | Phase 1 desktop and mobile workflows passed with 0 browser errors. |
| `BASE_URL=http://127.0.0.1:4183 NOTICE_V1_DIR=/tmp/oak-v1 PLAYWRIGHT_EXECUTABLE_PATH=/usr/bin/chromium node scripts/verify-notices.mjs` | Both viewports passed. Single PDF 3/3 pages, Firm Book 2/2 pages and ZIP 9/9 filenames with 11/11 pages matched. The local directory held the pinned V1 reference. |
| Hosted `npm run preview -- --port 4173 --host 127.0.0.1` then `BASE_URL=http://127.0.0.1:4173 node scripts/verify-browser.mjs` and `BASE_URL=http://127.0.0.1:4173 node scripts/verify-notices.mjs` | Both passed on the built Vite preview. Chromium, Poppler, Tesseract and unzip are installed in CI. |
| Hosted `node scripts/verify-sql-disposable.mjs` | 9/9 security, migration, concurrency, receipt and rollback stages passed on disposable PostgreSQL 16. |

Implementation CI passed on [push](https://github.com/huzshk0707/Ops-2.0/actions/runs/49075423248) and [pull request](https://github.com/huzshk0707/Ops-2.0/actions/runs/49075436208). Only synthetic data was exercised.

## Outstanding acceptance

The current snapshot lacks the contact, lease, addressee and alias sources. Synthetic tests cover those rules. Staging requires manual entry for missing recipients and does not supply verified email copy. Keep local drafts and downloaded files private. Managed permissions, readback, source-dependent behavior, print review and cross-module operation remain mandatory during [consolidated acceptance](docs/RELEASE-AND-ROLLBACK.md) once the whole app is ready. No intermediate user testing is required.
