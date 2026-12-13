# HANDOFF.md — Oaktown Ops Unified Consolidation

**Phase 1C-A.2 claim** — Codex, active on `phase1c/reviewed-execution-foundation` (Draft #3), base `d38d2662ca610ce2b36615c6157247f1fbf5dbfc`, verified starting head `9525525755db716aaaf4971724de1076ddb6093b`. Next step is hosted acceptance of the staging-compatible fixture and security corrections. Phase 1C-B remains blocked.

## Prior checkpoint
**Checkpoint Date:** 2026-12-12  
**Owner:** AI Studio Build (Phase 1C-A.1 — Review Corrections & Executable Database Acceptance) — **Claim Released for Review**  
**Permanent Development Repository:** `https://github.com/huzshk0707/Ops-2.0`  
**Main Baseline Commit:** `main` @ `d38d2662ca610ce2b36615c6157247f1fbf5dbfc` ("Publish a credential-free Ops 2.0 Pages preview (#1)"; hosted CI green at run `49059072308`)  
**Continued Implementation PR & Baseline Head:** Draft **PR #3** (`https://github.com/huzshk0707/Ops-2.0/pull/3`, branch `phase1c/reviewed-execution-foundation`, exact prior PR #3 head `48adad503e2b5dea30adfe557e33ff2646d18eab`; kept strictly separate from prompts-only Draft PR #2 on `coordination/builder-prompts` @ `9dab22578aa67ddd3a85f60299a1aec065299b50`)  
**Active Phase:** **Phase 1C-A.1 Complete (Hosted CI Browser Fix, Executable V1-Parity SQL & Two-Mode Rollback Candidates, Disposable PostgreSQL 16+ CI Harness, Aligned V1 Write Transport)** — **STOP GATE ACTIVE before Phase 1C-B**  
**External / Remote Changes Made:** **NONE.** Zero remote SQL migrations, zero remote Staging writes, zero role/account changes, zero production requests to `wjdzaexhhjsjtdgxivyw`, zero deployments, zero Oaktown Brain sync activation, zero PR #2 edits/merges.

---

## 1. Exact Source Commits Reviewed

| Repository | URL | Verified Ref / Commit SHA | Role & Status |
| --- | --- | --- | --- |
| **Oaktown Ops Unified (`Ops-2.0`)** | `https://github.com/huzshk0707/Ops-2.0` | `main` @ `d38d2662ca610ce2b36615c6157247f1fbf5dbfc` | **Permanent Development Baseline** (Hosted CI run `49059072308` green) |
| **Phase 1C-A Implementation PR #3** | `https://github.com/huzshk0707/Ops-2.0/pull/3` | `phase1c/reviewed-execution-foundation` @ `48adad503e2b5dea30adfe557e33ff2646d18eab` | **Continued PR Baseline** (Phase 1C-A.1 patch applies cleanly on top of this commit) |
| **Builder Prompt Registry (`Ops-2.0` PR #2)** | `https://github.com/huzshk0707/Ops-2.0/pull/2` | `coordination/builder-prompts` @ `9dab22578aa67ddd3a85f60299a1aec065299b50` | Draft prompts-only registry (`phase-1c-a1-review-corrections.md` read in full; untouched) |
| **Oaktown Ops V1** | `https://github.com/huzshk0707/Oaktown-ops` | `main` @ `d1c01a334e3c0a2b2c272cedc602569ef5002522` (tag `v0.5.6`, PR #98 merged) | Authoritative V1 SQL & contract reference (read-only, untouched) |
| **Original V2 Prototype (`OAK-OPS-`)** | `https://github.com/huzshk0707/OAK-OPS-` | `main` @ `2adb686eda978e48fb5800ed626662a75cef4678` | Historical Reference Only |
| **Oaktown Brain** | `https://github.com/huzshk0707/Oaktownbrain` | ChatGPT connected GitHub observed `main` @ `7bda9f9e05c7ec6497cdb9f6962b6c8e0d2de842`; **AI Studio Builder: HTTP 404 (no private access)** | Independent Knowledge Source; sync strictly **INACTIVE** |

---

## 2. Phase 1B User-Operated Acceptance (Recorded Separately from Mocked & Disposable-DB Tests)

- **Hosted CI on `Ops-2.0 main` (`d38d266`):** Passed in GitHub Actions (`https://github.com/huzshk0707/Ops-2.0/actions/runs/49059072308`).
- **Live Authenticated Staging Read-Only Verification (Huzy — Active `Viewer`):**
  - Executed via AI Studio preview against pinned Staging host `plfzlbuoqqxfckslfrev.supabase.co`.
  - Verified active staff authentication and read-only snapshot loading: **4 tasks**, **2 properties**, **2 units**, **1 renewal**, **4 events**, and **no approved SOD** for the date checked.
  - **Important Qualification:** Staging currently contains only `20261207193908_v2_staging_readonly_foundation` (whose `ops_morning_plan` function is a read-only `head` stub). Before any Phase 1C-B migration is approved or executed, the live Staging schema must be verified via the **Staging Schema Manifest** preflight queries (`docs/sql/phase1c-candidate/00_preflight_readonly_checks.sql`).

---

## 3. Phase 1C-A.1 Review Corrections Completed (on top of PR #3 @ `48adad5`)

1. **Hosted CI Browser Regression Fix & Expanded Built-Preview Verification (`scripts/verify-browser.mjs`, `scripts/verify-browser.sh`, `.github/workflows/ci.yml`):**
   - Root-caused PR #3 hosted CI failure (runs `49066978447` & `49066969892`, line 33 `getByLabel(/I have reviewed/i)`): updated locators to exact accessible labels/roles scoped to dialogs while preserving 100% of approved UI copy and keeping `package-lock.json` Playwright pin (`1.66.0`) untouched.
   - Strengthened assertions across Capture/Intake, Task Edit, Record Work (Huzy included; Leslie & Garry excluded in Personal EOD), Archive → Archived filter → Restore (saved status preserved), SOD Approval into Focus, Defer + Undo, Complete + Undo, Focus-to-tool return, Low-Stim, `Ctrl+K`/`P`/`Escape`, locked `Staging Write-Test` & `Live Operations`, `Staging Read-Only` zero-fallback gate, Roadmap `Ops-2.0`, and mobile `390x844` (`<= 4px` overflow) — checking non-bypassable consent gates, actual task IDs/before-after state, and reload persistence.
   - Added sanitized failure screenshot/trace capture into `playwright-artifacts/` (gitignored) with GitHub Actions `upload-artifact` on failure.
2. **Complete Executable SQL Candidates & Two-Mode Rollback/Revocation Plan (`docs/sql/phase1c-candidate/`, `docs/STAGING-PHASE1C-MIGRATION-PROPOSAL.md`):**
   - Replaced all placeholder SQL comments with five complete, executable SQL files outside `supabase/migrations/`:
     - `00_preflight_readonly_checks.sql` (read-only Staging Schema Manifest pre-gate — mandatory before Phase 1C-B approval)
     - `01_staging_phase1c_reviewed_execution_candidate.sql` (complete V1 `@d1c01a3` parity reconciling `20261104220620`, `today_task_editor_v1.sql`, `task_intake_v1.sql`, `task_cleanup_v1.sql`, `20261123030000`, and native staff-only `ops_morning_plan`, plus SELECT-only `ops_tasks`/`ops_events` for `authenticated` with all audited writes routed through private `SECURITY DEFINER` schemas)
     - `02_rollback_pre_writes_restore_stub.sql` (aborts `55000` if any Phase 1C write/plan/event rows exist; drops empty objects with `RESTRICT` and restores Phase 1B `ops_morning_plan(head)` stub)
     - `03_revoke_post_writes_preserve_history.sql` (non-destructive post-write revocation preserving 100% of tasks, receipts, and `ops_events`)
     - `99_disposable_ci_baseline_readonly_foundation.sql` (explicitly labeled synthetic disposable CI baseline for `oaktown_disposable_ci` ONLY; fails closed on any other database name)
   - Documented complete per-function V1 (`d1c01a3`) source/diff mapping, direct-table write tradeoff & role permission matrix, and the Staging Schema Manifest pre-gate in `docs/STAGING-PHASE1C-MIGRATION-PROPOSAL.md`.
3. **Disposable PostgreSQL 16+ CI Test Harness (`scripts/verify-sql-disposable.mjs`, `.github/workflows/ci.yml`):**
   - Added a real disposable `postgres:16-alpine` GitHub Actions job (`disposable-postgres-sql`) using zero remote secrets and zero new npm dependencies (`psql` CLI).
   - Fails closed against any non-localhost, non-`oaktown_disposable_ci`, or `supabase.co` URL (`plfzlbuoqqxfckslfrev` / `wjdzaexhhjsjtdgxivyw` explicitly rejected).
   - Verifies baseline → candidate apply → pre-write empty rollback & re-apply → full role matrix (`anon`, inactive, 2 Viewers, Editor) → direct table bypass & forgery denials (`42501`) → `ops_task_update_v1` unchanged vs changed `due_at` & tenancy/assignee clears → archive/restore status preservation → `ops_task_intake` create/replay/mutated-batch/`completed_by`/stale `40001` → native SOD `prepare`/`review`/`approve`/`head`/negative guards/agent rejection → post-write rollback refusal (`55000`) → non-destructive revocation preserving 100% history.
4. **Aligned V1 Write Transport & Guard Verification (`src/services/v1WriteTransport.ts`, `src/services/v1WriteTransport.test.ts`, `scripts/verify-guards.mjs`):**
   - Fixed commit-before-readback-failure handling on all 4 write RPCs to return `unknown_reconcile_required` (preserving `receipt`, `readbackVerified: false`, `errorCode: 'unknown_write_outcome'`) instead of `failed`.
   - Aligned `ops_task_intake` create/complete/work payloads with exact V1 SQL: added required `resolutions[proposalRef]` and `context.workflow_key`, replaced colliding `'S1'`/`'P1'`/`'A1'` refs with deterministic batch-scoped refs (`S_<batchRef>`, `P_<batchRef>`, `A_<batchRef>`), removed forbidden `changes.eod` (emitting V1 `export.activities[0]` with `completed_by` and verifying dual `task_intake_reviewed` + `task_work_recorded` readback), and removed forbidden `activity.label`.
   - Validated V1 7-key `ops_task_update_v1` receipt + `due_date`/`follow_up_date` readback and `oaktown.plan-submission.v1` envelope; added unit tests for commit-before-readback-failure, V1 intake wire parity, competing SOD `40001`, and mid-readback logout/mode-switch `session_superseded`.
   - Extended `scripts/verify-guards.mjs` to enforce zero placeholders in `docs/sql/phase1c-candidate/`, empty `supabase/migrations/`, and disposable Postgres target guards.

---

## 4. Honest Verification Boundaries

- **Verified Locally in AI Studio Container (Pure TS + Mocked HTTP + Built `vite preview` Browser Suite):**
  - `node --check scripts/verify-sql-disposable.mjs`, `npm run verify:guards`, `npm run lint`, `npm test` (all 6 test suites including expanded `v1WriteTransport.test.ts`), `npm run build`, and `scripts/verify-browser.mjs` against built `vite preview` (desktop `1440x900` + mobile `390x844`, 0 console/page errors).
- **Verified in Hosted GitHub Actions CI (Once PR #3 Is Updated):**
  - The `disposable-postgres-sql` job (`postgres:16-alpine` + `scripts/verify-sql-disposable.mjs`) executes on GitHub Actions runners — the local AI Studio container does NOT have `postgres`, `initdb`, `psql`, or `docker` installed, so live PostgreSQL execution was NOT run locally inside AI Studio.
- **NOT Verified in Phase 1C-A.1 (Intentional Stop Gate):**
  - **Live Staging Schema Manifest & Live Staging Writes:** Strictly prohibited in Phase 1C-A.1. Owner must run `docs/sql/phase1c-candidate/00_preflight_readonly_checks.sql` on Staging (`plfzlbuoqqxfckslfrev`) and confirm zero schema drift before approving Phase 1C-B.

---

## 5. Exact NEXT STEP

**NEXT STEP: `P1C-A.1 PR #3 CI check -> P1C-B Staging Schema Manifest preflight`**
1. Apply the Phase 1C-A.1 patch onto draft PR #3 (`phase1c/reviewed-execution-foundation` @ `48adad503e2b5dea30adfe557e33ff2646d18eab`) and confirm both hosted GitHub Actions CI jobs (`verify` + `disposable-postgres-sql`) pass green.
2. Run read-only `docs/sql/phase1c-candidate/00_preflight_readonly_checks.sql` against Staging (`plfzlbuoqqxfckslfrev`) to collect the Staging Schema Manifest, review `docs/STAGING-PHASE1C-MIGRATION-PROPOSAL.md` and `docs/STAGING-EDITOR-PROVISIONING-PLAN.md`, and explicitly authorize Phase 1C-B before any remote Staging SQL or writes.
