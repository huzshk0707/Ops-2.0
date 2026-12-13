# Oaktown Ops — Phase 1B: Foundation Corrections & Staging Read-Only Verification

## Assignment and repository decision

Continue the existing unified application. Do not start a new application, redesign the Command Deck, or create another repository.

The permanent development repository is now https://github.com/huzshk0707/Ops-2.0. The latest reviewed checkpoint is `d5114e1f90972eb367de2ca9d045ec3cf1fd6a45`. Fetch current refs before working. The original V1 at https://github.com/huzshk0707/Oaktown-ops (reviewed `d1c01a334e3c0a2b2c272cedc602569ef5002522`) and original V2 at https://github.com/huzshk0707/OAK-OPS- (reviewed `2adb686eda978e48fb5800ed626662a75cef4678`) are references, not development destinations. Oaktown Brain remains the separate private knowledge repository at https://github.com/huzshk0707/Oaktownbrain.

Preserve the approved V2 Command Deck, navigation, visual design, Boot/Scan/Focus/Debrief flow, low-stimulation mode, timer, interruptions, and Focus-to-tool return behavior. Do not apply proposed terminology changes until Huzy approves them. All future touch-ups belong in the unified app; V1 remains unchanged except separately authorized critical maintenance.

## 1. Reconcile governance and source history

Read AGENTS.md, HANDOFF.md, TASKS.md, docs/MASTER-ROADMAP.md, docs/FEATURE-PARITY-MATRIX.md, docs/ARCHITECTURE.md, docs/INTEGRATION-STATUS.md, docs/DECISION-LOG.md and docs/RELEASE-AND-ROLLBACK.md. Record Ops-2.0 as the sole active development destination, keeping historical V1/V2 references accurate. Replace obsolete instructions to push the new implementation to OAK-OPS-. Record the actual GitHub commit, owner, branch and NEXT STEP. Retain the existing master prompt and roadmap as governing requirements. Use a dedicated phase1/staging-readonly-verification branch and draft PR if supported; if AI Studio cannot create branches or PRs, keep its existing Ops-2.0 connection, report the limitation and provide an export or reviewable checkpoint instead of creating another repository or claiming a PR exists. Do not merge or deploy live without separate approval.

Correct audit language: historical November 22 OAuth client/consent counts, migration status, Edge Function state and ChatGPT Go eligibility are dated findings, not current verified facts. Current account/workspace eligibility and live OAuth state are unverified until separately checked. Do not recreate tokens, enable OAuth, change redirect URLs or modify production Auth. Distinguish administrative Supabase connector, dedicated scoped Oaktown MCP and staff browser sessions.

## 2. Correct source-to-database mapping and contract parity

Review the actual V1 `ops-task-reader.js`, `reviewed-write-model.js`, `task-intake-model.js`, `task-edit-model.js`, `focus-actions-model.js`, `morning-model.js`, `plan-review-api.js`, `eod-model.js` and matching SQL/RPC definitions and tests. Compare with unified `src/domain/v1Contracts.ts`, `src/domain/v1Parity.ts`, `src/domain/opsEngine.ts`, `src/services/supabaseClient.ts`, `src/services/supabaseMappers.ts`, `src/types/ops.ts` and `src/App.tsx`.

Specific review findings to resolve:

- The `fetchAllTasks` SELECT omits `task_code`, although the mapper reads it and otherwise generates a display fallback. Include the actual field when supported; distinguish a missing code from a real business code. Preserve exact UUIDs and version timestamps. Do not invent identifiers.
- V1's SELECT also includes `parent_task_id` and `assigned_user_id`. Preserve these and other relational/source fields required for actual V1 workflows. Do not discard original statuses, priority, dependency text or workflow keys through lossy display mappings. Do not treat an unknown status as pending or an unknown priority as normal without an explicit, documented safe representation. Preserve raw values separately where needed.
- Verify the mapper's suggested SOP identifiers are clearly synthetic or unverified, never authoritative Brain workflow IDs. Do not claim Brain guidance has been retrieved until source-backed retrieval is authorized and verified.
- Check exact due/follow-up date and time semantics, Eastern business date/DST, waiting and blocked categories, performer attribution, task code, archive status, parent links, and microsecond versions. Test absent/unknown versus explicitly blank values.
- Compare the full V1 RPC parameter envelopes, action names, status/priority enums, error codes, review and receipt schemas, exact changed-field validation, idempotency/replay behavior and independent readback requirements. The pure TypeScript state machine is not proof of server-side idempotency. Document any differences, including validation that is more restrictive than V1 or loses valid data. Correct the pure adapters before any future write wiring. Preserve pending/unknown outcomes; prevent retries of altered payloads and ambiguous success claims.
- Reconcile Morning/Focus ordering, dependency-first partitioning, deduplication and EOD attribution using identical fictional fixtures on V1 and unified models. No new task store or competing dashboard.

## 3. Prove staging is read-only and correctly isolated

