# Phase 5 — Staging backend installed; operational acceptance pending

## Approved installation

Huzy explicitly authorized the six required staging migrations and waived a recoverable staging backup for this exact package. This is not a backup, recovery rehearsal, production authorization, or approval to activate other features.

- Reviewed PR #7 head: fd00a40028e94cfe695678b2da5c2b89293bedb3.
- Development evidence: 174 application tests and 12 scoped MCP tests; both hosted CI runs passed (49110462436, 49110457184).
- Staging project: plfzlbuoqqxfckslfrev (oaktown-ops-staging).
- Installed unchanged: docs/sql/phase5/01_required.sql from the reviewed commit; Git blob 35a9d073d760e6b244f4139da4fa3410f96200e4; independently calculated SHA-256 22c6f967f2ba05edacbc123ebd0b85e66f3e7a6df9f14ca5bf02a9419ee74775.
- Connector returned success. Migration ledger: 20261207193908, 20261213055130, and new version 20261213125211_phase5_reviewed_tools_atomic. Six required migration bodies installed in one transaction, with no intermediate public mutation window.
- Do not replay the installer or run its six source migrations individually. Optional knowledge migrations, V1 Page 8 and Phase 1C are excluded.

## Verified catalog and data preservation

Read-only exact pre-install counts resolved the earlier metadata-estimate discrepancy. Counts and freshly captured SHA-256 row fingerprints for all six existing public tables match before and after installation: 2 active Viewers, 2 properties, 2 units, 1 renewal case, 4 tasks, 4 events. Existing private intake and plan ledgers remain empty. No Editor provisioned. The installer also protects all ten previous tables. Earlier historical row fingerprints were not independently available for reconciliation across the entire prior period; the fresh comparison establishes preservation across this installation.

All 19 prior Phase 1C routine fingerprints match the reviewed baseline (combined digest 0a6fd0be5d6798889751b613f0186b35498d532e7e4932186dc7f092c421cdc1). Verified 26 total relevant tables, all RLS enabled and postgres-owned, no invalid indexes, no anonymous table reads, no direct anonymous/authenticated table mutations, no client access to private schemas, all four existing null-only relationship constraints retained. All 12 expected new routines exist, with anonymous execution denied and only the intended authenticated execute grants. The new catalogs are initially empty. No real records or test fixtures imported. Brain schema absent.

Pre-install checks detected no active API queries, other active client transactions, conflicting relation locks, active Editors/Admins or cron job schema. Earlier Data API exposure evidence was available from Phase 1C-B; current pgrst.db_schemas settings were not visible via SQL. Fresh managed gateway and exposure verification remains pending; database-level grants and private schema restrictions were verified.

## Remaining security and acceptance gates

Current security advisor reports leaked-password protection disabled and four intentionally authenticated SECURITY DEFINER public endpoints (directory snapshot, lease references, renewal history and tool review). Fixed empty search paths and native plan_context checks were verified in all four; tool review additionally contains an Editor role check. The warnings are not evidence of successful managed staff-role testing. Verify actual native REST denials and readbacks before operational release; do not weaken grants. No auth configuration changed. No verified backup exists for this install; atomic failure rollback and history-preserving revocation do not recover lost data.

Next: use the private preview in docs/PHASE5-ACCEPTANCE.md at the accepted PR #7 commit, verify Viewer sign-in and native reads. Obtain separate authorization for a dedicated fictional Editor and approved fictional fixtures, then run one consolidated operator workday and record actual managed pass/fail/blocked evidence. Real-source reconciliation, original lease master and printing remain pending. Brain publication, OAuth/MCP activation, production inspection/import, deployment and merges remain separately gated. Preserve the two existing Viewers, keep public demo credential-free, keep all real writes and integration gates off until separately approved. No production access, account changes, Brain sync or application deployment occurred during installation.
