# Oaktown Ops · Phase 1C-A.2 handoff

**Phase 2 claim** — Codex active on `phase2/notices-firm-book` from verified `7e0bac09f73fe32b04392820f5533d9a4054a938`. Next step is V1 notice parity using local fictional tests only.

**2026-12-13 · Codex · claim released for review.** Continued [Draft PR #3](https://github.com/huzshk0707/Ops-2.0/pull/3) on `phase1c/reviewed-execution-foundation` from the verified implementation head below. The latest verified implementation commit is `e2195b2e3997228bcdc82e1ded9c1b4ace5dc2d8`. The PR description records checks on the final documentation head. No merge or deployment.

**Prior handoff** — Review the Phase 1C-A.2 evidence on Draft PR #3. Phase 1C-B requires separate owner approval, refreshed sanitized preflight, a restorable backup, reviewed migration and dedicated Editor provisioning. Preserve both existing Viewers and require Editor and Viewer acceptance before further work. Staging writes remain disabled. No production access, remote DDL, account changes, Brain sync, Phase 2 or PR #2 changes.

## 1. Exact Source Commits Reviewed

| Repository | URL | Verified Ref / Commit SHA | Role & Status |
| --- | --- | --- | --- |
| **Oaktown Ops Unified (`Ops-2.0`)** | `https://github.com/huzshk0707/Ops-2.0` | `main` @ `d38d2662ca610ce2b36615c6157247f1fbf5dbfc` | **Permanent Development Baseline** (Hosted CI run `49059072308` green) |
| **Phase 1C-A Implementation PR #3** | `https://github.com/huzshk0707/Ops-2.0/pull/3` | `phase1c/reviewed-execution-foundation` @ `9525525755db716aaaf4971724de1076ddb6093b` | Input to Phase 1C-A.2 |
| **Builder Prompt Registry (`Ops-2.0` PR #2)** | `https://github.com/huzshk0707/Ops-2.0/pull/2` | `coordination/builder-prompts` @ `c3f4780ccdabc8ccc6e1ee4e42d2024738906dad` | Read-only assignment in `builder-prompts/phase-1c-a2-sql-acceptance.md` |
| **Oaktown Ops V1** | `https://github.com/huzshk0707/Oaktown-ops` | `main` @ `d1c01a334e3c0a2b2c272cedc602569ef5002522` (tag `v0.5.6`, PR #98 merged) | Authoritative V1 SQL & contract reference (read-only, untouched) |
| **Original V2 Prototype (`OAK-OPS-`)** | `https://github.com/huzshk0707/OAK-OPS-` | `main` @ `2adb686eda978e48fb5800ed626662a75cef4678` | Historical Reference Only |
| **Oaktown Brain** | `https://github.com/huzshk0707/Oaktownbrain` | ChatGPT connected GitHub observed `main` @ `7bda9f9e05c7ec6497cdb9f6962b6c8e0d2de842`; **AI Studio Builder: HTTP 404 (no private access)** | Independent Knowledge Source; sync strictly **INACTIVE** |

---

## 2. Phase 1B User-Operated Acceptance (Recorded Separately from Mocked & Disposable-DB Tests)

- **Hosted CI on `Ops-2.0 main` (`d38d266`):** Passed in GitHub Actions (`https://github.com/huzshk0707/Ops-2.0/actions/runs/49059072308`).
- **Live Authenticated Staging Read-Only Verification (Huzy — Active `Viewer`):**
  - Executed via AI Studio preview against pinned Staging host `plfzlbuoqqxfckslfrev.supabase.co`.
  - Verified active staff authentication and read-only snapshot loading: **4 tasks**, **2 properties**, **2 units**, **1 renewal**, **4 events**, and **no approved SOD** for the date checked.
  - **Important Qualification:** Staging currently contains only `20261207193908_v2_staging_readonly_foundation` (whose `ops_morning_plan` function is a read-only `head` stub). Before any Phase 1C-B migration is approved or executed, the live Staging schema must be verified via the **Staging Schema Manifest** preflight queries (`docs/sql/phase1c-candidate/00_preflight_readonly_checks.sql`).

---

## 3. Findings and corrections

- Reproduced the [hosted failure](https://github.com/huzshk0707/Ops-2.0/actions/runs/49070133241/job/150941536425) in real PostgreSQL. A claims row preceded the JSON response. Transaction-local role/claims now emit no extra row. Negative file tests require a genuine script error with the specified SQLSTATE. URL overrides and ambient libpq overrides are excluded.
- Compared the supplied foundation summary with read-only Staging catalog metadata. Replaced synthetic lease and tenancy tables and invented staff fields with the six-table fixture. Keep both task and renewal links null. Preserve existing rows, grants, RLS, indexes and checks. The [source mapping and role matrix](docs/STAGING-PHASE1C-MIGRATION-PROPOSAL.md) describe the native-only adaptations, fixture limits and two rollback modes.
- Bound invoker wrappers to locked private functions, checked active native sessions, and fixed ambiguous intake references. Task verification binds independent event evidence to the actor, version, session and item where applicable. The browser regression traced one Chromium 404 to an implicit favicon request. Explicit empty icon metadata removed it without changing the approved screen or ignoring console errors.
- Disposable tests compare full task/event rows and private history across installation, rollback and revocation. They exercise an unsafe column grant, denied direct writes and forged approvals, a one-microsecond stale version, archived work, expired reviews, changed approval head, post-commit timeout recovery, independent readback and replay.

## 4. Verification

Implementation commit [PR run](https://github.com/huzshk0707/Ops-2.0/actions/runs/49071812623) and [push run](https://github.com/huzshk0707/Ops-2.0/actions/runs/49071809768). Both jobs passed on each run. See the PR description for the complete final-head SQL stage log.

Local checks ran in the working tree with synthetic records and write flags off.

| Command | Result |
|---|---|
| `npm ci --cache /tmp/ops2-npm --no-fund --no-audit` | Dependencies installed from the lockfile |
| `npm run verify:guards` and `npm run lint` | Both passed |
| `npm test` | 48 passed, 0 failed, 0 skipped. Includes mocked transport tests |
| `npm run build` | Passed with non-blocking Vite configuration and size warnings |
| `npm run preview -- --port 4173 --host 127.0.0.1` then `PLAYWRIGHT_EXECUTABLE_PATH=/usr/bin/chromium BASE_URL=http://127.0.0.1:4173 node scripts/verify-browser.mjs` | 1440×900 desktop and 390×844 mobile passed, zero browser errors |
| `PATH="/tmp/ops2bin:$PATH" DISPOSABLE_PG_URL=postgresql://postgres:disposable_ci_password@127.0.0.1:5432/oaktown_disposable_ci node scripts/verify-sql-disposable.mjs` | All 9 stages passed on PostgreSQL 16.16. Local psql shim invoked `docker exec -i ops2-a2 psql` inside an isolated `postgres:16-alpine` container with no network. CI uses psql directly on the disposable service |
| `psql -U postgres -d oaktown_disposable_ci -v ON_ERROR_STOP=1 -f "$PWD/docs/sql/phase1c-candidate/00_preflight_readonly_checks.sql"` | Read-only query file executed locally with an empty migration registry stand-in. No remote migration or live Editor acceptance |

The previous AI Studio handoff is preserved at [9525525](https://github.com/huzshk0707/Ops-2.0/blob/9525525755db716aaaf4971724de1076ddb6093b/HANDOFF.md).
