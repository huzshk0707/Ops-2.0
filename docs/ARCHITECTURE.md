# Oaktown Ops — Unified Architecture

## 1. Ownership & Layer Boundaries

**Oaktown Ops** consolidates V1 (`huzshk0707/Oaktown-ops`) and the original V2 prototype (`huzshk0707/OAK-OPS-`) into one permanent unified repository (`huzshk0707/Ops-2.0`) without rebuilding V1's verified backend logic or redesigning V2's Command Deck.

| Layer | Owner | Responsibility |
| --- | --- | --- |
| **Presentation & Daily UX** | Unified React + TypeScript + Tailwind v4 (`src/components/`) | Command Deck (Boot, Scan, Focus, Debrief), LeftRail, TopBar + Dual EST/IST Clocks, Focus Timer, Interruption Stack, Park It, Low-Stimulation Mode, Command Palette, Full List, SOP Rail, and task-linked module shells. |
| **Domain Logic & V1 Contract Adapters** | Pure TypeScript (`src/domain/opsEngine.ts`, `v1Parity.ts`, `v1Contracts.ts`) | Deterministic, zero-I/O ports of V1 business rules: Eastern/IST clocks, Focus lane ranking (honoring earliest `dueDate`/`followUpDate`), dependency-first Morning Priority Snapshot partitioning, microsecond `updated_at` concurrency checks, client-side reviewed-write lifecycle machine (separate from server-side RPC idempotency), task intake/edit/status-preserving archive-restore contracts, SOD/EOD composition, and receipt verification. |
| **Transport & Mapping Adapters** | Services (`src/services/supabaseClient.ts`, `supabaseMappers.ts`, `knowledgeCache.ts`, `persistence.ts`) | Memory-only JWT staff auth, active `staff_memberships` verification, strict Staging host allowlist (`plfzlbuoqqxfckslfrev.supabase.co`, production blocked), POST body/action allowlist (`ops_morning_plan` `action: "head"` only), bounded keyset pagination with `complete/partial/empty/permission_denied/unavailable` diagnostics, session-epoch stale-response guard, zero-fallback Staging gate, and explicitly synthetic preview SOP cache contracts (Brain sync inactive). |
| **Protected Operational Database & APIs** | Existing Supabase (`wjdzaexhhjsjtdgxivyw` prod; `plfzlbuoqqxfckslfrev` dedicated staging) | Existing relational schema (`properties`, `units`, `people`, `tenancies`, `leases`, `renewal_cases`, `ops_tasks`, `ops_events`, `lease_reference_documents`), RLS policies, reviewed RPCs (`ops_task_intake`, `ops_task_update_v1`, `ops_task_set_archived`, `ops_morning_plan`, `save_property`, `ops_bill_reminders`, `ops_master_backlog_import`), and `oaktown-task-api` Edge Function. **No duplicate production database.** |
| **Authoritative SOP Knowledge** | Oaktown Brain (`huzshk0707/Oaktownbrain`) | Independent private Git repository for reviewed workflows and operating rules. Planned server-side read-only sync into `ops_knowledge_cache` (strictly inactive until authorized audit & approval). |

---

## 2. Source-of-Truth Boundaries

- **Oaktown Ops / Supabase:** Current operational tasks, reviewed activity journal, morning plans, renewal cases, and supported portfolio records.
- **Oaktown Brain:** Reviewed SOPs, workflows, and business knowledge (never represented as live tenant balances or current lease facts).
- **TurboTenant:** Authoritative current rental, tenant, and lease information where applicable.
- **REI Hub:** Posted accounting and financial transactions (Oaktown Ops never acts as an unofficial accounting ledger and never calculates or posts unverified late fees).
- **Gmail & Drive:** Authorized source communications, original signed documents, and evidence.
- **Secure Records Vault (Issue #95 / Draft PR #97):** Separately authorized encrypted store for sensitive access codes, utility verification digits, and restricted identity files. Never stored in Git, client bundles, or Oaktown Brain.

---

## 3. Operating Modes & Anti-Fallback Contract

1. **Synthetic Demo (`synthetic_demo`):** Clearly labeled fictional records in local browser state (`oaktown-ops-command-deck-v1`). Used for rehearsals, UI testing, and demos without touching any backend. Staging data is **never** written to `localStorage`.
2. **Staging / Test Backend (`staging_readonly`):** Pinned strictly to the dedicated Oaktown staging project (`https://plfzlbuoqqxfckslfrev.supabase.co`) via publishable anon key + staff sign-in (`staff_memberships.is_active === true`). Production (`wjdzaexhhjsjtdgxivyw`) and all other hosts fail closed. **Zero-Fallback Guarantee:** if unconfigured, unauthenticated, or failing, `StagingGateView` blocks the workspace and **never** falls back to synthetic demo records. Production DB connected read-only must never be mistaken for an isolated test database.
3. **Live Operations (`live_operations`):** Hard-disabled (`LIVE_OPERATIONS_ENABLED = false`) in code and CI until Phase 5 parity, fictional rehearsals, and explicit operator cutover sign-off.

---

## 4. Document Generator Migration Strategy (Phases 2–3)

- **Preserve Validated Implementations:** Existing V1 PDF/ZIP/DOCX generators (7-day Notice PDF, USPS PS Form 3877 Firm Book with PR #98 fix, 5-page Renewal Lease PDF, Holding-Deposit packet, and Page 8 original-PDF overlay engine) are migrated via TypeScript adapters wrapping their validated rendering templates and dependencies (`jsPDF`, `html2canvas`, `JSZip`, `pdf-lib`, `pdfjs`, `fontkit`).
- **No Permanent Full-V1 Iframe:** V1 will not be embedded wholesale inside V2. Isolated compatibility wrappers may only be used temporarily for specific generators if justified, styled natively within V2's `LinkedModuleShell`.
- **Focus-to-Tool Round Trip:** Opening any operational module from Focus binds the exact `task.id`, `task.code`, `propertyId`, `unitId`, `updatedAt`, and elapsed timer context. Returning to Focus restores the exact task and timer state. Opening a module or exporting a document **never** marks a task complete automatically.
