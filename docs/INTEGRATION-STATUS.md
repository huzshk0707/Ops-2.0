# Oaktown Ops — Integration Status Audit (Supabase, ChatGPT & Oaktown Brain)

**Audit Date:** 2026-12-12  
**Audited Commits:** V1 `d1c01a334e3c0a2b2c272cedc602569ef5002522` · V2 `2adb686eda978e48fb5800ed626662a75cef4678`

---

## 1. Supabase Backend Audit

### Environments Identified
| Environment | Project Reference | Status | Usage Policy |
| --- | --- | --- | --- |
| **Production (V1 Live)** | `wjdzaexhhjsjtdgxivyw` (`https://wjdzaexhhjsjtdgxivyw.supabase.co`) | `ACTIVE_HEALTHY` (documented in V1) | **UNTOUCHED.** Continues powering V1 (`https://huzshk0707.github.io/Oaktown-ops/`). Zero migrations, zero Auth edits, zero writes from V2. |
| **Dedicated Staging (V2 Preview)** | `plfzlbuoqqxfckslfrev` (`https://plfzlbuoqqxfckslfrev.supabase.co`) | Configured in V2 `.github/workflows/deploy-staging-pages.yml` | Isolated staging target for V2 read-only verification (`VITE_SUPABASE_STAGING_URL` / `VITE_SUPABASE_STAGING_ANON_KEY`). Not yet tested with live staff credentials in this container. |

### Verified V1 Schema, Migrations & RPC Contracts (14 Migrations + 5 Core Schemas)
- **Auth & Staff RBAC:** `public.staff_memberships` (`is_active`, `role in ('admin','editor','viewer')`) with table-level RLS (`ops_staff_read_*`). V2 upgrades client session handling from `localStorage` (`cloud.js`) to memory-only JWT storage (`supabaseClient.ts`).
- **Portfolio & Tasks Core:** `properties`, `units`, `property_aliases`, `unit_aliases`, `people`, `tenancies`, `tenancy_people`, `leases`, `lease_signatures`, `rent_schedules`, `bookings`, `renewal_cases`, `ops_tasks`, `import_batches`, `source_links`, `verification_issues`, `ops_events`, `lease_reference_documents`.
- **Reviewed Write & Plan RPCs:** `ops_task_intake`, `ops_task_update_v1`, `ops_task_set_archived`, `ops_tasks_delete_archived`, `ops_morning_plan`, `save_property`, `ops_master_backlog_import`, `ops_bill_reminders`, `ops_bill_reminder_record`, `ops_task_agent`.
- **Staged / Unapplied Migrations (DO NOT RUN WITHOUT SEPARATE APPROVAL):**
  - `20261116060547_lease_preparation_page8_editor.sql` (`ops_lease_private.preparations`, `approvals`, `ops_lease_preparation`) — merged in V1 source code, explicitly flagged as **not yet installed on live DB** in V1 `TASKS.md` (`OPS-LEASE-PAGE8.ACTIVATE.1`).
  - Draft PR #97 (`docs/secure-records/schema-review.sql`) — design candidate outside `supabase/migrations/`; **not merged and not applied**.

---

## 2. ChatGPT Connection & MCP Audit

Per Section 9, the three access paths must remain strictly separated:

| Access Path | Identity & Scope | Current Verified Status | Allowed Use |
| --- | --- | --- | --- |
| **1. Administrative Supabase Connector** | Broad administrative database connector in ChatGPT | Exists as admin connector in ChatGPT (documented in V1 `docs/CHATGPT-TASK-CONNECTION.md`) | **NEVER** a substitute for scoped task operations or routine task writes. |
| **2. Dedicated Oaktown Scoped MCP Task Connection** | `https://wjdzaexhhjsjtdgxivyw.supabase.co/functions/v1/oaktown-task-api/mcp` · Role `oaktown_task_agent` (NOLOGIN/NOINHERIT, zero table grants, zero service-role key, ES256/RS256 resource-bound JWT) | Edge Function is **ACTIVE v3** (`verify_jwt = false` at gateway; verifies asymmetric resource-bound JWT internally). However: **NOT YET OPERATIONAL END-TO-END** (see blockers below). | Intended scoped task Find → Preview → User Approval → Save → Audit → Readback → Verify + Morning Priority Snapshot & Draft Plan Submission (`submit_daily_plan`, native staff approval required). |
| **3. Ordinary Staff Browser Session** | Staff login via Supabase Auth + active `staff_memberships` | Active in V1; read-only wired in V2 Staging | Native daily operations, OAuth consent UI, and mandatory human approval of Morning Plans (`ops_morning_plan`). |