Only the expected staging project `plfzlbuoqqxfckslfrev` is a candidate for this check. Production project `wjdzaexhhjsjtdgxivyw` remains untouched. Verify the exact HTTPS host and project identity; fail closed if configuration points to production, an unexpected host or an unverified environment. Do not accept a generic Supabase URL as sufficient isolation. Use the authorized staging publishable/anon key and staff sign-in via the application or secure environment configuration; never ask for passwords or tokens in chat or store them in Git, logs, build artifacts, or browser storage. No service-role key in the browser. Do not create new credentials or staff memberships without separate approval.

Maintain `synthetic_demo`, `staging_readonly` and hard-disabled `live_operations`. Preserve zero-fallback behavior. Review network guard so only authorized authentication requests, approved read requests and the exact read-only `ops_morning_plan` head RPC action are allowed; a POST allowlist must validate its body/action, not only its path. Test denial of all operational write routes, unsafe RPC actions, production hosts and anonymous access. No operational writes, including fictional inserts, during Phase 1B. Auth sign-in/sign-out for existing staff is permitted only on the verified staging environment.

Verify actual authorized staff session, membership and role, then read tasks, properties, units, renewal cases, audit events and approved SOD head. Compare selections against actual installed schema and expected access. Check role/permission denial, invalid/expired session, logout, stale in-flight response after logout/mode switch, network failures and refresh. Staging results must never leak into the demo, persistent browser storage, telemetry or screenshots. Clear stale data on permission loss or sign-out.

Fix pagination and completeness: the task reader currently caps results at ten pages; other read collections use fixed limits. Check server caps, cursor progression, stable IDs and any partial response. Retrieve complete relevant collections with bounded, explicit pagination or visibly mark incomplete results; never silently call a truncated snapshot complete. A legitimate empty set differs from an unavailable or permission-denied collection. An empty SOD head differs from an unverified or failed RPC. Show those states accurately without inventing records.

If actual staging credentials are unavailable, complete code and mocked verification, show the exact user-operated sign-in procedure and stop at that gate. Do not claim authenticated staging success from mocks, UI screenshots, a detected endpoint or administrative SQL. If RLS returns 401/403, report the endpoint and sanitized error classification; do not weaken RLS to bypass it. No migrations, data seeding, schema edits, production requests or privilege changes in this assignment.

## 4. Restore reproducible tests and CI

Ops-2.0 currently lacks the original V2 GitHub Actions workflow and a committed package lock in the reviewed tree. Add reproducible dependency installation with the supported runtime and a lockfile; reconcile dependencies with the original V2 known-good versions rather than blindly changing them. Restore a CI-only workflow for lint, unit tests, build and focused browser regression checks. Do not restore auto-deployment until its target, base path and safety gates have been separately reviewed. Do not publish secrets or real staff data in CI artifacts.

Add regression tests for task codes, parent and assignment IDs, unknown status/priority/dependency values, RPC body allowlist, host allowlist, pagination/caps, microsecond stale versions, no demo leakage, logout/session expiry, failed/empty SOD distinctions, V1 parity and Focus-to-tool behavior. Include repeatable browser test source for previously reported checks, using fictional records. Verify desktop and mobile layouts, keyboard and reduced-motion behavior. Report exact commands, counts, failures and the tested commit; distinguish local checks, hosted CI, mocked tests and actual authenticated staging evidence.

## 5. Brain and terminology boundaries

ChatGPT's connected GitHub account has authorized read access to the private Brain repository (observed main `7bda9f9e05c7ec6497cdb9f6962b6c8e0d2de842`). The AI Studio builder does not. Record this distinction and keep synchronization inactive. We will supply approved source-backed workflow requirements through the coordinator when needed. Do not make Brain public, copy its contents into a public repo, expose a private token, or fabricate its SOPs. Terminology is not a blocker to read-only staging: retain current UI labels until Huzy reviews the proposed changes.

## 6. Exit criteria and checkpoint

Finish only Phase 1B. Do not wire remote writes or start Notices yet. If authenticated staging is unavailable, mark Phase 1B code-ready but live verification pending, with a precise blocker and a short acceptance checklist for Huzy.

At handoff provide:

1. Actual repository, branch, exact commit, draft PR or export/checkpoint link, and changed files.
2. Findings corrected and remaining V1 parity differences, with source references and tests.
3. Staging host verification, sanitized endpoint-by-endpoint evidence, staff role check, complete/partial/empty/unavailable distinctions, and no-write proof. Identify which checks were real versus mocked.
4. Reproducible lint, unit, build, browser and hosted CI results, including failures or unavailable checks.
5. Screenshots from fictional data only showing preserved Command Deck and staging diagnostic states.
6. Updated HANDOFF.md, TASKS.md, parity matrix, integration status and decision log; clear NEXT STEP and remaining blockers.
7. Explicit confirmation of whether any production, schema, Auth/OAuth, data, Brain sync, V1 deployment or credential changes occurred. The expected answer is none.

The next phase, subject to successful Phase 1B review and separate authorization, is Phase 1C: connect the existing reviewed V1 write RPCs in an independently verified isolated test environment using fictional data, exact reviews, concurrency protection and independent readback. Phase 2 will migrate Notices and Firm Book after that acceptance. No production cutover is authorized.
