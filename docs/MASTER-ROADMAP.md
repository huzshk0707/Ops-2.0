# Oaktown Ops — Master Consolidation Roadmap

**Product Name:** Oaktown Ops  
**Foundation & Destination:** V2 Command Deck (`huzshk0707/OAK-OPS-`)  
**Operational Source:** V1 Operations Workspace (`huzshk0707/Oaktown-ops`, kept operational and unchanged throughout consolidation)  
**Knowledge Source:** Oaktown Brain (`huzshk0707/Oaktownbrain`, independent read-only SOP source)

---

## Phased Delivery Plan

### Phase 0 — Comprehensive Consolidation Audit & Permanent Governance *(Completed — Brain audit gated on repo access)*
- **Goal:** Establish one authoritative record of V1 capabilities, V2 status, Supabase/ChatGPT/Brain integration realities, terminology proposals, and permanent handoff discipline.
- **Deliverables:** `AGENTS.md`, `HANDOFF.md`, `TASKS.md`, `docs/MASTER-ROADMAP.md`, `docs/FEATURE-PARITY-MATRIX.md`, `docs/ARCHITECTURE.md`, `docs/INTEGRATION-STATUS.md`, `docs/DECISION-LOG.md`, `docs/TERMINOLOGY.md`, `docs/RELEASE-AND-ROLLBACK.md`.
- **Exit Gate:** Exact source commits audited (`Oaktown-ops@d1c01a3`, `OAK-OPS-@2adb686`), PR #98 and Draft PR #97 accounted for, `Oaktownbrain` access blocker honestly reported, zero production changes confirmed.

### Phase 1 — Unified Command Deck & Task Execution Foundation *(Foundation Built; Staging Read-Only Verification Next)*
- **Goal:** Preserve 100% of V2's ADHD-friendly Command Deck UX while proving the adapter/domain architecture supports all verified V1 task, plan, concurrency, and attribution contracts.
- **Scope:**
  - Preserve Boot, Scan, Focus, Debrief, Full List, Dual EST/IST Clocks, Focus Timer, Interruption Stack, Park It, Low-Stim, Command Palette, SOP Rail, and Linked Module Shells.
  - Port and unit-test V1 contracts: microsecond `updated_at` version checks, reviewed-write state machine & immutable `request_ref` idempotency, deterministic task intake validation, task edit & single-task archive/restore (PR #92), Morning Priority Snapshot dependency-first partition (PR #96), Morning Plan review/receipt proof, SOD/EOD composition, and non-completing Focus-to-tool context return.
  - Verify authorized read-only Staging access against `plfzlbuoqqxfckslfrev.supabase.co` with strict zero-fallback gating.
  - Wire reviewed Staging writes (`ops_task_intake`, `ops_task_update_v1`, `ops_task_set_archived`, `ops_morning_plan`) only after read-only Staging sign-off.
- **Exit Gate:** All unit tests pass, zero visual/UX regressions in Command Deck, verified read-only Staging snapshot, and Huzy approval on `docs/TERMINOLOGY.md` before renaming any UI labels.

### Phase 2 — Notices & Working Document Generators
- **Goal:** Migrate the complete working V1 notice system into V2's design system without removing or simplifying any working capability.
- **Scope:** Property/unit selection, individual & bulk notices (`notice-bulk-model.js`), exact recipient/address handling, recorded balance input & local CSV statement import (`notice-statement.js`), draft editor & persistence, JSON import/export, 7-day Notice PDF, batch ZIP, copy-message, and USPS PS Form 3877 Firm Book PDF including **PR #98** field-specific sender/recipient review and verbatim mailing lines.
- **Exit Gate:** Side-by-side fictional fixture comparison proves V1 and V2 PDFs/ZIPs/Firm Books match in rendered text, dimensions, pagination, address formatting, and download behavior. Zero automated sends.

### Phase 3 — Portfolio, Leases, Renewals & Additional Operational Tools
- **Goal:** Migrate all remaining working V1 modules into V2 with accurate capability labeling and preserved safety gates.
- **Scope:**
  - **Properties & Portfolio:** Property/unit directory, search/filter, multi-unit relationships, protected `save_property` editing, addressee workflows, staff role guards.
  - **Leases & Renewals:** Renewal Watch, renewal case management, verified 5-page unsigned Renewal Lease PDF, New Lease Preparation, Page 8 / Room Condition editor, and Holding-Deposit DOCX/PDF packet. Preserve all V1 restrictions (full 10-page export disabled; Page 8 DB migration `20261116060547` untouched until separately authorized).
  - **Additional Tools:** Listings Guide, Lead Handling Guide, Application Processing Guide, Guided Workflows, Monthly Bill Reminders (`ops_bill_reminders`), Master Backlog Controlled Import (`ops_master_backlog_import`), and Lease Reference Document Library (`lease_reference_documents`).
- **Exit Gate:** Every V1 capability classified as Working or Implemented has a verified V2 home or documented retirement decision; guided workflows are explicitly labeled as guided (not live external integrations).

### Phase 4 — Supabase, ChatGPT MCP & Oaktown Brain Integration
- **Goal:** Establish production-ready backend, AI-assisted intake, and versioned knowledge boundaries without weakening RLS or leaking secrets.
- **Scope:**
  - Reconcile Staging vs Production Supabase contracts (`wjdzaexhhjsjtdgxivyw` vs `plfzlbuoqqxfckslfrev`) without unapproved production migrations.
  - Design OAuth consent UI and Site URL transition plan for `oaktown-task-api` MCP endpoint (`https://wjdzaexhhjsjtdgxivyw.supabase.co/functions/v1/oaktown-task-api/mcp`), accounting for ChatGPT workspace eligibility (Go vs Pro vs Business/Enterprise) while preserving manual proposal-review-save workflows.
  - Audit private `huzshk0707/Oaktownbrain` with authorized access, complete security review, and obtain approval before activating server-side read-only sync into `ops_knowledge_cache`.
- **Exit Gate:** Separate security & operator sign-off for ChatGPT OAuth/MCP activation and Brain sync activation.

### Phase 5 — Final Parity, Workday Rehearsals & Controlled Cutover
- **Goal:** Prove end-to-end operational readiness before retiring V1 as primary UI.
- **Scope:** Full fictional workday rehearsals (morning intake → SOD approval → notices → renewal prep → interruption → waiting for Leslie → maintenance follow-up → completion → return to interrupted work → EOD → next-shift resume), responsive & keyboard accessibility checks, error/offline handling, and documented rollback verification.
- **Exit Gate:** Explicit operator (Huzy) approval to enable Live Operations and promote V2 to primary. V1 remains rollback-ready.

### Phase 6 — Future Expansions *(Preserved, Not Prematurely Implemented)*
- Maintenance management, work orders & technician coordination (Garry).
- Property inspections (move-in, move-out, renewal), damage documentation, and move-out statements.
- Collections workflow, payment received/deposited tracking, and Accounting evidence / REI Hub Import Feed (Issue #83).
- Secure Records Vault (Issue #95 / Draft PR #97 — separately authorized encrypted store & private storage bucket).