### Exact ChatGPT MCP Blockers Found in V1 Audit
1. **ChatGPT Plan Eligibility:** Per V1 `docs/CHATGPT-TASK-CONNECTION.md` (verified 2026-11-22), Huzy's active ChatGPT account is on **ChatGPT Go**, which is **not eligible** for write-capable custom MCP under OpenAI's published availability (Pro is read/fetch-only; Business or Enterprise/Edu is required for write actions).
2. **OAuth Client Allowlist & Consents:** Supabase Auth has one manually registered confidential OAuth client (`Oaktown ChatGPT Tasks`, redirect URI `https://chatgpt.com/connector/oauth/CR_Fqd9rVoRb`), **but** `ops_agent_private.clients` has **0 allowlist rows** and `auth.oauth_consents` has **0 consent rows**.
3. **Token Hook Dashboard Activation Unverified:** SQL functions `public.ops_task_agent_token_hook` and `ops_agent_private.token_hook` exist, but Supabase Auth dashboard hook activation and asymmetric JWT signing algorithm still require direct owner-dashboard verification.
4. **V2 Cutover Compatibility Requirement (Phase 4):** `plan-tools.mjs` returns `review_url: 'https://huzshk0707.github.io/Oaktown-ops/#/morning'` and V1 hosts the OAuth consent page under V1's Site URL. Before V2 replaces V1 as primary, we must design a non-breaking OAuth consent & Site URL compatibility/redirect plan without rotating existing credentials or breaking V1.
5. **Preserved Fallback:** Until scoped ChatGPT writes are eligible and verified, Oaktown Ops preserves the manual **proposal → review → native staff save** workflow in Scan/Intake.

---

## 3. Oaktown Brain Integration Audit

- **Repository:** `https://github.com/huzshk0707/Oaktownbrain`
- **Access Status in This Audit:** **BLOCKED — HTTP 404 (Private Repository).** Unauthenticated GitHub API and `git` calls return 404. None of its files (`AGENTS.md`, `config/source-of-truth.md`, `knowledge/WORKFLOW-CATALOG.md`, `integrations/oaktown-ops.md`, `integrations/chatgpt-projects.md`) could be inspected.
- **Sync Status:** Strictly **INACTIVE** (`KNOWLEDGE_SYNC_STATUS.productionSyncActive = false`, `OAKTOWN_BRAIN_SYNC_ACTIVE = "false"`).
- **Target Architecture (Phase 4, gated on authorized audit + security sign-off):**
  - Server-side read-only GitHub sync using private server credentials (never bundled into frontend assets) populating an approved, versioned Supabase `ops_knowledge_cache` table.
  - Required cache metadata: `sourcePath`, `approvedCommitSha`, `workflowId`, `reviewStatus`, `version`, `lastSyncedAt`, `sourceCitations`, and explicit UI states for stale or unavailable guidance.
  - Strict exclusion of tenant records, applicant files, lockbox codes, identity documents, and confidential financial records.

---

## 4. Secure Records Vault (Issue #95 / Draft PR #97)

- **Status:** Open Draft PR #97 (`chatgpt/secure-records-foundation` @ `6c1ea87`) inspected read-only. Contains design review SQL outside `supabase/migrations/`, a metadata validator, and 12 fictional unit assertions.
- **Action Taken:** **NOT merged and NOT activated.** Key custody, cross-table invariants, Supabase CLI migration generation, and private bucket authorization remain open gates deferred to Phase 6.
