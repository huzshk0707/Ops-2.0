# Oaktown Ops V1 → `Ops-2.0` Backend Audit & Feature-Parity Matrix (Phase 1B)

This document records the direct audit of **Oaktown Ops V1** (`https://github.com/huzshk0707/Oaktown-ops` @ `d1c01a3`) and maps every backend contract, safeguard, and module into the permanent unified repository **Oaktown Ops** (`https://github.com/huzshk0707/Ops-2.0`, checkpoint `d5114e1`; original V2 prototype `OAK-OPS-` @ `2adb686` retained as historical reference only).

> **Phase 1B Safety Boundary:** Zero production database requests/changes (`wjdzaexhhjsjtdgxivyw` hard-blocked), zero pending migrations executed (`20261116060547` untouched), zero OAuth clients enabled, zero confidential records exposed, zero repository merges, and Live Operations hard-disabled in code and CI.

---

## 1. V1 Supabase & Contract Audit

| Backend Surface | V1 Source (`Oaktown-ops`) | `Ops-2.0` Phase 1B Status | Reused / Ported / Hardened Notes |
| --- | --- | --- | --- |
| **Staff Auth & Active Membership** | `cloud.js` (`POST /auth/v1/token`, `GET /auth/v1/user`, `GET /rest/v1/staff_memberships`) | **Read-Only Hardened** | Implemented in `src/services/supabaseClient.ts`. Host-pinned exclusively to `https://plfzlbuoqqxfckslfrev.supabase.co`. Verifies `is_active === true` and `role in ('admin','editor','viewer')`. Upgraded to memory-only tokens + monotonic `sessionEpoch` race guard. |
| **Relational Portfolio & Tasks** | `migrations/20261026171822_oaktown_portfolio_relational_core_v05.sql`, `ops-task-reader.js` | **Read-Only Hardened** | Bounded keyset pagination across `ops_tasks` (including `task_code`, `parent_task_id`, `assigned_user_id` + V1 400/404 legacy fallback), `properties`, `units`, `renewal_cases`, and `ops_events` with explicit `complete/partial/empty/permission_denied/unavailable` diagnostics. |
| **Approved SOD Plan Proof** | `migrations/20261116012926`, `20261122064143`, `plan-review-api.js` (`ops_morning_plan`) | **Read-Only Hardened** | Calls `POST /rest/v1/rpc/ops_morning_plan` **only** when parsed JSON body matches `{ action: "head", payload: { work_date } }`; parses real V1 `plan_event` + `review_proof` + `event_metadata.plan.rows` and distinguishes `approved` vs `empty` vs `permission_denied` vs `unavailable`. |
| **Morning Priority Snapshot & Focus Lanes** | `migrations/20261122070313_morning_priority_snapshot.sql`, `focus-board-model.js`, `morning-model.js` | **Ported & Corrected** | `src/domain/opsEngine.ts` + `src/domain/v1Contracts.ts` honor earliest `dueDate`/`followUpDate` (matching V1 `scheduled`), dependency-first partition, and undated-never-late rule. |
| **Focus Actions, Concurrency, Edit & Archive** | `focus-actions-model.js`, `task-edit-model.js`, `today-history.js`, `task_cleanup_v1.sql`, `today_task_editor_v1.sql` | **Ported (Pure Logic)** | `src/domain/v1Parity.ts` & `v1Contracts.ts` enforce microsecond `expected_updated_at`, 200-char title limit, status-preserving archive restore (`ops_task_set_archived`), 120s Undo window, and `oaktown.task-receipt.v1` verification. Remote write RPCs stay blocked until Phase 1C. |
| **Performer Attribution & Personal EOD** | `migrations/20261123030000_reviewed_activity_performer.sql`, `eod-model.js` | **Ported & Corrected** | Reads `ops_events` (`task_work_recorded`, `activity.work_date` / `completed_by`) and explicit `intake_details.eod` (never inventing EOD date from `completed_at`). Strictly excludes Leslie and Garry from Huzy EOD. |
| **SOD Draft Composition** | `sod-model.js` | **Ported (Pure Logic)** | `composeSodEmailDraft` in `src/domain/v1Parity.ts` preserves established wording, 3 recurring constants, weekend greeting option, private task ID stripping, and weekday closing. |
| **Edge Function `oaktown-task-api`** | `supabase/functions/oaktown-task-api/` (dated Nov 22 audit: Deno v3) | **Preserved in V1** | Untouched. Continues serving V1; live OAuth/MCP status remains unverified here and gated for Phase 4. |
| **Pending Page 8 Migration & OAuth** | `migrations/20261116060547_lease_preparation_page8_editor.sql`, `ops_agent_private.clients` | **Deferred (Untouched)** | Dated Nov 22 V1 audit recorded Page 8 DB migration as staged/not live; current live DB state unverified. Not executed or activated. |

