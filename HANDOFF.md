# Phase 4 · ChatGPT continuation · phase4/integration-readiness

Resumed the existing draft PR #6 from Codex head 675a6cd8c162d436effe9aebd57066b19654cc10 after the user reported its limit. Base #5 ff96c585. 4A earlier hosted checkpoint 3db2a9b passed. 4B latest prior CI 49082378247 failed due to the V1 root inheriting V2's ESM package scope; the throwaway V1 test checkout now has a CommonJS boundary. 4C adds a separately gated private knowledge read candidate, server-side reviewed-projection preparation and tests; see [Brain review](docs/PHASE4-BRAIN-REVIEW.md). No private Brain contents copied. No remote activation.

Checklist continuation: scope step checks to the task/session and exact reviewed SOP identity. Same-version refreshes retain local checks, while changed content, changed task/account, or denied/expired/revoked guidance clears them. Added synthetic regression coverage; no live activation.

**NEXT STEP** — Inspect hosted CI on this new head; resolve any remaining scoped MCP, browser, or SQL regressions. The private publication/version-history candidate and [consolidated Phase 5 rollout checklist](docs/PHASE5-ROLLOUT.md) are now prepared; real classified manifest, managed activation and independent acceptance remain pending. No claim of final integration acceptance yet. No remote writes, role changes, sync, deployment or merge. The current ChatGPT environment has no direct GitHub network access or PostgreSQL toolchain, so hosted CI is the executable acceptance environment.



# Phase 3 · Portfolio, leases and remaining V1 tools

**2026-12-13 · Codex · claim released for independent review.** [Draft PR #5](https://github.com/huzshk0707/Ops-2.0/pull/5) on `phase3/portfolio-leases-tools` targets `phase2/notices-firm-book`. Verified implementation `90015bdda6ec4738d28ddf57f2148ae09c6196e1`. The PR description identifies the final handoff head and checks.

**NEXT STEP** — Independently review [Phase 3 evidence and fictional screenshots](docs/PHASE3-PARITY.md), [the SQL candidates](docs/sql/phase3-candidate/README.md) and [the release checklist](docs/RELEASE-AND-ROLLBACK.md). Phase 4 follows independent review and separate authorization. No intermediate operator tests requested. No merge or deployment.

## Stack and source

- [PR #2 prompt](https://github.com/huzshk0707/Ops-2.0/blob/b37d2e50cd5914db31578bf68e8c4b0a9833c2b3/builder-prompts/phase-3-portfolio-leases-tools.md) is the assignment only. PRs #2, #3 and #4 remain open.
- [PR #4 baseline and prior handoff](https://github.com/huzshk0707/Ops-2.0/blob/813ea5f755c272dd9c8e1b76e817ffec5f552316/HANDOFF.md) at `813ea5f755c272dd9c8e1b76e817ffec5f552316`, stacked on #3 at `7e0bac09f73fe32b04392820f5533d9a4054a938`. Phase 2 passed development acceptance. Actual printing and managed data acceptance remain deferred.
- V1 reference `huzshk0707/Oaktown-ops@d1c01a334e3c0a2b2c272cedc602569ef5002522`. V1 unchanged. [Full change list](https://github.com/huzshk0707/Ops-2.0/pull/5/files).

## Checkpoints

| Development checkpoint | Result | Hosted CI |
|---|---|---|
| 3A · `d44d58ca9f7e91c2690cea1efbd3c651586506c3` | 76 tests passed. Directory, optional addressee, reviewed property update, Notices handoff, memory boundary and SQL checks. | [Push](https://github.com/huzshk0707/Ops-2.0/actions/runs/49077318924) · [PR](https://github.com/huzshk0707/Ops-2.0/actions/runs/49077323408) |
| 3B · `2f6b6fe85d51f333d0c6d40cebc9ca0ad22589ee` | 126 tests passed. Case history, lease forms, renewal, Page 8 and deposit comparisons, journal candidate. | [Push](https://github.com/huzshk0707/Ops-2.0/actions/runs/49077789055) · [PR](https://github.com/huzshk0707/Ops-2.0/actions/runs/49077794241) |
| 3C · `94270ad8415e6fb7c3849a3b2dac0b812fbb1d4e` | 154 tests passed. Guides, reminders, controlled backlog, catalog and SQL checks. One PR browser run caught deferred heading focus stealing focus from a recipient correction. | [Push passed](https://github.com/huzshk0707/Ops-2.0/actions/runs/49078366877) · [Earlier PR failure](https://github.com/huzshk0707/Ops-2.0/actions/runs/49078370803) |
| Combined · `90015bd` | 157 passed, 0 failed, 0 skipped. Corrected focus timing with a layout effect. Added Watch handoff, partial snapshot, legacy drafts and logout tests. Both CI jobs passed on both runs. | [Push](https://github.com/huzshk0707/Ops-2.0/actions/runs/49078952342) · [PR](https://github.com/huzshk0707/Ops-2.0/actions/runs/49078955964) |

## Reproduction

1. `npm ci`, `npm run verify:guards`, `npm run lint`, `npm test` and `npm run build` passed. Existing Vite configuration and bundle size warnings remain.
2. Serve the built preview using `npm run preview -- --port 4173 --host 127.0.0.1`. CI installs Chromium, Poppler, Tesseract, unzip and LibreOffice Writer and checks out the pinned public V1 files into `v1-reference`. Locally `PLAYWRIGHT_EXECUTABLE_PATH` pointed at Chromium and `NOTICE_V1_DIR=/tmp/v1` held the pinned archive.
3. `OAK_OFFLINE=1 node scripts/verify-browser.mjs` passed both desktop and phone workflows with zero errors. The local browser rejected the remote font certificate, so this flag substitutes only the Google Fonts CSS in the test. Hosted `node scripts/verify-browser.mjs` passed without that flag.
4. `node scripts/verify-notices.mjs` passed. All three notice pages, both Firm Book sheets and all 11 pages across nine ZIP filenames matched. The correction focus assertion remains in place.
5. `node scripts/verify-tools.mjs` passed. All five renewal pages, both one-page condition previews, all 19 DOCX members and all three packet members matched. Hosted Writer also matched the one-page DOCX render. Local Writer was unavailable. Browser checks include 1440 and 390 widths, guided reviews, application handoff, reminder updates, ICS, controlled import replay/conflict, directory → Notices → Focus and Scan → Renewal Watch → Focus. Only fictional records were used.
6. `node scripts/verify-sql-disposable.mjs` with `DISPOSABLE_PG_URL` restricted to loopback and a fresh `oaktown_disposable_ci` passed all nine existing stages and 3A/3B/3C. PostgreSQL 17 locally and 16 in CI. Local and hosted tests cover permission boundaries, competing edits, journal readback, import replay and revocation.

## Remaining boundaries

The owner waived backup for the previously installed staging migration `20261213055130`. No backup or restore rehearsal occurred. Dedicated Editor provisioning and managed Editor/Viewer testing remain deferred. The new review candidates are disconnected. No managed writes, remote migrations, account changes, production access, Page 8 activation, OAuth/MCP or Brain sync, merge or release occurred. See [data dependencies](docs/INTEGRATION-STATUS.md). Protect downloads and earlier unencrypted batches. Fictional deck records remain device-local. Staging drafts are transient and can be lost on reload.
