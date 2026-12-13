# Oaktown Ops — Release Safety, Staging Verification & Rollback Plan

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
