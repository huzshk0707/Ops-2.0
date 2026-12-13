# Staging-Only Phase 1C Backend Migration Candidate & Rollback Plan

> **STOP GATE — DO NOT APPLY IN PHASE 1C-A OR PHASE 1C-A.1**  
> **Status:** `EXECUTABLE CANDIDATE READY FOR PRE-PHASE 1C-B STAGING SCHEMA MANIFEST GATE`  
> **Target Environment:** Dedicated Staging ONLY (`plfzlbuoqqxfckslfrev.supabase.co`)  
> **Production (`wjdzaexhhjsjtdgxivyw.supabase.co`):** **STRICTLY UNTOUCHED — ZERO MIGRATIONS OR WRITES**  
> **V1 Source Pin:** `huzshk0707/Oaktown-ops` @ `d1c01a334e3c0a2b2c272cedc602569ef5002522` (`v0.5.6`)

---

## 1. Executable SQL Artifact Inventory (Outside Automatic Deploy Paths)

All Phase 1C SQL candidates live under `docs/sql/phase1c-candidate/` — intentionally **outside** `supabase/migrations/` so no automatic migration runner can apply them accidentally. Every file is complete, versioned, and executable on PostgreSQL 16+ with **zero placeholder comments**:

| File | Purpose | Safe to Run Against Staging in Phase 1C-A.1? |
|---|---|---|
| `docs/sql/phase1c-candidate/00_preflight_readonly_checks.sql` | Read-only Staging inspection queries to generate the sanitized Staging Schema Manifest | **No** (Phase 1C-B preflight only) |
| `docs/sql/phase1c-candidate/01_staging_phase1c_reviewed_execution_candidate.sql` | Complete Staging migration candidate (constraints, triggers, SELECT-only table hardening, `ops_task_private`, `ops_intake_private`, native staff-only `ops_plan_private`) | **No** (Phase 1C-B after manifest + backup) |
| `docs/sql/phase1c-candidate/02_rollback_pre_writes_restore_stub.sql` | Pre-write rollback that **aborts (`55000`)** if any receipts/plan requests/Phase 1C events exist; restores prior `ops_morning_plan(head)` stub when verified empty | **No** (Staging rollback only) |
| `docs/sql/phase1c-candidate/03_revoke_post_writes_preserve_history.sql` | Non-destructive emergency disable/revocation after writes occur; revokes write RPCs and restores read-only `head` while preserving 100% of tasks, receipts, and `ops_events` | **No** (Staging emergency disable only) |
| `docs/sql/phase1c-candidate/99_disposable_ci_baseline_readonly_foundation.sql` | **Synthetic disposable CI baseline ONLY** (`oaktown_disposable_ci`) used by GitHub Actions PostgreSQL 16 verification | **NEVER on Staging or Production** |

---

## 2. Explicit Pre-Phase 1C-B Staging Schema Manifest Gate

Live Staging (`plfzlbuoqqxfckslfrev.supabase.co`, installed migration `20261207193908_v2_staging_readonly_foundation`) has **not** been directly queried via `pg_catalog` in Phase 1C-A or Phase 1C-A.1 because AI Studio and CI have zero database credentials.

Consequently:
- `99_disposable_ci_baseline_readonly_foundation.sql` is explicitly labeled a **synthetic disposable CI baseline** modeling the known read-only foundation — it is **NOT** claimed to be a live Staging dump.
- **Mandatory pre-Phase 1C-B gate:**
  1. Owner runs `00_preflight_readonly_checks.sql` (read-only) in Staging SQL Editor.
  2. Save the sanitized output (table columns, constraints, unique keys, RLS policies, grants, existing `ops_morning_plan` body, and role counts — zero emails, keys, or tenant PII) as the **Staging Schema Manifest**.
  3. Confirm exact Staging table presence/columns for `public.leases`, `public.tenancies`, `public.units(id, property_id)`, `public.renewal_cases`, `public.ops_tasks`, and `public.ops_events` against `01_staging_phase1c_reviewed_execution_candidate.sql`.
  4. Take a Staging database backup / snapshot before executing `01_staging_phase1c_reviewed_execution_candidate.sql`.

---

## 3. Direct Table Write Tradeoff & Hardened Role Permission Matrix

### Why We Did NOT Copy V1's Direct Table `INSERT/UPDATE` Grants
In V1 (`Oaktown-ops@d1c01a3`), `ops_task_update_v1` and `ops_task_set_archived` were declared `SECURITY INVOKER`, which required granting `authenticated` direct `INSERT, UPDATE` privileges on `public.ops_tasks` and `INSERT` on `public.ops_events` (backed by active-Editor RLS policies plus `ops_stamp_event_attribution` and `ops_plan_approval_guard` triggers).

