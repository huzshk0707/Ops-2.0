# Oaktown Ops V1 → V2 Backend Audit & Feature-Parity Matrix (Phase 1.5)

This document records the direct audit of **Oaktown Ops V1** (`https://github.com/huzshk0707/Oaktown-ops`) and maps every backend contract, safeguard, and module into **Oaktown Ops V2** (`https://github.com/huzshk0707/OAK-OPS-`).

> **Phase 1.5 Safety Boundary:** Zero production database changes, zero pending migrations executed (`20261116060547` untouched), zero OAuth clients enabled, zero confidential records exposed, zero repository merges, and Live Operations hard-disabled in code.

---

## 1. V1 Supabase & Contract Audit

| Backend Surface | V1 Source (`Oaktown-ops`) | V2 Phase 1.5 Status | Reused / Ported / Simulated Notes |
| --- | --- | --- | --- |
| **Staff Auth & Active Membership** | `cloud.js` (`POST /auth/v1/token`, `GET /auth/v1/user`, `GET /rest/v1/staff_memberships`) | **Read-Only Wired** | Implemented in `src/services/supabaseClient.ts`. Verifies `is_active === true` and `role in ('admin','editor','viewer')`. Upgraded to memory-only tokens (zero `localStorage`/`sessionStorage` JWT storage). |
| **Relational Portfolio & Tasks** | `migrations/20261026171822_oaktown_portfolio_relational_core_v05.sql`, `ops-task-reader.js` | **Read-Only Wired** | Keyset-paginated read of `ops_tasks`, plus reads of `properties`, `units`, `renewal_cases`, and `ops_events` under `ops_staff_read_*` RLS. Preserves exact UUIDs, `task_code`, and microsecond `updated_at`. |
| **Approved SOD Plan Proof** | `migrations/20261116012926`, `20261122064143`, `plan-review-api.js` (`ops_morning_plan`) | **Read-Only Wired** | Calls `POST /rest/v1/rpc/ops_morning_plan` with `{ action: "head", payload: { work_date } }` read-only. Write actions (`prepare`, `approve`, `consent`) remain blocked in Phase 1.5. |
| **Morning Priority Snapshot & Focus Lanes** | `migrations/20261122070313_morning_priority_snapshot.sql`, `focus-board-model.js`, `morning-model.js` | **Ported** | `src/domain/opsEngine.ts` mirrors exact lane ranking (`overdue -> today -> urgent -> high_actionable -> undated`) and strict recorded-only dependency rules (PR #89). |
| **Focus Actions, Concurrency & Receipts** | `focus-actions-model.js`, `schema/today_task_editor_v1.sql`, `migrations/20261104220620` | **Ported (Pure Logic)** | `src/domain/v1Parity.ts` ports `planFocusAction`, microsecond `expected_updated_at` concurrency validation, 120s Undo expiry, and `oaktown.task-receipt.v1` readback verification. Remote writes blocked until Phase 1.6. |
| **Performer Attribution & Personal EOD** | `migrations/20261123030000_reviewed_activity_performer.sql`, `eod-model.js` | **Ported & Read-Only Wired** | Reads `ops_events.event_metadata.activity.completed_by` and `intake_details.eod.completed_by` on `America/New_York` dates. Strictly excludes Leslie and Garry from Huzy EOD. |
| **SOD Draft Composition** | `sod-model.js` | **Ported (Pure Logic)** | `composeSodEmailDraft` in `src/domain/v1Parity.ts` preserves established wording, 3 recurring constants, weekend greeting option, private task ID stripping, and weekday closing. |
| **Edge Function `oaktown-task-api`** | `supabase/functions/oaktown-task-api/` (Deno v3) | **Preserved in V1** | Untouched. Continues serving V1 ChatGPT proposal intake; V2 remains Display + Action only. |
| **Pending Page 8 Migration & OAuth** | `migrations/20261116060547_lease_preparation_page8_editor.sql`, `ops_agent_private.clients` | **Deferred (Untouched)** | Not executed or activated in Phase 1.5. |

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
