# Oaktown Ops — Release Safety, Staging Verification & Rollback Plan

## Phase 4/5 review gate

Use [the consolidated rollout proposal](PHASE5-ROLLOUT.md). No production or managed activation is authorized. Actual recovery, cross-version compatibility, live role and source acceptance must be verified; the previous backup waiver was limited to one installation.

## Phase 3 review checklist

- [ ] Independently compare [development evidence](PHASE3-PARITY.md) to V1 and verify private source ownership, confidentiality and approved blank versions. Keep all new writes gated.
- [ ] Before separate managed acceptance review the [candidate preconditions and revocation paths](sql/phase3-candidate/README.md), account isolation, permission loss, competing saves, audit readback, duplicate codes and recovery. Preserve null-only task/renewal links. The previous backup waiver does not prove recoverability.
- [ ] Verify migrated drafts and legacy download/removal on a private device. Managed working drafts are transient. A crash, expiry or reload can lose in-memory work. Downloaded JSON, statement exports and documents can contain sensitive information. Confirm retention, deletion and shared-device policy before use.
- [ ] Verify current leases and parties, attribution, private Drive permissions and print output in consolidated acceptance. Keep full lease export and migration 20261116060547 disabled.
- [ ] To back out this unmerged application change, return to PR #4 at 813ea5f. No remote database rollback is needed. If later approved separately, revoke only the installed candidate entry points and preserve all history. Avoid reopening older persistent draft behavior on a shared machine.

## December 13 staging checkpoint and remaining release gates

The [registry installation receipt](https://github.com/huzshk0707/Ops-2.0/blob/0773f425b2fd67e4d022ed20b09fba6762825a55/builder-prompts/phase-1c-b-installation-checkpoint.md) records `20261213055130_phase1c_reviewed_execution_staging` after foundation `20261207193908`. It identifies blob `d635ef45823beaa3c597356c47227f8c4619b5a7` at PR #3 head `7e0bac0`. Catalog verification preserved the six table fingerprints, two Viewers and all records. Do not reinstall. No remote checks ran as part of Phase 2.

- [x] Owner waived this staging backup requirement. There was **no backup or restore rehearsal**. Disposable SQL rollback tests cover only the tested migration cases.
- [ ] Revisit recovery readiness and leaked-password protection before production acceptance.
- [ ] At consolidated testing only, with separate authorization, provision the dedicated fictional Editor. Test Editor and Viewer permissions, authentication, session changes, protected RPCs, stale and competing updates, receipt recovery and independent readback on managed Staging. Verify task history, SOD approval and personal EOD attribution. Keep both existing Viewers unchanged and restore the default-off write flag after authorized tests.
- [ ] Exercise the Notices directory and approved contact sources, actual print settings, and cross-module Focus return in the complete application. Confirm draft retention and device privacy procedures. Source-dependent acceptance is deferred.

## 1. Zero-Impact Rules During Phases 0–4

- **V1 Production Protection:** `https://huzshk0707.github.io/Oaktown-ops/` and `huzshk0707/Oaktown-ops` remain untouched and fully operational throughout development. Do not alter V1 GitHub Pages, V1 Auth Site URL, V1 OAuth redirect URIs, or production Supabase (`wjdzaexhhjsjtdgxivyw`) data/schema.
- **Live Operations Hard-Lock & CI-Only Workflow:** `LIVE_OPERATIONS_ENABLED` in `src/domain/v1Parity.ts` and `VITE_SUPABASE_LIVE_ENABLED` in `.github/workflows/ci.yml` remain `false` until Phase 5 sign-off. `.github/workflows/ci.yml` on `huzshk0707/Ops-2.0` runs verification only (no automatic deployment).
- **Isolated Staging Verification:**
  - Read-only verification is host-pinned exclusively to the dedicated Oaktown staging Supabase project (`https://plfzlbuoqqxfckslfrev.supabase.co`) with publishable anon key + authorized staff sign-in. Production (`wjdzaexhhjsjtdgxivyw`) and all other hosts are hard-blocked.
  - Never mistake a production database connected in read-only mode for an isolated test database.
  - Staging write verification (Phase 1C+) requires Phase 1B read-only sign-off, fictional records only, reviewed write contracts, and verified rollback/cleanup.
- **No Unapproved Activations:** Do not run pending migration `20261116060547` (Page 8 DB), do not merge/activate Draft PR #97 (Secure Records), do not activate `ops_knowledge_cache` Oaktown Brain sync, and do not modify ChatGPT OAuth clients/token hooks without separate explicit approval.

---

## 2. Phase 5 Cutover Checklist (Required Before Retiring V1)

1. Every working V1 feature is verified in `docs/FEATURE-PARITY-MATRIX.md` with passing tests.
2. V2 Command Deck UX (Boot/Scan/Focus/Debrief, Dual Clocks, Interruption Stack, Park It, Calm/Low-Stim, Full List, SOP Rail) passes zero-regression checks.
3. Fictional fixture document comparisons prove V2 produces equivalent approved outputs for:
   - 7-Day Notice PDF & Batch ZIP
   - USPS PS Form 3877 Firm Book PDF (including PR #98 sender/recipient rules)
   - 5-Page Unsigned Renewal Lease PDF
   - Holding-Deposit DOCX/PDF packet
4. Staff sign-in, active `staff_memberships` RBAC (`admin`/`editor`/`viewer`), RLS isolation, and reviewed writes with microsecond `updated_at` concurrency + receipt readback pass on Staging.
5. ChatGPT OAuth consent page & Site URL compatibility plan is verified without breaking existing credentials.
6. Oaktown Brain read-only sync (if approved) passes security review with zero confidential data exposure.
7. Full fictional workday rehearsal passes end-to-end (morning intake → SOD approval → notice generation → renewal prep → interruption → waiting for Leslie → maintenance follow-up → completion → return to interrupted work → EOD → next-shift resume).
8. Responsive (1440px desktop + 390px mobile), keyboard accessibility, and explicit error/offline states pass.
9. Operator (Huzy) gives explicit written approval to enable Live Operations and promote V2.

---

## 3. Rollback Strategy

Because V1 and V2 share the existing Supabase schema and V1 stays untouched during consolidation:

1. **Immediate UI Rollback (< 2 minutes):** Keep V1's GitHub Pages deployment live (or re-point the primary operator bookmark/URL back to `https://huzshk0707.github.io/Oaktown-ops/`). Because V2 writes strictly through V1's reviewed RPC contracts (`ops_task_intake`, `ops_task_update_v1`, `ops_task_set_archived`, `ops_morning_plan`, `save_property`), all operational records remain 100% compatible with V1.
2. **Disable V2 Live Flag:** Flip `VITE_SUPABASE_LIVE_ENABLED="false"` and redeploy V2 staging preview; V2 immediately returns to Synthetic Demo / Staging Read-Only without touching database rows.
3. **Database Rollback Discipline:** Any future additive migration must ship with a tested counterpart in `supabase/rollback/` (matching V1's established `supabase/rollback/` practice) and pass disposable-database restore verification before production apply.
