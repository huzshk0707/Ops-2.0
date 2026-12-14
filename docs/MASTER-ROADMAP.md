# Oaktown Ops — Master Consolidation Roadmap

[Phase 6B review](PHASE6B.md) supersedes earlier launch assumptions. Reuse V1 identities and history in place. Live V2 remains disabled. Managed Secure Records remains locked and optional. Phase 6B development passed independent review. [Phase 6C](PHASE6C.md) prepares a synthetic Financial Schedule, property profiles and private lookup candidates. Real workbook reconciliation, mapped baseline, access grants and cutover remain gated. REI Hub reconciliation is a later, separately authorized project.

**Product Name:** Oaktown Ops  
**Permanent Unified Development Repository:** `https://github.com/huzshk0707/Ops-2.0` (built on V2 Command Deck; `main` baseline `d38d266`, CI run `49059072308` green)  
**Historical Reference Repositories:** V1 Operations Workspace (`huzshk0707/Oaktown-ops` @ `d1c01a3`, kept operational and unchanged) · Original V2 Prototype (`huzshk0707/OAK-OPS-` @ `2adb686`, historical reference only)  
**Knowledge Source:** Oaktown Brain (`huzshk0707/Oaktownbrain`, private independent SOP source; ChatGPT connected GitHub observed `7bda9f9e`; sync strictly inactive)

---

## Phased Delivery Plan

### Phase 0 — Comprehensive Consolidation Audit & Permanent Governance *(Completed — Reconciled to `Ops-2.0`)*
- **Goal:** Establish one authoritative record of V1 capabilities, unified `Ops-2.0` status, Supabase/ChatGPT/Brain integration realities, terminology proposals, and permanent handoff discipline.
- **Deliverables:** `AGENTS.md`, `HANDOFF.md`, `TASKS.md`, `docs/MASTER-ROADMAP.md`, `docs/FEATURE-PARITY-MATRIX.md`, `docs/ARCHITECTURE.md`, `docs/INTEGRATION-STATUS.md`, `docs/DECISION-LOG.md`, `docs/TERMINOLOGY.md`, `docs/RELEASE-AND-ROLLBACK.md`.
- **Exit Gate:** Exact source commits audited (`Ops-2.0@d38d266`, `Oaktown-ops@d1c01a3`, `OAK-OPS-@2adb686`), PR #98 and Draft PR #97 accounted for, Nov 22 findings marked as historical, `Oaktownbrain` access split honestly reported, zero production changes confirmed.