---

## 2. Feature-Parity Matrix (V1 vs. V2)

| Module / Capability | V1 Foundation | V2 Status | Working / Simulated / Placeholder Details | Integration Requirement |
| --- | --- | --- | --- | --- |
| **Command Deck (Boot / Scan / Focus / Debrief)** | Morning Dashboard + Focus Board + Today Queue | **Working (Ported)** | Full 4-stage HUD, 3-item Scan window, Arc-Reactor timer, interruption stack, reload recovery, Park It, Low-Stim, `Ctrl+K`. | Staging read-only wired; reviewed write RPCs next after Staging sign-off. |
| **3 Operating Modes & Zero-Fallback Gate** | Single-project `cloud.js` | **Staging Read-Only Ready** | `Synthetic Demo`, `Staging / Test Backend (Read-Only)`, and hard-locked `Live Operations`. Failed Staging auth/network never falls back to demo data. | Configure `VITE_SUPABASE_STAGING_URL` and `VITE_SUPABASE_STAGING_ANON_KEY`. |
| **Dual EST / IST Clocks** | `workspace-clocks.js` | **Working (Ported)** | DST-verified (`America/New_York` + `Asia/Kolkata`) against V1 spring-forward & fall-back tests. | Complete. |
| **Full List & Bulk Mode** | `today.js` + `today-editor.js` | **Working (Ported)** | 1-click toggle, search, filters, multi-select bulk actions (blocked safely in Staging Read-Only). | Bind bulk updates to `ops_task_update_v1` with `expected_updated_at` in Phase 1.6. |
| **Interruption Stack & Reload Recovery** | New in V2 | **Simulated in Demo** | Preserves elapsed timer across urgent switches and browser reloads in local browser storage. | Keep device-local or evaluate optional staff session persistence in Phase 1.6. |
| **Notices, PDF/ZIP & USPS Firm Book** | `notice-picker.js`, `notice-statement.js`, PDF generators | **Placeholder Shell** | Task-linked shell with SOP guardrails; V1 remains operational for real Notice generation. | Phase 2: wrap untouched V1 PDF/Firm Book templates & CSV statement import. |
| **Leases, Renewals & New Lease Prep** | `renewal-rules.js`, `renewal-pdf`, `lease-template-editor.js` | **Placeholder Shell** | Staging `renewal_cases` load read-only into Renewal Watch; PDF/DOCX & Page 8 stay in V1. | Phase 3: migrate renewal PDF, Page 8 editor, and holding-deposit DOCX packet. |
| **Listings, Leads, Applications & Portfolio** | `portfolio.js` + guided leasing tools | **Placeholder Shell** | Staging `properties` and `units` load read-only into Command Deck; full editing stays in V1. | Phase 4: integrate `save_property` RPC and leasing workflows. |
| **Oaktown Brain Sync (`ops_knowledge_cache`)** | Private `huzshk0707/Oaktownbrain` | **Placeholder Shell (Inactive)** | Versioned cache contract & SOP Rail modeled; production sync strictly INACTIVE. | Requires Staging verification + direct authorized `Oaktownbrain` audit. |
| **Secure Records Vault (Issue #95 / PR #97)** | Encrypted store proposal | **Future Roadmap** | Boundary documented; zero confidential records in V2 bundles or Oaktown Brain. | Phase 4: separate authorized encrypted store + private Storage bucket. |
| **Property Inspections & Maintenance** | Planned Expansion | **Future Roadmap** | Inspection history, move-in/out & renewal inspections, maintenance findings, work orders, Garry walkthroughs. | Phase 5 Track A. |
| **Accounting & Payment Tracking (Issue #83)** | Planned Expansion | **Future Roadmap** | Gmail invoice evidence -> REI Hub Import Feed -> loan splits -> verified lifecycle (never auto-booked). | Phase 5 Track B. |
