# ChatGPT handoff · Phase 5 staging package

**Hold installation.** The only target is `plfzlbuoqqxfckslfrev`. Use the Supabase administration connector under separate authorization. This folder contains review artifacts outside the migration directory. Neither a green CI result nor review of this PR gives permission to run them.

## One decision before installation

Huzy can authorize either a private encrypted staging backup with an isolated restore verified against object, ACL and row fingerprints, or explicitly waive recovery **for this exact staging package only**, acknowledging there is no verified restore and revocation only stops access. No paid service or additional hosted project is required by this plan. Without an approved choice and installation scope, stop after read-only review. The waiver for Phase 1C-B did not carry forward. Never post a backup, key, connection string, row, user ID or private catalog output to GitHub or chat.

## What was verified on December 13

The builder used only staging metadata listing tools. The ledger reports `20261207193908_v2_staging_readonly_foundation` and `20261213055130_phase1c_reviewed_execution_staging`. Both are prerequisites. **Do not reinstall either.** The reviewed Phase 1C file has Git blob `d635ef45823beaa3c597356c47227f8c4619b5a7` and SHA-256 `3dc4982e6f1597ca1490821fb572c4a1201a1ff31147cd8830074b314118bd1c`. See the [prior receipt](https://github.com/huzshk0707/Ops-2.0/blob/12f056faaa4597617d1b40f9afb0451ad9ee785e/builder-prompts/phase-1c-b-installation-checkpoint.md).

Six RLS-enabled public tables returned the expected column names and base types. Task and renewal lease_id and tenancy_id each retain an IS NULL check. The table-list row estimates disagree with the historical counts. No actual row loss or account change can be inferred from estimates.

| Public table | Columns | Earlier exact count | Metadata estimate |
|---|---:|---:|---:|
| staff_memberships | 4 | 2 active Viewers | 1 |
| properties | 16 | 2 | 0 |
| units | 12 | 2 | 0 |
| renewal_cases | 26 | 1 | 0 |
| ops_tasks | 24 | 4 | 0 |
| ops_events | 9 | 4 | 0 |

**Missing managed evidence** includes exact counts, role state, hashes, routine bodies, owners, policies and effective grants, auth session contract, default privileges, migrations beyond those reported, locks, API exposure and cache health. No remote SQL ran in this preparation. Obtain the checks below privately. Resolve any discrepancy against the authorized baseline before proceeding. If historical row hashes cannot be recovered, record that limitation and require independent owner reconciliation. A fresh hash alone cannot establish historical integrity.

## Execution instructions for the authorized ChatGPT operator

1. Confirm the approved exact PR #7 head, staging project ID, named scope and recovery record. Use immutable GitHub file bytes at that SHA. Run `node scripts/phase5-packet.mjs` and `sha256sum -c docs/sql/phase5/SHA256SUMS` in the review checkout. The builder pins the [entire 14-entry prior inventory](../phase4-candidate/SHA256SUMS) by hash. Never retype, summarize, normalize line endings, split, or reconstruct the migration from a chat response. If the connector cannot accept the complete verified 56,016-byte file in one call, stop and obtain a separately reviewed delivery method.
2. With read-only preflight authority only, inspect the ledger and run [00_catalog.sql](00_catalog.sql) privately. Confirm exactly two installed versions, the expected active Viewers and counts above, no duplicate task codes, no conflicting objects or unexpected triggers, indexes valid, policies and keys unchanged, and all four validated null-only constraints. Compare function signatures, owner, security mode, fixed path, argument names, result types and body hashes against the accepted baseline. The installer also verifies the combined digest of 19 Phase 1C routines. Confirm native `auth.sessions` id/user_id/not_after/oauth_client_id, trusted postgres owner with row-lock permission, active membership enforcement, immutable receipts and valid audit triggers. No new Editor yet.
3. Review inherited and default grants, including PUBLIC, service and custom roles, security-definer paths and authorized owner. Verify ordinary clients cannot create objects or mutate tables. Verify only intended public API objects are exposed. Check actual Data API settings if `pgrst.db_schemas` is absent. All private schemas must stay excluded. Review leaked-password protection separately with the owner. This package cannot change Auth settings.
4. Before installation, close staff sessions in the app, suspend any scheduled clients and coordinate a private maintenance window with zero in-flight API activity. Do not change accounts. Verify no conflicting locks or concurrent DDL, review fresh fingerprints and keep all application gates off. If quiescence cannot be established, stop. The single-statement boundary below independently prevents visibility of interim grants.
5. **Only after explicit approval**, use one `apply_migration` call with project `plfzlbuoqqxfckslfrev`, name `phase5_reviewed_tools_atomic` and the complete [01_required.sql](01_required.sql). One top-level DO statement executes the six pinned bodies in order inside one transaction. Only their outer BEGIN and COMMIT lines are removed. Internal PL/pgSQL blocks, ACL statements and logic are preserved. The enclosing checks pin the prior state, lock the ten existing operational and ledger tables, compare before/after SHA-256 row images, verify the final boundary and notify PostgREST at commit. One new connector-assigned ledger version is expected. Do not apply the six individual source files or set migration versions manually.
6. On error, timeout, missing receipt or uncertain commit, keep clients stopped. Inspect the actual ledger, current catalog, exact signatures and object set first. Never retry blindly or repair history by hand. A successful call must have exactly one matching new entry. Compare [00_catalog.sql](00_catalog.sql) again under the same timezone and reviewer. Missing fingerprint keys mean empty relations and must stay empty. Verify all new objects below, initial empty tables, unchanged old row digests, four null checks and original RPCs. Retain sanitized receipt, UTC time, version, Git SHA, hashes and review outcome privately. Check gateway schema reload via the approved native read-only build before any write test. A cache notification alone is insufficient.

| Artifact | SHA-256 |
|---|---|
| `00_catalog.sql` | `115a22b0ec100f09077363f1d84833d8e0c7f732bdb171038c7f20c135698780` |
| `01_required.sql` | `22c6f967f2ba05edacbc123ebd0b85e66f3e7a6df9f14ca5bf02a9419ee74775` |
| `02_revoke.sql` | `b16a688d90cc37d7e5a12191c1ccd67c1cea37afdf098d8b563bccf3555a1528` |

## Exact input order and acceptance checks

No intermediate commit is allowed. Inspect each step's resulting objects in the final catalog. The first five paths start at `docs/sql/phase3-candidate/` and the sixth at `docs/sql/phase4-candidate/`.

| Source | SHA-256 | Expected result |
|---|---|---|
| 1 · `20261213090000_directory.sql` | `23317d8e246adf5887ea9105239f38a07a801754fb44e9743cd240261c849511` | Ten private directory tables with RLS, alias/FK indexes, property clock trigger, snapshot read, internal save_property. |
| 2 · `20261213091000_renewals.sql` | `edfab1b62ea58bc9448cac147561aba892ef4ca6e3efeec7fe13c1938d355611` | Internal ops_record_renewal, prior event comparison, case lock and native attribution. |
| 3 · `20261213092000_import.sql` | `720cb3b4b617fce2cb38e6d26ffc368419321e0f5389433d68e635ee051fce9d` | Unique non-null code index, private import ledger, internal preview/save pair. |
| 4 · `20261213092100_bills.sql` | `3529cb7ef7f25bdcba2e9f66177333a0eec9d95e15995397431de3473fb8d504` | Three private reminder tables, snapshot and mutation routines. Only public reminder read and its private invoker dependency retain staff execute. |
| 5 · `20261213092200_references.sql` | `0c55e9e371b22668737a44651ee17bc12cceb98643d6089cfa04eda589ab51f8` | Empty protected reference catalog, staff read projection, no direct client table privilege. |
| 6 · `20261213100000_tools.sql` | `a51a9092913e1987a37ad9c55f8d04606eddba399ae9128c0c0dfedb8cc7a2b5` | Actor/request ledger, ops_tool_review and ops_renewal_history. Revoke four mutation RPCs and both private mutation helpers from clients before commit. |

Expect 16 new RLS tables and 12 routines. No anonymous access. With native Viewer, check `ops_directory_snapshot()`, `ops_renewal_history(uuid,uuid)`, `ops_bill_reminders()` and `ops_lease_references()`. Check that Viewer and inactive sessions cannot save. Only separately authorized native Editor/Admin may exercise `ops_tool_review(text,uuid,jsonb,boolean)` with one approved action and independent readback. Check 42501 or equivalent gateway denial on direct writes. See the [single rehearsal](../../PHASE5-ACCEPTANCE.md). Never run disposable harness SQL against staging.

## Reversal and optional approvals

Stop traffic, close local previews, preserve exact inputs and reconcile outstanding request IDs. After separate reversal approval on a confirmed full installation, use one separately logged migration `phase5_revoke_reviewed_tools` containing [02_revoke.sql](02_revoke.sql). It wraps the four pinned non-destructive revocations in order, tools → operations (references, bills, import) → renewals → directory. Verify all 12 client execute grants are removed, private schemas remain inaccessible, and old Phase 1C access and all history, rows and receipts remain intact. Check REST denial after cache refresh. An inconsistent installation requires a separate incident review. Revocation leaves schema changes, indexes and triggers in place. It cannot restore lost data or be followed by replaying installation.

The optional [Brain inventory](../phase4-candidate/SHA256SUMS) is excluded. Separate future review covers `20261213101000_knowledge.sql` (`efaa3a04027c39ded79a321f9697c58d7344d0875dbb0157637ac9c5cbc67678`), `20261213101100_knowledge_publication.sql` (`652f0f53f7055b072a0c41a74daccc755842e73518b8879cf24db085f22c66af`), and `revoke_knowledge.sql` (`9182b0f5802ddbc75d5a909cec7f164b9b6476586f2653168f00cab6d2c710df`). No cache, publication, consent or read activation is included.