### Phase 1 — Unified Command Deck & Task Execution Foundation (managed acceptance deferred)
- **Goal:** Preserve 100% of V2's ADHD-friendly Command Deck UX while proving the adapter/domain architecture and reviewed write execution match verified V1 task, plan, concurrency, pagination, and attribution contracts.
- **Scope:**
  - Preserve Boot, Scan, Focus, Debrief, Full List, Dual EST/IST Clocks, Focus Timer, Interruption Stack, Park It, Low-Stim, Command Palette, SOP Rail, and Linked Module Shells.
  - **Phase 1B (Complete & User-Verified):** Reconciled governance to `Ops-2.0`, fixed V1 mapper/restore/pagination/session-epoch parity, pinned Staging strictly to `plfzlbuoqqxfckslfrev.supabase.co` (prod blocked), passed hosted CI (`49059072308`), and passed Huzy's authenticated Staging Viewer read-only verification (4 tasks, 2 properties, 2 units, 1 renewal, 4 events, empty SOD stub).
  - **Phase 1C-A & Phase 1C-A.1 (Complete on PR #3):** Built default-off `staging_write_test` mode, fail-closed redirect/role/partial-snapshot/idempotency/readback/commit-then-readback-failure guards, exact V1 RPC transport (`ops_task_update_v1`, `ops_task_set_archived`, `ops_task_intake`, native staff `ops_morning_plan`), reviewed Capture/Edit/Work/Archive/Restore/Defer/SOD UI, fixed hosted CI browser harness (`scripts/verify-browser.mjs` + artifact upload), complete executable SQL & two-mode rollback/revocation candidates (`docs/sql/phase1c-candidate/`), and disposable PostgreSQL 16+ CI test harness (`scripts/verify-sql-disposable.mjs`).
  - **Phase 1C-A.2 (Draft PR #3)** — Verify all nine disposable PostgreSQL stages against the six-table foundation, enforce reviewed-only writes, test both rollback modes and preserve the approved browser workflows. Lease and tenancy links stay null until the relevant portfolio schema is reviewed.
  - **Phase 1C-B** — Migration `20261213055130` installed on Staging. Owner waived backup. Managed testing remains open.
- **Release gate** — Preserve Viewer access. Dedicated Editor provisioning and real managed write/readback acceptance move to consolidated testing. Keep all writes off during module development.

### Phase 2 — Notices & Working Document Generators ([development accepted](NOTICES-PARITY.md))
- **Goal:** Migrate the complete working V1 notice system into V2's design system without removing or simplifying any working capability.
- **Scope:** Property/unit selection, individual & bulk notices (`notice-bulk-model.js`), exact recipient/address handling, recorded balance input & local CSV statement import (`notice-statement.js`), draft editor & persistence, JSON import/export, 7-day Notice PDF, batch ZIP, copy-message, and USPS PS Form 3877 Firm Book PDF including **PR #98** field-specific sender/recipient review and verbatim mailing lines.
- **Exit Gate:** Side-by-side fictional fixture comparison proves V1 and V2 PDFs/ZIPs/Firm Books match in rendered text, dimensions, pagination, address formatting, and download behavior. Zero automated sends.

### Phase 3 — Portfolio, Leases, Renewals & Additional Operational Tools

[Draft PR #5](https://github.com/huzshk0707/Ops-2.0/pull/5) on #4 passed development review. See [checkpoint evidence and managed dependencies](PHASE3-PARITY.md). Do not enable integrations or write access as part of Phase 3.

- **Goal:** Migrate all remaining working V1 modules into V2 with accurate capability labeling and preserved safety gates.
- **Scope:**
  - **Properties & Portfolio:** Property/unit directory, search/filter, multi-unit relationships, protected `save_property` editing, addressee workflows, staff role guards.
  - **Leases & Renewals:** Renewal Watch, renewal case management, verified 5-page unsigned Renewal Lease PDF, New Lease Preparation, Page 8 / Room Condition editor, and holding-deposit DOCX with vendor PDF and email in the packet ZIP. Preserve all V1 restrictions (full 10-page export disabled; Page 8 DB migration `20261116060547` untouched until separately authorized).
  - **Additional Tools:** Listings Guide, Lead Handling Guide, Application Processing Guide, Guided Workflows, Monthly Bill Reminders (`ops_bill_reminders`), Master Backlog Controlled Import (`ops_master_backlog_import`), and Lease Reference Document Library (`lease_reference_documents`).
- **Exit Gate:** Every V1 capability classified as Working or Implemented has a verified V2 home or documented retirement decision; guided workflows are explicitly labeled as guided (not live external integrations).

### Phase 4 — Supabase, ChatGPT MCP & Oaktown Brain Integration

Draft PR #6 continues #5. 4A tool transports/candidates and 4B proposal workday are implemented. 4C private Brain read/publication candidates and 4D [consolidated rollout proposal](PHASE5-ROLLOUT.md) are prepared. Independent development review passed at `9b5d86b` with 184 tests and both hosted runs green. No managed activation or publication.
- **Goal:** Establish production-ready backend, AI-assisted intake, and versioned knowledge boundaries without weakening RLS or leaking secrets.
- **Scope:**
  - Reconcile Staging vs Production Supabase contracts (`wjdzaexhhjsjtdgxivyw` vs `plfzlbuoqqxfckslfrev`) without unapproved production migrations.
  - Design OAuth consent UI and Site URL transition plan for `oaktown-task-api` MCP endpoint (`https://wjdzaexhhjsjtdgxivyw.supabase.co/functions/v1/oaktown-task-api/mcp`), accounting for ChatGPT workspace eligibility (Go vs Pro vs Business/Enterprise) while preserving manual proposal-review-save workflows.
  - Audit private `huzshk0707/Oaktownbrain` with authorized access, complete security review, and obtain approval before activating server-side read-only sync into `ops_knowledge_cache`.
- **Exit Gate:** Separate security & operator sign-off for ChatGPT OAuth/MCP activation and Brain sync activation.

### Phase 5 — Consolidated acceptance preparation · managed gates pending

[Draft #7](https://github.com/huzshk0707/Ops-2.0/pull/7) prepares the [staging package](sql/phase5/README.md), [one operator cycle](PHASE5-ACCEPTANCE.md) and [release decision](PHASE5-ROLLOUT.md). No installation, operational acceptance or cutover yet.

- **Goal:** Prove end-to-end operational readiness before retiring V1 as primary UI.
- **Scope:** Full fictional workday rehearsals (morning intake → SOD approval → notices → renewal prep → interruption → waiting for Leslie → maintenance follow-up → completion → return to interrupted work → EOD → next-shift resume), responsive & keyboard accessibility checks, error/offline handling, and documented rollback verification.
- **Exit Gate:** Explicit operator (Huzy) approval to enable Live Operations and promote V2 to primary. V1 remains rollback-ready.

### Phase 6 — Future Expansions *(Preserved, Not Prematurely Implemented)*
- Maintenance management, work orders & technician coordination (Garry).
- Property inspections (move-in, move-out, renewal), damage documentation, and move-out statements.
- Collections workflow, payment received/deposited tracking, and Accounting evidence / REI Hub Import Feed (Issue #83).
- Secure Records Vault (Issue #95 / Draft PR #97 — separately authorized encrypted store & private storage bucket).
