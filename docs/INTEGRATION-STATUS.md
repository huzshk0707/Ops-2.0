# Oaktown Ops — Integration Status Audit (Supabase, ChatGPT & Oaktown Brain)

[Phase 6B review](PHASE6B.md) supersedes earlier launch assumptions. Reuse V1 identities and history in place. Live V2 remains disabled. Managed Secure Records remains locked and optional. Phase 6B development passed independent review. [Phase 6C](PHASE6C.md) prepares a synthetic Financial Schedule, property profiles and private lookup candidates. Real workbook reconciliation, mapped baseline, access grants and cutover remain gated. REI Hub reconciliation is a later, separately authorized project.

## Phase 5 preparation · December 13

Phase 4 development acceptance passed. The [current staging metadata and atomic package](sql/phase5/README.md) supersede older installation proposals. Only migration and public table metadata were refreshed. Row estimates need private reconciliation. No contact, tenancy or reference sources were imported. Managed tools require a [private build](PHASE5-ACCEPTANCE.md) after authorization. Public builds have no credentials and Live remains hard disabled.

Rechecked [OpenAI custom MCP support](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) and [OAuth 2.1 callback guidance](https://developers.openai.com/apps-sdk/build/auth/) on 2026-12-13. Full custom MCP is documented for Business and Enterprise/Edu web with workspace controls. No workspace entitlement, client, allowlist, token hook or consent was independently established for this account. No upgrade required for the manual workflow. The nine V1 task and plan tools named in [the compatibility plan](CHATGPT-WORKDAY.md) match the pinned source. Preserve exact V1 native approval and consent endpoints. Require separately authorized issuer, full resource audience, valid signature, expiry, session binding, workspace permissions, scoped role and revocation checks. Keep Supabase administration separate from both native staff approval and scoped task access.

[Brain review](PHASE4-BRAIN-REVIEW.md) remains private. No new private source was needed or fetched. No manifest has been approved for publication. Use manual staff verification when optional integrations are unavailable.

## Phase 4 development update (historical)

- [Backend candidate manifest](sql/phase4-candidate/README.md) and managed-tool transport are implemented, default off pending reviewed installation and managed acceptance. 4A hosted checkpoint passed. The next review must verify the exact final head.
- [ChatGPT workday and manual/scoped boundary](CHATGPT-WORKDAY.md) implemented; the earlier legacy ESM/CJS test failure was corrected in the disposable V1 checkout. See CI for current verification. Actual account entitlement and OAuth configuration remain unverified. Current official [custom MCP help](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) and [plugin authentication documentation](https://developers.openai.com/plugins/build/auth) were rechecked 2026-12-13; full custom MCP write availability is documented for Business and Enterprise/Edu web, with workspace permissions. Manual path remains available without activation.
- [Private Brain review and candidates](PHASE4-BRAIN-REVIEW.md): authorized read-only Brain governance/catalog inspection at 7bda9f9e; no private contents committed, no approved publication manifest yet. Read and publication candidates inactive. No remote changes.
- [Consolidated rollout proposal](PHASE5-ROLLOUT.md) is plan only. Owner approval, actual source/permissions and live tests remain outstanding.

## Phase 3 development update

[PR #5](PHASE3-PARITY.md) reads the existing foundation and retains the selected renewal case. The [five candidate scripts](sql/phase3-candidate/README.md) were exercised only in isolated PostgreSQL. No new remote endpoints are enabled. Directory enrichment, managed property and journal edits, recurring rules, import and reference catalog require reviewed integration. V1 Page 8 remains independently gated. The Phase 1C-B waiver and deferred Editor/Viewer checks remain unchanged. No OAuth, MCP, Brain, storage or production changes.

**Audit Date:** 2026-12-13 (Phase 1C-A.2 disposable database acceptance)

**Permanent Development Repo:** `huzshk0707/Ops-2.0` (`main` baseline `d38d2662ca610ce2b36615c6157247f1fbf5dbfc`, PR #3 implementation `e2195b2e3997228bcdc82e1ded9c1b4ace5dc2d8`; `main` hosted CI run `49059072308` green)
**Historical Reference Commits:** V1 `Oaktown-ops` @ `d1c01a334e3c0a2b2c272cedc602569ef5002522` · Original V2 `OAK-OPS-` @ `2adb686eda978e48fb5800ed626662a75cef4678`

> **Evidence Discipline:** Several backend telemetry figures recorded in V1 repository documentation (OAuth client/consent counts, Page 8 migration deployment state, `oaktown-task-api` Edge Function v3 status, and ChatGPT Go plan eligibility) are **dated historical Nov 22, 2026 V1 audit findings**. Current live state on Supabase/OpenAI dashboards was **not** queried by this builder and remains unverified until directly inspected by the owner.

---

## 1. Supabase Backend Audit

### Environments Identified
| Environment | Project Reference | Status | Usage Policy |
| --- | --- | --- | --- |
| **Production (V1 Live)** | `wjdzaexhhjsjtdgxivyw` (`https://wjdzaexhhjsjtdgxivyw.supabase.co`) | `ACTIVE_HEALTHY` *(dated historical V1 record; not queried here)* | **STRICTLY UNTOUCHED & HARD-BLOCKED IN STAGING CLIENT.** Continues powering V1 (`https://huzshk0707.github.io/Oaktown-ops/`). Zero requests, zero migrations, zero Auth edits, zero writes from `Ops-2.0`. |
| **Dedicated Staging** | `plfzlbuoqqxfckslfrev` | Read-only Phase 1B accepted. Migration `20261213055130` installed after the owner waived backup. | No Editor provisioned or live write-test enabled. [Final acceptance outstanding](RELEASE-AND-ROLLBACK.md). |

The December 13 read-only catalog comparison confirmed the six-table staging foundation. Lease and tenancy relations are absent and their task and renewal links are constrained to null. The [staging compatibility review](STAGING-PHASE1C-MIGRATION-PROPOSAL.md) distinguishes that scope from the V1 inventory below. Disposable acceptance does not authorize or verify remote writes.

### Verified V1 Schema, Migrations & RPC Contracts (Source Inspection of 14 Migrations + 5 Core Schemas)
- **Auth & Staff RBAC:** `public.staff_memberships` (`is_active`, `role in ('admin','editor','viewer')`) with table-level RLS (`ops_staff_read_*`). `Ops-2.0` upgrades client session handling from `localStorage` (`cloud.js`) to memory-only JWT storage (`supabaseClient.ts`) with monotonic `sessionEpoch` race protection and strict non-promotion between `staging_readonly` and `staging_write_test`.
- **Portfolio & Tasks Core:** `properties`, `units`, `property_aliases`, `unit_aliases`, `people`, `tenancies`, `tenancy_people`, `leases`, `lease_signatures`, `rent_schedules`, `bookings`, `renewal_cases`, `ops_tasks` (including `task_code`, `parent_task_id`, `assigned_user_id` per `ops-task-reader.js`), `import_batches`, `source_links`, `verification_issues`, `ops_events`, `lease_reference_documents`.
- **Reviewed Write & Plan RPCs (Executable SQL Candidates in `docs/sql/phase1c-candidate/` + Aligned Transport in `src/services/v1WriteTransport.ts`, Gated Behind Default-Off `staging_write_test`):**
  - `ops_tasks` and `ops_events` stay **SELECT-only** for `authenticated`; all audited writes execute exclusively via `ops_task_private` (`ops_task_update_v1`, `ops_task_set_archived`), `ops_intake_private` (`ops_task_intake` with `resolutions`, `workflow_key`, batch-scoped refs, and V1 `20261123030000` `completed_by` activity attribution), and native staff-only `ops_plan_private` (`ops_morning_plan` `head`/`prepare`/`review`/`approve` — OAuth/MCP agent actions excluded and blocked).
  - Post-commit readback failures return `unknown_reconcile_required` (preserving the server receipt without claiming Saved/Approved or inviting blind retries).
- **Staged / Unapplied Migrations (DO NOT RUN WITHOUT SEPARATE APPROVAL):**
  - `20261116060547_lease_preparation_page8_editor.sql` (`ops_lease_private.preparations`, `approvals`, `ops_lease_preparation`) — merged in V1 source code; **dated historical Nov 22 V1 audit** recorded it as staged/not yet live in V1 `TASKS.md` (`OPS-LEASE-PAGE8.ACTIVATE.1`); current live DB state unverified.
  - Draft PR #97 (`docs/secure-records/schema-review.sql`) — design candidate outside `supabase/migrations/`; **not merged and not applied**.

---

## 2. ChatGPT Connection & MCP Audit

Per Master Prompt Section 9, the three access paths must remain strictly separated:

| Access Path | Identity & Scope | Audit Record (Distinguishing Dated Historical Findings) | Allowed Use |
| --- | --- | --- | --- |
| **1. Administrative Supabase Connector** | Broad administrative database connector in ChatGPT | Documented in V1 `docs/CHATGPT-TASK-CONNECTION.md` as an admin connector | **NEVER** a substitute for scoped task operations or routine task writes. |
| **2. Dedicated Oaktown Scoped MCP Task Connection** | `https://wjdzaexhhjsjtdgxivyw.supabase.co/functions/v1/oaktown-task-api/mcp` · Role `oaktown_task_agent` (NOLOGIN/NOINHERIT, zero table grants, zero service-role key, ES256/RS256 resource-bound JWT) | **Dated historical Nov 22 V1 audit** recorded Edge Function ACTIVE v3 (`verify_jwt = false` at gateway; internal JWT check), but allowlist/consents/eligibility not live (see below). Current live status unverified. | Intended scoped task Find → Preview → User Approval → Save → Audit → Readback → Verify + Morning Priority Snapshot & Draft Plan Submission (`submit_daily_plan`, native staff approval required). |
| **3. Ordinary Staff Browser Session** | Staff login via Supabase Auth + active `staff_memberships` | Active in V1; read-only wired & hardened in `Ops-2.0` Staging client | Native daily operations, OAuth consent UI, and mandatory human approval of Morning Plans (`ops_morning_plan`). |

### Historical Nov 22 ChatGPT MCP Findings (Current Live State Unverified)
1. **ChatGPT Plan Eligibility *(dated Nov 22 V1 audit)*:** V1 `docs/CHATGPT-TASK-CONNECTION.md` recorded Huzy's ChatGPT account on **ChatGPT Go**, noted as ineligible for write-capable custom MCP under OpenAI's published rules at that time (Pro read/fetch-only; Business/Enterprise required for writes). Current plan eligibility must be re-verified directly in Phase 4.
2. **OAuth Client Allowlist & Consents *(dated Nov 22 V1 audit)*:** V1 docs recorded one registered confidential OAuth client (`Oaktown ChatGPT Tasks`, redirect URI `https://chatgpt.com/connector/oauth/CR_Fqd9rVoRb`), `ops_agent_private.clients` allowlist = 0 rows, and `auth.oauth_consents` = 0 rows as of Nov 22. Current live counts are unverified.
3. **Token Hook Dashboard Activation:** SQL functions `public.ops_task_agent_token_hook` and `ops_agent_private.token_hook` exist in V1 migrations; current Supabase Auth dashboard hook activation and asymmetric JWT signing settings require direct owner-dashboard verification.
4. **V2 Cutover Compatibility Requirement (Phase 4):** `plan-tools.mjs` returns `review_url: 'https://huzshk0707.github.io/Oaktown-ops/#/morning'` and V1 hosts the OAuth consent page under V1's Site URL. Before `Ops-2.0` replaces V1 as primary, we must design a non-breaking OAuth consent & Site URL compatibility/redirect plan without rotating credentials or breaking V1.
5. **Preserved Fallback:** Until scoped ChatGPT writes are eligible and verified, Oaktown Ops preserves the manual **proposal → review → native staff save** workflow in Scan/Intake.

---

## 3. Oaktown Brain Integration Audit

- **Repository:** `https://github.com/huzshk0707/Oaktownbrain` (private repository)
- **Access Status (Explicit Tool Distinction):**
  - **ChatGPT's connected GitHub account:** Has authorized read access (observed `main` at `7bda9f9e05c7ec6497cdb9f6962b6c8e0d2de842`).
  - **This AI Studio Builder:** **No access (HTTP 404 — Private Repository).** No Brain files (`AGENTS.md`, `config/source-of-truth.md`, `knowledge/WORKFLOW-CATALOG.md`, `integrations/oaktown-ops.md`, `integrations/chatgpt-projects.md`) were inspected here, and **zero Brain workflow IDs or SOP guidance were fabricated**.
- **Sync Status:** Strictly **INACTIVE** (`KNOWLEDGE_SYNC_STATUS.productionSyncActive = false`, `OAKTOWN_BRAIN_SYNC_ACTIVE = "false"`). All SOP IDs currently rendered in the Command Deck SOP Rail are explicitly labeled **synthetic/unverified preview contracts** (`sopSourceStatus: 'synthetic_preview' | 'unverified_suggestion'`).
- **Target Architecture (Phase 4, gated on authorized cross-repo audit + security sign-off):**
  - Server-side read-only GitHub sync using private server credentials (never bundled into frontend assets) populating an approved, versioned Supabase `ops_knowledge_cache` table.
  - Strict exclusion of tenant records, applicant files, lockbox codes, identity documents, and confidential financial records.

---

## 4. Secure Records Vault (Issue #95 / Draft PR #97)

- **Status:** Open Draft PR #97 (`chatgpt/secure-records-foundation` @ `6c1ea87`) inspected read-only in V1. Contains design review SQL outside `supabase/migrations/`, a metadata validator, and 12 fictional unit assertions.
- **Action Taken:** **NOT merged and NOT activated.** Key custody, cross-table invariants, Supabase CLI migration generation, and private bucket authorization remain open gates deferred to Phase 6.
