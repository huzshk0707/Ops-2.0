# HANDOFF.md — Oaktown Ops Unified Consolidation

**Checkpoint Date:** 2026-12-12  
**Owner:** AI Studio Build (Phase 1B — Foundation Corrections & Staging Read-Only Hardening) — **Claim Released for Review**  
**Permanent Development Repository:** `https://github.com/huzshk0707/Ops-2.0` (base checkpoint `d5114e1f90972eb367de2ca9d045ec3cf1fd6a45`; ready for export/push onto branch `phase1b/foundation-corrections`)  
**Active Phase:** Phase 1B — **Code-Ready; Live Authenticated Staging Verification Pending User Sign-In**  
**Production Changes Made:** **NONE.** Zero production DB writes, zero production requests to `wjdzaexhhjsjtdgxivyw`, zero schema/migration changes, zero Auth/OAuth/redirect changes, zero Brain sync activation, zero V1 GitHub Pages changes, zero credential changes, zero merges to `main`.

---

## 1. Exact Source Commits Reviewed

| Repository | URL | Verified Ref / Commit SHA | Role & Status |
| --- | --- | --- | --- |
| **Oaktown Ops Unified (`Ops-2.0`)** | `https://github.com/huzshk0707/Ops-2.0` | `main` @ `d5114e1f90972eb367de2ca9d045ec3cf1fd6a45` | **Permanent Development Destination** |
| **Oaktown Ops V1** | `https://github.com/huzshk0707/Oaktown-ops` | `main` @ `d1c01a334e3c0a2b2c272cedc602569ef5002522` (tag `v0.5.6`, PR #98 merged) | Historical/Operational Source (read-only, untouched) |
| **Original V2 Prototype (`OAK-OPS-`)** | `https://github.com/huzshk0707/OAK-OPS-` | `main` @ `2adb686eda978e48fb5800ed626662a75cef4678` | Historical Reference Only (not development destination) |
| **Oaktown Brain** | `https://github.com/huzshk0707/Oaktownbrain` | ChatGPT connected GitHub observed `main` @ `7bda9f9e05c7ec6497cdb9f6962b6c8e0d2de842`; **AI Studio Builder: HTTP 404 (no private access)** | Independent Knowledge Source; sync strictly **INACTIVE** |

---

## 2. Phase 1B Corrections Completed (Compared Against V1 Source)

1. **Governance Reconciliation to `Ops-2.0`:** Updated `AGENTS.md`, `HANDOFF.md`, `TASKS.md`, `docs/MASTER-ROADMAP.md`, `docs/FEATURE-PARITY-MATRIX.md`, `docs/ARCHITECTURE.md`, `docs/INTEGRATION-STATUS.md`, `docs/DECISION-LOG.md`, `docs/RELEASE-AND-ROLLBACK.md`, `docs/BACKEND_AUDIT_AND_PARITY.md`, `src/services/parityAudit.ts`, and `src/components/RoadmapView.tsx` to record `huzshk0707/Ops-2.0` as the permanent development repository, mark Nov 22 integration notes as dated historical findings, and distinguish ChatGPT's read access to `Oaktownbrain` from AI Studio's lack of private access.
2. **`ops_tasks` Column & Mapper Parity (`ops-task-reader.js`):**
   - Added missing `task_code`, `parent_task_id`, and `assigned_user_id` columns to `fetchAllTasks` SELECT with V1's automatic 400/404 legacy fallback (dropping `task_code,parent_task_id` only if absent on an older schema), plus cursor monotonicity and duplicate-row protection.
   - Separated persisted `taskCode: string | null` (`hasPersistedTaskCode`) from UI display code so missing DB `task_code` is never presented as an authoritative database identifier.
   - Preserved `rawStatus`, `rawPriority`, `rawWaitingOn`, `rawWorkflowKey`, `parentTaskId`, `assignedUserId`, and explicit `statusUnrecognized` / `priorityUnrecognized` flags; fixed terminal V1 statuses (`cancelled`, `canceled`, `declined`) so they are no longer silently mapped to `pending`.
   - Fixed `eodCompletion` mapping to require explicit valid `intake_details.eod.work_date` (matching V1 `today-model.js` `personalCompletion`) rather than inventing an EOD date from `completed_at`.
   - Fixed `mapSupabaseEvents` to read `activity.work_date ?? meta.work_date`, preserve `activity.label`, enforce V1 `task_work_recorded` attribution rules, and validate minutes within `0..1440`.
   - Fixed broken SOP ID mappings (`sop-leases-renewals`, `sop-leasing-pipeline`) and labeled all mapper-suggested SOP IDs explicitly as `unverified_suggestion` / `synthetic_preview` (never authoritative Oaktown Brain workflow IDs).
3. **`ops_morning_plan(head)` Real V1 Contract Fix (`20261116012926_morning_plan_review_authorization.sql`):**
   - Updated `mapSupabaseMorningPlanHead` to parse the real V1 `plan_event` + `review_proof` + `event_metadata.plan.rows` payload returned by `ops_morning_plan('head', { work_date })`, while distinguishing `approved`, `empty`, `permission_denied`, and `unavailable` states.
4. **Strict Staging Host Allowlist, POST Body/Action Guard & Session Epoch Isolation (`supabaseClient.ts`):**
   - Pinned Staging strictly to `https://plfzlbuoqqxfckslfrev.supabase.co`, explicitly blocking production (`wjdzaexhhjsjtdgxivyw`), arbitrary hosts, HTTP, embedded credentials, and `service_role` or wrong-project JWTs.
   - Added `guardStagingRequest` checking exact origin, HTTP method, path allowlist, auth token requirement for all operational reads, and parsed JSON body allowlist for `POST /rest/v1/rpc/ops_morning_plan` (`action === 'head'` and `{ work_date: 'YYYY-MM-DD' }` only — blocking `prepare`, `approve`, `consent`, `configure`, and all write RPCs).
   - Added bounded keyset pagination across `ops_tasks`, `properties`, `units`, `renewal_cases`, and `ops_events` with explicit per-collection `complete | partial | empty | permission_denied | unavailable` diagnostics (never claiming a capped/truncated read is complete).
   - Added monotonic `sessionEpoch` race protection mirroring V1 `cloud.js`: logout, permission loss, or switching back to Synthetic Demo discards any stale in-flight staging response and clears staging memory cleanly with zero demo leakage and zero `localStorage` staging persistence.
5. **V1 Pure Contract Parity Corrections (`src/domain/v1Contracts.ts` & `src/domain/opsEngine.ts`):**
   - Fixed `planArchiveOrRestoreTask` (`ops_task_set_archived` / `today-history.js` PR #92) to preserve existing `task.status` on restore instead of forcing `in_progress`.
   - Aligned `planTaskEdit` title length limit (`200` chars matching `ops_task_update_v1`) and aligned `classifyFocusLane` / `getEarliestScheduleDate` to honor the earliest valid Eastern date across `dueDate` and `followUpDate` (matching V1 `today-model.js` `scheduled` and `20261122070313_morning_priority_snapshot.sql`), while keeping undated tasks never late.
   - Explicitly noted that `createReviewedWriteMachine` is a client-side UI transition guard (like V1 `reviewed-write-model.js`), whereas server-side idempotency and authorization remain enforced by Supabase RPCs/triggers.
6. **Reproducible Dependency Lockfile, CI-Only Workflow & Expanded Tests:**
   - Reconciled `esbuild` devDependency to `^0.28.2` (matching original V2 `OAK-OPS-` and satisfying `vite@8` peerOptional resolution), restored committed `package-lock.json`, and added CI-only `.github/workflows/ci.yml` (`npm ci`, `npm run verify:guards`, `npm run lint`, `npm test`, `npm run build`, and fictional-data Playwright checks via `scripts/verify-browser.mjs` — **zero auto-deployment**).
   - Added comprehensive unit/contract tests (`src/services/supabaseClient.test.ts` + expanded `supabaseMappers.test.ts`, `v1Contracts.test.ts`) and repeatable browser regression script (`scripts/verify-browser.sh`).
   - **Verified Local Results (Base checkpoint `Ops-2.0@d5114e1` + Phase 1B working tree):**
     - `npm run verify:guards`: **PASS** (`LIVE_OPERATIONS_ENABLED = false` + Staging pinned to `plfzlbuoqqxfckslfrev`)
     - `npm run lint` (`tsc --noEmit`): **PASS** (0 errors)
     - `npm test`: **PASS** (**35/35** tests passing, 0 failures across 5 test files)
     - `npm run build` (`vite build`): **PASS**
     - `./scripts/verify-browser.sh` (Playwright CLI against `http://localhost:3000`, fictional data only): **PASS** (desktop 1440×900, mobile 390×844 with 0px overflow, Boot/Focus, Low-Stim toggle, `Ctrl+K`, `P` Park It, Focus-to-tool return, Staging Gate zero-fallback diagnostic view, Roadmap parity audit view, **0 console errors / 0 warnings**)
     - Hosted GitHub Actions CI: **NOT YET RUN** (workflow committed; will run upon sync/push to `Ops-2.0`).

---

## 3. Active Blockers & Verification Boundaries (Honest Reporting)

1. **Authenticated Live Staging Verification (Pending User Action):** This AI Studio container has no `VITE_SUPABASE_STAGING_URL` / `VITE_SUPABASE_STAGING_ANON_KEY` or staff login credentials. All Staging host/body guards, pagination, completeness, error/RLS, session-epoch, and mapper checks are verified via unit tests and mocked browser diagnostics; live authenticated Staging sign-in against `https://plfzlbuoqqxfckslfrev.supabase.co` must be executed by Huzy using the user-operated checklist below.
2. **GitHub Push / Draft PR & Hosted CI Execution:** This container holds no GitHub push token for `huzshk0707/Ops-2.0`. Export/sync this checkpoint to a branch (e.g., `phase1b/foundation-corrections`) on `Ops-2.0` and open a Draft PR so `.github/workflows/ci.yml` runs in GitHub Actions.
3. **Oaktown Brain (`huzshk0707/Oaktownbrain`):** AI Studio builder has no private repo access (HTTP 404). ChatGPT's connected GitHub account has read access (`7bda9f9e05c7ec6497cdb9f6962b6c8e0d2de842`). Brain sync remains strictly **INACTIVE**.

---

## 4. User-Operated Authenticated Staging Verification Checklist (`plfzlbuoqqxfckslfrev`)

To close the remaining Phase 1B gate before Phase 1C:
1. Pull the `phase1b/foundation-corrections` branch from `huzshk0707/Ops-2.0` locally (or open the synced staging preview build).
2. Set in local `.env.local` (never commit):
   - `VITE_SUPABASE_STAGING_URL="https://plfzlbuoqqxfckslfrev.supabase.co"`
   - `VITE_SUPABASE_STAGING_ANON_KEY="<staging-publishable-anon-key>"`
3. Open **Operating Mode → Staging / Test Backend**, confirm endpoint badge shows `plfzlbuoqqxfckslfrev.supabase.co` (Host Verified), and sign in with an authorized Staging staff account.
4. Record sanitized verification evidence (counts/statuses only — zero tenant PII, passwords, or tokens):
   - Staff role verified (`admin`/`editor`/`viewer` + `is_active = true`)
   - Endpoint-by-endpoint status & counts (`ops_tasks`, `properties`, `units`, `renewal_cases`, `ops_events`, `ops_morning_plan(head)`) — confirm `complete`, `partial`, `empty`, `permission_denied`, or `unavailable`
   - Browser DevTools Network tab confirms **zero** requests to `wjdzaexhhjsjtdgxivyw.supabase.co` and **zero** write RPCs/mutations (only `POST /auth/v1/token`, `GET /auth/v1/user`, `GET /rest/v1/*`, `POST /rest/v1/rpc/ops_morning_plan` with `action: "head"`, and `POST /auth/v1/logout`)
   - Sign out and switch to Synthetic Demo; confirm `localStorage` contains zero staging rows/tokens.

---

## 5. Exact NEXT STEP

**NEXT STEP (`P1B-LIVE-STAGING-SIGNOFF`):**
1. Sync this Phase 1B checkpoint to branch `phase1b/foundation-corrections` on `huzshk0707/Ops-2.0`, open a **Draft PR**, and verify `.github/workflows/ci.yml` passes in GitHub Actions.
2. Execute the user-operated authenticated read-only Staging verification checklist above against `https://plfzlbuoqqxfckslfrev.supabase.co` and record sanitized evidence in `HANDOFF.md`.
3. Only after live Staging read-only sign-off and Huzy's approval, begin **Phase 1C** (isolated staging write RPCs using fictional fixtures).
