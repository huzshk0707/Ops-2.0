# Phase 1C-B — Staging migration installed; live acceptance deferred (2026-12-13)

## Owner decision and verified outcome
Huzy explicitly waived the unverified backup/restore requirement for this small Staging environment and requested deferral of live functional testing until the complete application is ready. This is a waiver, not a completed backup or a successful functional test. The previously green application and disposable PostgreSQL CI remain valid for the reviewed commit. Development may continue; production release remains blocked until later acceptance.

- Target: oaktown-ops-staging, project plfzlbuoqqxfckslfrev. Production was not accessed.
- Exact reviewed implementation PR #3 head 7e0bac09f73fe32b04392820f5533d9a4054a938; SQL Git blob d635ef45823beaa3c597356c47227f8c4619b5a7. Applied unchanged through the connected Supabase migration tool.
- Migration receipt: 20261213055130_phase1c_reviewed_execution_staging, successful; original 20261207193908_v2_staging_readonly_foundation remains recorded.
- Read-only post-install catalog confirmation: public invoker RPCs ops_task_intake, ops_task_update_v1, ops_task_set_archived, ops_morning_plan exist; authenticated execute allowed, anon execute denied. Three private schemas and four expected task/event triggers installed. No direct app-role write grants. Before/after fingerprints identical across staff_memberships, ops_tasks, ops_events, properties, units and renewal_cases. Counts unchanged: 2 staff, 4 tasks, 4 events, 2 properties, 2 units, 1 renewal.
- No Editor account provisioned, existing two Viewers unchanged, no functional RPC calls/write tests executed, no flag activation, deployment, OAuth/MCP changes, Brain sync or production changes. Earlier builder report verified only public and graphql_public are exposed.
- Security advisory reported leaked-password protection disabled. No auth settings changed; revisit before production acceptance.
- No backup or restore rehearsal performed. A tested SQL rollback/revocation plan exists from disposable CI but is not a complete data backup. Record the waiver and deferred live acceptance clearly in implementation handoff and release checklist. Never reapply this migration blindly.

## Deferred acceptance
Retain all Phase 1C-B Editor provisioning and real managed-Supabase read/write acceptance cases from the earlier rollout plan for the consolidated final testing phase. Do not mark them passed. Do not ask Huzy to test each intermediate module. Keep write-test disabled by default and existing Viewer access unchanged. Continue local/synthetic engineering regression checks with CI as normal. Any additional remote migration, write activation, production change or deployment requires separate approval.