Granting `authenticated` direct table write privileges creates avoidable bypass surfaces for any active Editor JWT calling PostgREST directly:
1. Direct `PATCH /rest/v1/ops_tasks` would bypass `ops_task_update_v1`'s `p_expected_updated_at` microsecond optimistic lock (`40001`), 12-field validation, archived-task edit guard, and `task_updated_from_today` audit journaling.
2. Direct `POST /rest/v1/ops_events` could forge `task_work_recorded` or `task_updated_from_today` audit entries (even though `ops_stamp_event_attribution` forces `actor_id = auth.uid()` and `ops_plan_approval_guard` blocks forged `morning_plan_approved_v1`).

### Hardened Staging Candidate Architecture (Server-Enforced Reviewed-Writes Only)
In `01_staging_phase1c_reviewed_execution_candidate.sql`:
- `public.ops_tasks` and `public.ops_events` are **strictly `SELECT`-only** for `authenticated` (`REVOKE ALL` from `public, anon, authenticated`; `GRANT SELECT` to `authenticated` with active-staff RLS).
- `ops_task_update_v1` and `ops_task_set_archived` follow the same private-schema `SECURITY DEFINER` pattern that V1 already used for `ops_intake_private.run` and `ops_agent_private.morning_plan`, confined inside `ops_task_private` with `SET search_path = ''`, explicit `auth.uid()` + active `staff_memberships` (`role in ('admin','editor')`) verification raising `42501`, and both `ops_stamp_event_attribution` and `ops_plan_approval_guard` retained as defense-in-depth triggers.
- Every direct table `INSERT`/`UPDATE`/`DELETE` attempt on `public.ops_tasks`, `public.ops_events`, `ops_task_private.*`, `ops_intake_private.*`, or `ops_plan_private.*` by `anon`, inactive staff, `viewer`, or even active `editor` is **refused at the PostgreSQL privilege boundary (`42501`)**, as proven by `scripts/verify-sql-disposable.mjs`.

### Role & Object Permission Matrix

| Role / Actor | `ops_tasks` / `ops_events` Direct SELECT | `ops_tasks` / `ops_events` Direct INSERT/UPDATE/DELETE | Private Schemas (`ops_*_private.*`) | `ops_morning_plan('head'/'get'/'list')` | `ops_task_update_v1`, `ops_task_set_archived`, `ops_task_intake`, `ops_morning_plan('prepare'/'review'/'approve'/'pending'/'status')` | OAuth/MCP Agent Actions (`submit`/`configure`/`capabilities`/`consent`) |
|---|---|---|---|---|---|---|
| `anon` / `public` | Denied (`42501`) | Denied (`42501`) | Denied (`42501`) | Denied (`42501`) | Denied (`42501`) | Denied (`42501`) |
| Inactive staff (`is_active = false`) | 0 rows (RLS) | Denied (`42501`) | Denied (`42501`) | Denied (`42501`) | Denied (`42501`) | Denied (`42501`) |
| Active `viewer` (2 existing Staging accounts preserved) | Allowed (active-staff RLS) | Denied (`42501`) | Denied (`42501`) | Allowed | Denied (`42501`) | Denied (`42501`) |
| Active `editor` / `admin` (native session) | Allowed (active-staff RLS) | Denied (`42501`) — must use audited RPCs | Denied directly (`42501`) | Allowed | Allowed (with version/review/audit enforcement) | Denied (`42501`) |

---

## 4. Per-Function V1 (`Oaktown-ops@d1c01a3`) Source & Diff Mapping

No adapted function is falsely labeled "verbatim." Every difference from `Oaktown-ops@d1c01a334e3c0a2b2c272cedc602569ef5002522` is documented below:

| Candidate Object | V1 Source File(s) @ `d1c01a3` | Exact Reconciliation / Intentional Diffs |
|---|---|---|
| `public.ops_task_guard_parent()` + trigger | `supabase/migrations/20261108050604_master_backlog_controlled_import.sql` | Adapted with `set search_path = ''`, prevents self-parent and 2+ level subtask nesting. |
| `public.ops_touch_updated_at()` + trigger | `supabase/schema/ops_workspace_v04.sql` | Uses `clock_timestamp()` so consecutive in-transaction updates advance microsecond `updated_at`. |
| `public.ops_stamp_event_attribution()` + trigger | `supabase/migrations/20261104220620_portfolio_record_links_and_event_attribution.sql` | Exact V1 logic: stamps `actor_id := auth.uid()` and `occurred_at := clock_timestamp()` when `auth.uid() is not null`; raises `42501` if `anon`/`authenticated` has null `auth.uid()`. |
| Composite FKs & `ops_tasks_linked_unit_required` | `supabase/migrations/20261104220620_portfolio_record_links_and_event_attribution.sql` | Added idempotently with `NOT VALID` + `VALIDATE CONSTRAINT` (`unit_property`, `tenancy_unit`, `lease_unit`, `lease_tenancy`, `linked_unit_required`). |
| `ops_task_private.update_v1` + `public.ops_task_update_v1` | `supabase/schema/today_task_editor_v1.sql` + `supabase/migrations/20261104220620_portfolio_record_links_and_event_attribution.sql` | **Reconciled to `20261104220620`:** keeps `due_at` ONLY when `due_text = (old_row.due_at at time zone 'America/New_York')::date::text` (else `null`), clears `tenancy_id` when `unit` OR `lease` changes, clears `assigned_user_id` when `assigned_label` changes, validates `properties`/`units`/`leases`/`renewal_cases`, preserves exact `workflow_key` rules & `intake_details` `"Set by staff in Today"` metadata, returns exact 7-key JSONB. **Intentional security diff:** wrapped in `ops_task_private` `SECURITY DEFINER` so direct `INSERT/UPDATE` on `ops_tasks`/`ops_events` remains revoked from `authenticated`. |
| `ops_task_private.set_archived` + `public.ops_task_set_archived` | `supabase/schema/task_cleanup_v1.sql` | Exact V1 status-preserving archive/restore logic, microsecond `updated_at` check (`40001`), `task_archived`/`task_restored` event, exact 3-key JSONB return. **Intentional security diff:** wrapped in `ops_task_private` `SECURITY DEFINER` so direct table writes stay revoked. |
| `ops_intake_private.{assert, check_fields, run}` + `public.ops_task_intake` | `supabase/schema/task_intake_v1.sql` + `supabase/schema/task_cleanup_v1.sql` + `supabase/migrations/20261123030000_reviewed_activity_performer.sql` | Reconciles all three V1 files in one clean definition: `r.receipt` alias fix & `archived_at` projection from `task_cleanup_v1.sql`, `completed_by` performer validation & archived-task work guard from `20261123030000`, RLS enabled + grants revoked on private tables. **Intentional hardening diffs:** raises `42501` (instead of V1 `22023`) on unauthorized/Viewer role and `40001` (instead of V1 `22023`) on stale `expected_versions` for uniform error handling across all write RPCs. |
| `ops_plan_private.{plan_requests, plan_hash, plan_context, plan_validate, plan_latest, plan_event, guard_plan_approval, morning_plan}` + `public.ops_morning_plan` | `supabase/migrations/20261116012926_morning_plan_review_authorization.sql` | **Native staff-only adaptation:** preserves exact `oaktown.sod-draft.v1`, `oaktown.plan-submission.v1`, `oaktown.plan-review.v1`, `oaktown.plan-approval-receipt.v1`, `oaktown.daily-plan-head.v1` envelopes, `sha256` `plan_hash`, `auth.sessions` binding, 30-min expiry, `NULLS NOT DISTINCT` unique successor index, `pg_advisory_xact_lock`, `plan_validate` microsecond task locks, and `ops_plan_approval_guard` trigger. **Intentionally excluded:** `oaktown_task_agent` role, `auth.oauth_consents`, `ops_agent_private.clients`, `ops_agent_private.plan_consents`, `plan_from_agent`, and `submit`/`configure`/`capabilities`/`consent` actions (explicitly rejected with `42501`). Preserves `head`/`get`/`list` for active `viewer`/`editor`/`admin` while restricting `prepare`/`review`/`approve`/`pending`/`status` to active `admin`/`editor` (`42501` for `viewer`). |

---

## 5. Two-Mode Rollback & Emergency Revocation Plan

1. **Pre-Write Rollback (`02_rollback_pre_writes_restore_stub.sql`):**
   - For reverting immediately after DDL apply if **zero** intake sessions, receipts, plan requests, or Phase 1C audit events exist.
   - Fails closed (`55000`) if any records exist — **never** runs `DROP SCHEMA ... CASCADE` over history.
   - Restores the prior Phase 1B `STABLE` read-only `public.ops_morning_plan(head)` stub while leaving additive nullable columns intact.
2. **Post-Write Emergency Revocation (`03_revoke_post_writes_preserve_history.sql`):**
   - For disabling Phase 1C writes at any time **after** writes have occurred.
   - Revokes `EXECUTE` on `ops_task_update_v1`, `ops_task_set_archived`, `ops_task_intake`, and private write helpers; replaces `public.ops_morning_plan` with a read-only `head`-only wrapper; keeps `ops_tasks` and `ops_events` `SELECT`-only.
   - **Preserves 100%** of tasks, intake receipts, SOD approvals, and `ops_events` audit history.
3. **Client Flag:** Confirm `VITE_SUPABASE_STAGING_WRITE_TEST_ENABLED=false` across all environments.

---

## 6. Automated Disposable PostgreSQL 16+ Verification

All candidate SQL files, security invariants, V1 parity edge cases, and both rollback modes are verified automatically against a real disposable **PostgreSQL 16 (`postgres:16-alpine`)** database (`oaktown_disposable_ci`) in `.github/workflows/ci.yml` via `scripts/verify-sql-disposable.mjs` (zero remote secrets, zero Staging/Production connections, fails closed on any non-disposable DB identity).
