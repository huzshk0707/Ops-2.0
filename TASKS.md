# TASKS.md — Oaktown Ops Unified Delivery Index

Authoritative delivery index for the V1 → V2 consolidation into **Oaktown Ops**.  
This file is **planning and checkpoint tracking, not production write or merge permission**.  
Consult `AGENTS.md`, `HANDOFF.md`, and `docs/MASTER-ROADMAP.md` before claiming any task.

## Active Current Next Step

- **NEXT STEP** — ChatGPT/operator review of the [pending-only connector](docs/CHATGPT-WORKDAY.md), [consolidated private launch packet](docs/MANAGED-LAUNCH.md) and [draft #13](https://github.com/huzshk0707/Ops-2.0/pull/13). Verify backup restoration and V1 compatibility, review permissions and reconcile the private sources before one acceptance and a separately authorized reversible opening. No live operations authorized.

---

## Phase 0 — Comprehensive Consolidation Audit & Governance

- [x] **P0-AUDIT-REPOS:** Inspect V1 (`d1c01a3`, tag `v0.5.6`), original V2 (`OAK-OPS-` @ `2adb686`), permanent unified repo (`Ops-2.0` @ `d38d266`), open/merged PRs (#98 merged, #97 open draft, #96/#93/#92 merged), issues (#95, #83), migrations, Edge Functions, plugins, and tests.
- [x] **P0-BLOCKER-CHECK:** Document exact `huzshk0707/Oaktownbrain` access split (ChatGPT connected GitHub observed `7bda9f9e05c7ec6497cdb9f6962b6c8e0d2de842`; AI Studio builder gets HTTP 404 — zero Brain workflow IDs fabricated, sync inactive).
- [x] **P0-GOVERNANCE-DOCS:** Establish durable coordination suite reconciled to `huzshk0707/Ops-2.0`.
- [x] **P0-BRAIN-AUDIT** — Authorized read-only catalog and linked-source audit completed. Publication and sync remain gated.

## Phase 1 — Unified Command Deck & Task Execution Foundation

- [x] **P1-PRESERVE-V2:** Preserve complete V2 Command Deck UX (Boot, Scan, Focus, Debrief, LeftRail, Dual Clocks, Focus Timer, Interruption Stack, Park It, Low-Stim, Command Palette, Full List, SOP Rail, Linked Module Shells).
- [x] **P1B-CONTRACT-CORRECTIONS:** Fix V1 contract & mapper parity (`task_code`/`parent_task_id`/`assigned_user_id` SELECT + legacy fallback, real vs display code separation, unknown status/priority/terminal status preservation, `ops_morning_plan(head)` real parsing, `ops_task_set_archived` status-preserving restore, `dueDate`/`followUpDate` earliest schedule parity).
- [x] **P1B-STAGING-GUARDS-CI:** Pin strict staging host allowlist (`https://plfzlbuoqqxfckslfrev.supabase.co`), block production (`wjdzaexhhjsjtdgxivyw`), add POST body/action allowlist, bounded pagination diagnostics, session-epoch race protection, committed `package-lock.json`, and hosted CI green on `Ops-2.0@d38d266` (run `49059072308`).
- [x] **P1B-LIVE-STAGING-SIGNOFF:** User-operated Viewer acceptance completed by Huzy on `plfzlbuoqqxfckslfrev.supabase.co` (4 tasks, 2 properties, 2 units, 1 renewal, 4 events, empty SOD on date checked; read-only `ops_morning_plan(head)` stub noted).
- [x] **P1C-A-REVIEWED-EXECUTION-FOUNDATION:** Build default-off `staging_write_test` mode, exact V1 RPC write transport (`ops_task_update_v1`, `ops_task_set_archived`, `ops_task_intake`, native staff `ops_morning_plan`), fail-closed redirect/role/partial-snapshot/idempotency/readback guards, reviewed Capture/Edit/Work/Archive/Restore/Defer/SOD UI, conditional Staging SQL & Editor plans, clean `public/assets/aistudio`, and mocked/browser verification suites.
- [x] **P1C-A.1-REVIEW-CORRECTIONS:** Fix PR #3 hosted CI browser regression without UI copy changes (`scripts/verify-browser.mjs` + artifact upload), author complete placeholder-free V1-parity SQL & two-mode rollback/revocation candidates (`docs/sql/phase1c-candidate/`), add disposable PostgreSQL 16+ CI test harness (`scripts/verify-sql-disposable.mjs` + `.github/workflows/ci.yml`), fix commit-before-readback-failure & V1 intake wire contracts in `src/services/v1WriteTransport.ts`, and document the pre-Phase 1C-B Staging Schema Manifest gate.
- [x] **P1C-A.2-SQL-ACCEPTANCE** — Reproduce the CI failure, align PostgreSQL 16 with the six-table staging foundation, harden reviewed writes and readback, and verify all nine database stages plus browser checks. See [handoff](HANDOFF.md) and [source mapping](docs/STAGING-PHASE1C-MIGRATION-PROPOSAL.md).
- [x] **P1C-B-INSTALL** — Migration `20261213055130` installed separately on Staging. Owner waived backup. No backup or restore rehearsal occurred.
- [ ] **P1C-B-ACCEPTANCE** — Dedicated Editor provisioning, managed Editor/Viewer acceptance and write/readback verification deferred to final integrated testing. Keep write-test disabled.
- [ ] **P1-TERMINOLOGY-REVIEW:** Review proposed terminology changes in `docs/TERMINOLOGY.md` with Huzy; apply only explicitly approved labels.

## Phase 2 — Notices & Working Document Generators

- [x] **P2-NOTICE-MODELS:** Adapt V1 `notice-bulk-model.js`, `notice-statement.js`, `notice-recipient.js`, `notice-contact.js`, and `model.js` into V2 domain services.
- [x] **P2-NOTICE-UI:** Build V2-styled Notice Generator workspace inside `LinkedModuleShell` (individual & bulk notices, local CSV ledger import, draft persistence, JSON import/export, copy-message, inline validation).
- [x] **P2-FIRMBOOK-PARITY:** Preserve exact V1 7-day Notice PDF, batch ZIP, and USPS PS Form 3877 Firm Book templates including **PR #98** field-specific sender/recipient review, entered-sender precedence, and verbatim recipient lines.
- [x] **P2-DIFF-TEST:** Compare V1 vs V2 generated Notice PDF, ZIP, and Firm Book PDF outputs using fictional fixtures (rendered text, dimensions, pagination, address lines, downloads).

- [ ] **P2-LINKED-DATA** — Verify addressees, aliases, tenancy and contact sources in consolidated acceptance once those sources are available.

## Phase 3 — Portfolio, Leases, Renewals & Additional Operational Tools

Development scope only. [UI, disposable SQL and document verification](docs/PHASE3-PARITY.md) with fictional data. Managed workflows remain gated.

- [x] **P3-PORTFOLIO:** Migrate V1 `portfolio.js` (property/unit directory, search/filtering, multi-unit links, protected `save_property` editing, addressee workflows, staff role enforcement).
- [x] **P3-RENEWALS:** Migrate Renewal Watch, case management, activity history, and verified 5-page unsigned Renewal Lease PDF (`renewal-rules.js`, `renewal-pdf.js`, `renewal-tracking-rules.js`).
- [x] **P3-LEASE-PREP:** Migrate New Lease Preparation, Page 8 / Room Condition editor, and holding-deposit DOCX, vendor PDF and ZIP while **preserving all V1 gates** (full 10-page export disabled; Page 8 DB migration `20261116060547` remains unexecuted until separate operator authorization).
- [x] **P3-GUIDED-TOOLS:** Migrate Listings Guide, Lead Handling Guide, Application Processing Guide, Guided Workflows, Monthly Bill Reminders (`ops_bill_reminders`), Master Backlog Controlled Import (`ops_master_backlog_import`), and Lease Reference Document Library (`lease_reference_documents`), accurately labeling guided vs live-backed capabilities.

- [ ] **P3-MANAGED** — Review the five [candidate migrations and revocations](docs/sql/phase3-candidate/README.md), private sources and transports before enabling anything. Verify managed roles, document sources, backups, print and cross-tool acceptance during consolidated review.

## Phase 4 — Supabase, ChatGPT MCP & Oaktown Brain Integration

- [x] **P4-DEVELOPMENT** — [4A transports, 4B daily review, 4C approved guidance and 4D rollout proposal](HANDOFF.md) verified in isolation.
- [ ] **P4-SUPABASE-PARITY:** Reconcile installed backend contracts on `wjdzaexhhjsjtdgxivyw` vs `plfzlbuoqqxfckslfrev` without disabling RLS or exposing service-role credentials.
- [ ] **P4-CHATGPT-COMPAT:** Plan OAuth consent page & Site URL compatibility for `oaktown-task-api` MCP endpoint when V2 becomes primary; verify ChatGPT workspace eligibility (Go vs Pro vs Business/Enterprise) and preserve manual proposal-review-save fallback.
- [ ] **P4-BRAIN-SYNC:** After authorized `Oaktownbrain` audit and security sign-off, implement server-side read-only sync into `ops_knowledge_cache` with commit SHAs, review status, citations, and stale/unavailable handling.

## Phase 5 — Final Parity, Fictional Workday Rehearsals & Controlled Cutover

- [x] **P5-DEVELOPMENT** — Local and CI candidate, reviewed fixes, [atomic packet](docs/sql/phase5/README.md), private preview, [single rehearsal](docs/PHASE5-ACCEPTANCE.md) and release decision prepared.
- [ ] **P5-MANAGED** — Reconcile exact counts and access, decide recovery and approve staging installation separately. Record new ledger version and verify read-only access before any Editor test.
- [ ] **P5-REHEARSALS:** Execute full fictional workday rehearsals (morning intake, SOD approval, notice generation, renewal prep, interruption, waiting for Leslie, maintenance follow-up, completion, return to interrupted work, EOD prep, next-shift resume).
- [ ] **P5-SIGNOFF:** Complete security, responsive, accessibility, rollback, and operator sign-off before enabling Live Operations or retiring V1.

## Phase 6 — Development and future approvals

- [x] **P6A-DEVELOPMENT** — [Fictional reconciliation review and disposable Secure Records](docs/PHASE6A.md). Managed access, deployment and import remain off.
- [ ] **P6A-RELEASE** — Independently approve source evidence, mapping, recovery, managed staff authentication, key custody and per-record provisioning before operational use.

- [ ] **P6-MAINTENANCE-INSPECTIONS:** Maintenance management, work orders, technician coordination (Garry), move-in/move-out/renewal inspections, damage documentation, move-out statements.
- [ ] **P6-ACCOUNTING-COLLECTIONS:** Issue #83 Accounting evidence (Gmail invoices → REI Hub Import Feed → loan splits), payment received/deposited tracking, collections workflow (REI Hub remains posting authority).
- [ ] **P6-SECURE-RECORDS:** Issue #95 / Draft PR #97 Secure Records Vault (separately authorized encrypted store and private storage bucket).
