# HANDOFF.md — Oaktown Ops Unified Consolidation

**Checkpoint Date:** 2026-12-12  
**Owner:** AI Studio Build (Phase 1C-A — Reviewed Task Execution Foundation) — **Claim Released for Review**  
**Permanent Development Repository:** `https://github.com/huzshk0707/Ops-2.0`  
**Exact Baseline Commit:** `main` @ `d38d2662ca610ce2b36615c6157247f1fbf5dbfc` ("Publish a credential-free Ops 2.0 Pages preview (#1)"; hosted CI green at run `49059072308`)  
**Target Implementation Branch:** `phase1c/reviewed-execution-foundation` (kept strictly separate from prompts-only Draft PR #2 on `coordination/builder-prompts` @ `ea0ae4e5`)  
**Active Phase:** **Phase 1C-A Complete (Code, Conditional Staging SQL/Editor Plans, Mocked & Browser Verification)** — **STOP GATE ACTIVE before Phase 1C-B**  
**External / Remote Changes Made:** **NONE.** Zero remote SQL migrations, zero remote Staging writes, zero role/account changes, zero production requests to `wjdzaexhhjsjtdgxivyw`, zero deployments, zero Oaktown Brain sync activation, zero PR #2 edits/merges.

---

## 1. Exact Source Commits Reviewed

| Repository | URL | Verified Ref / Commit SHA | Role & Status |
| --- | --- | --- | --- |
| **Oaktown Ops Unified (`Ops-2.0`)** | `https://github.com/huzshk0707/Ops-2.0` | `main` @ `d38d2662ca610ce2b36615c6157247f1fbf5dbfc` | **Permanent Development Baseline** (Hosted CI run `49059072308` green) |
| **Builder Prompt Registry (`Ops-2.0` PR #2)** | `https://github.com/huzshk0707/Ops-2.0/pull/2` | `coordination/builder-prompts` @ `ea0ae4e5d2c1aec54c4ea029e4a3c7b16fa55e8a` | Draft prompts-only registry (read in full; untouched & never used as code baseline) |
| **Oaktown Ops V1** | `https://github.com/huzshk0707/Oaktown-ops` | `main` @ `d1c01a334e3c0a2b2c272cedc602569ef5002522` (tag `v0.5.6`, PR #98 merged) | Historical/Operational Source (read-only, untouched) |
| **Original V2 Prototype (`OAK-OPS-`)** | `https://github.com/huzshk0707/OAK-OPS-` | `main` @ `2adb686eda978e48fb5800ed626662a75cef4678` | Historical Reference Only |
| **Oaktown Brain** | `https://github.com/huzshk0707/Oaktownbrain` | ChatGPT connected GitHub observed `main` @ `7bda9f9e05c7ec6497cdb9f6962b6c8e0d2de842`; **AI Studio Builder: HTTP 404 (no private access)** | Independent Knowledge Source; sync strictly **INACTIVE** |

---

## 2. Phase 1B User-Operated Acceptance (Recorded Separately from Mocked Tests)

- **Hosted CI on `Ops-2.0 main` (`d38d266`):** Passed in GitHub Actions (`https://github.com/huzshk0707/Ops-2.0/actions/runs/49059072308`).
- **Live Authenticated Staging Read-Only Verification (Huzy — Active `Viewer`):**
  - Executed via AI Studio preview against pinned Staging host `plfzlbuoqqxfckslfrev.supabase.co`.
  - Verified active staff authentication and read-only snapshot loading: **4 tasks**, **2 properties**, **2 units**, **1 renewal**, **4 events**, and **no approved SOD** for the date checked.
  - **Important Qualification:** Staging currently contains only `20261207193908_v2_staging_readonly_foundation`, whose `ops_morning_plan` function is a read-only `head` stub. The empty SOD result confirms the read-only read path works, NOT that real Staging SOD `prepare`/`review`/`approve` writes are installed yet.

---

## 3. Phase 1C-A Deliverables Completed (Fictional Data & Local/Mocked Tests Only)

1. **Conditional Staging Rollout Plans (Not Executed):**
   - `docs/STAGING-PHASE1C-MIGRATION-PROPOSAL.md`: Conditional Staging-only SQL proposal with read-only preflight queries, exact V1 `@d1c01a3` contracts for `ops_task_update_v1`, `ops_task_set_archived`, `ops_task_intake` (+ `20261123030000` performer patch), and native staff-only `ops_morning_plan` (explicitly excluding OAuth/MCP/Page 8/Secure Vault schema), rollback SQL, and Phase 1C-B verification queries.
   - `docs/STAGING-EDITOR-PROVISIONING-PLAN.md`: Dedicated fictional-test `editor` account provisioning plan that leaves both existing `viewer` accounts untouched, requests zero passwords in chat, and documents least-privilege matrix and deactivation SQL.
2. **Reviewed Task Execution Transport & Hardened Guards (`src/services/supabaseClient.ts`, `src/services/v1WriteTransport.ts`, `src/domain/v1Parity.ts`):**
   - Added explicit 4th operating mode `staging_write_test` (**OFF by default** via `STAGING_WRITE_TEST_DEFAULT_ENABLED = false` and `VITE_SUPABASE_STAGING_WRITE_TEST_ENABLED !== 'true'`) while keeping `live_operations` hard-disabled (`LIVE_OPERATIONS_ENABLED = false`).
   - Prevented silent promotion of `staging_readonly` sessions into `staging_write_test`; switching modes invalidates in-flight epochs and requires explicit Editor sign-in.
   - Enforced fail-closed HTTP redirect blocking (`redirect: 'error'` + `response.redirected` / 3xx / cross-origin check -> `redirect_blocked`), strict pinned Staging host (`plfzlbuoqqxfckslfrev.supabase.co`), direct-table write blocking, agent/OAuth `ops_morning_plan` action blocking (`submit`, `configure`, `capabilities`, `consent`), partial-snapshot write blocking, and PostgreSQL SQLSTATE mapping (`40001`, `42501`, `22023`).
   - Implemented exact V1 RPC wire adapters with honest idempotency separation (`serverIdempotent: true` for `ops_task_intake('save')` and `ops_morning_plan`; `false` for `ops_task_update_v1` and `ops_task_set_archived` with `reconcileTaskByReadback`) and mandatory independent `ops_tasks` + `ops_events` or `ops_morning_plan('head')` readback verification before any UI reports Saved/Approved.
3. **Preserved V2 Command Deck Reviewed Execution UI:**
   - Added `IntakeReviewModal.tsx` (verbatim evidence excerpt, duplicate guard, unconfirmed-field flags, immutable `batch_ref`, review confirmation).
   - Added `TaskInspectorDrawer.tsx` (`Edit Details` with before/after diff & microsecond version check; `Record Work` with explicit Huzy/Leslie/Garry attribution & Eastern date; `History & Archive/Restore` preserving saved status and audit history).
   - Added `SodReviewModal.tsx` (V1 `composeSodEmailDraft` wording, native demo confirmation, and server `prepare -> review -> APPROVE <proposal_id> -> approve -> head` readback flow).
   - Upgraded `FocusStage.tsx` (Inspect/Edit, Record Work, Eastern follow-up date Defer picker preserving `due_date` and saved `status`), `ScanStage.tsx` (Capture/Intake trigger, Inspect buttons, collapsible approved SOD preview), `FullListView.tsx` (`Archived` tab with Inspect & Restore), `BackendModeModal.tsx` (4 explicit mode cards), `StagingGateView.tsx`, `LeftRail.tsx`, and `App.tsx` (preserving Focus-to-tool return without completing/dropping active tasks).
4. **Public Asset Cleanup, CI/Pages Sync & Expanded Tests:**
   - Removed uploaded internal builder prompt files from `public/assets/aistudio/`, ignored `public/assets/aistudio/` in `.gitignore`, added `scripts/verify-guards.mjs`, synced `.github/workflows/pages-preview.yml` and `.github/workflows/ci.yml` with `Ops-2.0@d38d266` (keeping `VITE_SUPABASE_STAGING_WRITE_TEST_ENABLED: 'false'`), and added `src/services/v1WriteTransport.test.ts` plus expanded `scripts/verify-browser.mjs`.

---

## 4. Honest Verification Boundaries

- **Verified Locally (Pure TS + Mocked HTTP + Built Browser Preview on Fictional Data):**
  - `npm run verify:guards`, `npm run lint`, `npm test` (all 6 test suites including `v1WriteTransport.test.ts`), `npm run build`, and Playwright browser regression checks (desktop `1440x900` + mobile `390x844`, 0 console/page errors).
- **NOT Verified in Phase 1C-A (Intentional Stop Gate & Container Limit):**
  - **Disposable Local Postgres:** `postgres`, `initdb`, `psql`, and `docker` are not installed in the AI Studio container; SQL migration syntax and execution have NOT been tested against a real Postgres instance yet.
  - **Live Staging Database Writes:** Strictly prohibited in Phase 1C-A. Live Editor/Viewer write tests against `plfzlbuoqqxfckslfrev.supabase.co` wait for Phase 1C-B after owner review of the conditional SQL and Editor provisioning plans.

---

## 5. Exact NEXT STEP

**NEXT STEP: `P1C-B staging rollout review`**
1. Review the Phase 1C-A patch/PR on branch `phase1c/reviewed-execution-foundation` against `Ops-2.0 main` (`d38d266`) and verify hosted GitHub Actions CI passes.
2. Run the read-only preflight queries in `docs/STAGING-PHASE1C-MIGRATION-PROPOSAL.md` on Staging (`plfzlbuoqqxfckslfrev`), review & approve the conditional Staging SQL migration, and review `docs/STAGING-EDITOR-PROVISIONING-PLAN.md` before executing any Phase 1C-B Staging writes.
