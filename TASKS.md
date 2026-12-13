# TASKS.md — Oaktown Ops Unified Delivery Index

Authoritative delivery index for the V1 → V2 consolidation into **Oaktown Ops**.  
This file is **planning and checkpoint tracking, not production write or merge permission**.  
Consult `AGENTS.md`, `HANDOFF.md`, and `docs/MASTER-ROADMAP.md` before claiming any task.

## Active Current Next Step

- **NEXT STEP:** `P1-STAGE-RO-VERIFY` — Push `phase1/unified-foundation` Draft PR to `huzshk0707/OAK-OPS-`, review `docs/TERMINOLOGY.md` proposals with Huzy, resolve `Oaktownbrain` read-only audit access, and execute authorized staff read-only Staging verification against `plfzlbuoqqxfckslfrev.supabase.co`.

---

## Phase 0 — Comprehensive Consolidation Audit & Governance

- [x] **P0-AUDIT-REPOS:** Inspect V1 (`d1c01a3`, tag `v0.5.6`), V2 (`2adb686`), open/merged PRs (#98 merged, #97 open draft, #96/#93/#92 merged), issues (#95, #83), migrations, Edge Functions, plugins, and tests.
- [x] **P0-BLOCKER-CHECK:** Verify repository access to `huzshk0707/Oaktownbrain` — documented exact HTTP 404 private-repo blocker without fabricating Brain contents.
- [x] **P0-GOVERNANCE-DOCS:** Establish durable coordination suite (`AGENTS.md`, `HANDOFF.md`, `TASKS.md`, `docs/MASTER-ROADMAP.md`, `docs/FEATURE-PARITY-MATRIX.md`, `docs/ARCHITECTURE.md`, `docs/INTEGRATION-STATUS.md`, `docs/DECISION-LOG.md`, `docs/TERMINOLOGY.md`, `docs/RELEASE-AND-ROLLBACK.md`).
- [ ] **P0-BRAIN-AUDIT (Blocked):** Complete direct authorized audit of private `huzshk0707/Oaktownbrain` (`AGENTS.md`, `config/source-of-truth.md`, `knowledge/WORKFLOW-CATALOG.md`, `integrations/oaktown-ops.md`, `integrations/chatgpt-projects.md`).

## Phase 1 — Unified Command Deck & Task Execution Foundation

- [x] **P1-PRESERVE-V2:** Preserve complete V2 Command Deck UX (Boot, Scan, Focus, Debrief, LeftRail, Dual Clocks, Arc-Reactor Focus Timer, Interruption Stack, Park It, Low-Stim, Command Palette, Full List, SOP Rail, Linked Module Shells, 3 Operating Modes).
- [x] **P1-V1-CONTRACTS:** Port and unit-test missing V1 core contracts into `src/domain/v1Contracts.ts` (microsecond version normalization, reviewed-write state machine & immutable `request_ref` idempotency, deterministic task intake validation, task edit/archive/restore contracts per PR #92, Morning Priority Snapshot dependency-first partition per PR #96, `oaktown.plan-review.v1` / receipt validation, and Focus-to-tool non-completing context verification).
- [x] **P1-VERIFY-LOCAL:** Pass TypeScript lint (`tsc --noEmit`), full Node unit test suite (`opsEngine`, `v1Parity`, `v1Contracts`, `supabaseMappers`), production build (`vite build`), and Playwright Chromium end-to-end visual + interactive verification in Synthetic Demo & Staging Gate modes.
- [ ] **P1-TERMINOLOGY-REVIEW:** Review proposed terminology changes in `docs/TERMINOLOGY.md` with Huzy; apply only explicitly approved labels.
- [ ] **P1-STAGE-RO-VERIFY:** Verify authorized staff read-only Staging sign-in and snapshot loading against `plfzlbuoqqxfckslfrev.supabase.co` with zero fallback.
- [ ] **P1-WRITES-STAGING:** Wire reviewed write adapters (`ops_task_intake`, `ops_task_update_v1`, `ops_task_set_archived`, `ops_morning_plan` prepare/approve) strictly in isolated Staging with fictional fixtures, concurrency tests, and receipt verification.

## Phase 2 — Notices & Working Document Generators

- [ ] **P2-NOTICE-MODELS:** Adapt V1 `notice-bulk-model.js`, `notice-statement.js`, `notice-recipient.js`, `notice-contact.js`, and `model.js` into V2 domain services.
- [ ] **P2-NOTICE-UI:** Build V2-styled Notice Generator workspace inside `LinkedModuleShell` (individual & bulk notices, local CSV ledger import, draft persistence, JSON import/export, copy-message, inline validation).
- [ ] **P2-FIRMBOOK-PARITY:** Preserve exact V1 7-day Notice PDF, batch ZIP, and USPS PS Form 3877 Firm Book templates including **PR #98** field-specific sender/recipient review, entered-sender precedence, and verbatim recipient lines.
- [ ] **P2-DIFF-TEST:** Compare V1 vs V2 generated Notice PDF, ZIP, and Firm Book PDF outputs using fictional fixtures (rendered text, dimensions, pagination, address lines, downloads).

## Phase 3 — Portfolio, Leases, Renewals & Additional Operational Tools

- [ ] **P3-PORTFOLIO:** Migrate V1 `portfolio.js` (property/unit directory, search/filtering, multi-unit links, protected `save_property` editing, addressee workflows, staff role enforcement).
- [ ] **P3-RENEWALS:** Migrate Renewal Watch, case management, activity history, and verified 5-page unsigned Renewal Lease PDF (`renewal-rules.js`, `renewal-pdf.js`, `renewal-tracking-rules.js`).
- [ ] **P3-LEASE-PREP:** Migrate New Lease Preparation, Page 8 / Room Condition editor, and Holding-Deposit DOCX/PDF packet while **preserving all V1 gates** (full 10-page export disabled; Page 8 DB migration `20261116060547` remains unexecuted until separate operator authorization).
- [ ] **P3-GUIDED-TOOLS:** Migrate Listings Guide, Lead Handling Guide, Application Processing Guide, Guided Workflows, Monthly Bill Reminders (`ops_bill_reminders`), Master Backlog Controlled Import (`ops_master_backlog_import`), and Lease Reference Document Library (`lease_reference_documents`), accurately labeling guided vs live-backed capabilities.

## Phase 4 — Supabase, ChatGPT MCP & Oaktown Brain Integration

- [ ] **P4-SUPABASE-PARITY:** Reconcile installed backend contracts on `wjdzaexhhjsjtdgxivyw` vs `plfzlbuoqqxfckslfrev` without disabling RLS or exposing service-role credentials.
- [ ] **P4-CHATGPT-COMPAT:** Plan OAuth consent page & Site URL compatibility for `oaktown-task-api` MCP endpoint when V2 becomes primary; verify ChatGPT workspace eligibility (Go vs Pro vs Business/Enterprise) and preserve manual proposal-review-save fallback.
- [ ] **P4-BRAIN-SYNC:** After authorized `Oaktownbrain` audit and security sign-off, implement server-side read-only sync into `ops_knowledge_cache` with commit SHAs, review status, citations, and stale/unavailable handling.

## Phase 5 — Final Parity, Fictional Workday Rehearsals & Controlled Cutover

- [ ] **P5-REHEARSALS:** Execute full fictional workday rehearsals (morning intake, SOD approval, notice generation, renewal prep, interruption, waiting for Leslie, maintenance follow-up, completion, return to interrupted work, EOD prep, next-shift resume).
- [ ] **P5-SIGNOFF:** Complete security, responsive, accessibility, rollback, and operator sign-off before enabling Live Operations or retiring V1.

## Phase 6 — Future Roadmap (Preserved, Not Prematurely Implemented)

- [ ] **P6-MAINTENANCE-INSPECTIONS:** Maintenance management, work orders, technician coordination (Garry), move-in/move-out/renewal inspections, damage documentation, move-out statements.
- [ ] **P6-ACCOUNTING-COLLECTIONS:** Issue #83 Accounting evidence (Gmail invoices → REI Hub Import Feed → loan splits), payment received/deposited tracking, collections workflow (REI Hub remains posting authority).
- [ ] **P6-SECURE-RECORDS:** Issue #95 / Draft PR #97 Secure Records Vault (separately authorized encrypted store and private storage bucket).
