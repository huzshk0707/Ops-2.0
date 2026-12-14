# Private launch and acceptance

**Status** · Implementation for [draft #13](https://github.com/huzshk0707/Ops-2.0/pull/13). Synthetic development evidence only. The operator controls installation, private data, role assignments and opening. No migration runner, deployment or launch action is attached to this branch.

## Install in order

1. Freeze the reviewed Git commit and verify `sha256sum -c docs/sql/managed/SHA256SUMS`. Use the [catalog, backup and isolated restoration procedure](MANAGED-CONNECTION.md#1-freeze-and-compare). Check source database, session claims, RLS, routine ownership, cross-table keys, API row visibility, V1 clients and current plans. Include the V1 archive, editor, reviewed intake, plan, bill and property functions and their exact argument and return shapes. Require the hardened lease/tenancy unique pair. Check lock time, statement limits and available event capacity **after** the proposed archive. The private snapshot refuses over 5,000 records per collection or 1,000 renewal events. Resolve capacity or schema drift before opening.
2. On an isolated restored copy first, then only with separate installation approval, run each approved SQL file once with stop-on-error. Keep secrets in the operator's secret manager. Begin with [01_native](sql/managed/01_native.sql). Test [native reads](MANAGED-CONNECTION.md#3-native-staff-reads-first) against V1. The normal Pages preview is synthetic. The private server binds only to `127.0.0.1:4198` and requires a local browser. Keep the Live flag off.
3. For finance follow [role provisioning and TLS requirements](MANAGED-CONNECTION.md#4-add-only-approved-capabilities), then [Phase 6C](../scripts/phase6c/candidate.sql) and [02_register](sql/managed/02_register.sql). Both gates stay closed. Install [03_guidance](sql/managed/03_guidance.sql) for approved SOP retrieval. It starts empty. Independently review and publish only the approved staff projections with source path, commit, hash, dates, version and expiry. Revoke superseded or conflicting entries. No automatic Brain sync.
4. Install [04_workday](sql/managed/04_workday.sql) followed immediately by [05_sources](sql/managed/05_sources.sql) with no reviewers. These files depend on each other at runtime. Refresh the PostgREST schema cache using the approved provider procedure. Verify no browser role has direct access to the new tables, internal helper execution or broad role inheritance. The new public RPC checks native authenticated staff, a live session, active membership and individual permissions. Private definer functions bind identity and serialize reviews across native V1 RPCs, append the V1-shaped renewal event under lock and maintain protected evidence. No generic SQL endpoint.
5. **Performer prerequisite** · The last catalog did not establish the later performer guard. Compare the installed validator with [the pinned V1 change](https://github.com/huzshk0707/Oaktown-ops/blob/d1c01a334e3c0a2b2c272cedc602569ef5002522/supabase/migrations/20261123030000_reviewed_activity_performer.sql), SHA-256 `f0b93fa0f648f8b789a91d4697fdbc7ff97ee92bf5a41eb1595f38b2d5986fbc`. This separate V1 change replaces a function definition. It requires its own review and recovery copy. Do not replay it on a changed definition or bypass a failed precondition. Verify the checked validator and exact actor-to-performer mapping privately before assigning a performer. Otherwise leave completion, work recording and personal EOD held.
6. Assign only approved, time-limited permissions, reconcile the private inputs below, then run the single acceptance checklist. Keep task opening and tasks disabled until their respective approvals. Repeat the approved installation steps on the target only after recovery and rehearsal checks. Never copy test users, permissions, fixtures or rehearsal receipts.

## Access and configuration

Use the existing native account UUID and a bounded UTC expiry. A DBA can bind these parameters privately in a transaction, inspect the row, and commit only the reviewed rights. Start new reviewers with the minimum set. An existing grant must be inspected and changed explicitly. No credentials go into the browser bundle.

```sql
insert into ops_managed.reviewers
 (actor,expires,opening,tasks,operations,sources,context_read,context_properties,performer)
values
 ($1::uuid,$2::timestamptz,$3::boolean,$4::boolean,$5::boolean,$6::boolean,
  $7::boolean,$8::uuid[],$9::text);
```

| Permission | Reviewer and intended scope |
|---|---|
| opening | Designated native admin only, briefly for archive or recovery. Remove immediately afterward. |
| tasks | Owner-approved editor/admin after opening. Includes reviewed intake, changes, Focus and SOD. No bulk backlog or deletion. |
| performer | Exact verified staff label for the actor, or SQL NULL. Personal history requires the same actor, label, Eastern day and managed receipt. |
| operations | Editor/admin for existing property fields, renewal progress, reminders and maintenance, listing, lead and application observations. |
| sources | Portfolio-wide private source reconciliation and history. Grant separately from routine operations. |
| context_read | Read one property at a time from the explicit context_properties UUID list. Keep the list empty by default. No financial authorization. |

Only the private process receives `OAKTOWN_NATIVE_PUBLIC_KEY`. Add `OAKTOWN_WORKDAY=approved` for approved private workday sessions. Start with `npm run managed`. The environment switch exposes the UI and transport. The database grant authorizes the RPC independently, so revoke or expire the row to withdraw access. Viewer accounts remain read-only. Use the separate [register credentials and gates](MANAGED-CONNECTION.md#4-add-only-approved-capabilities) only when approved. Never start the launcher with opening credentials.

## Private reconciliation

The operator keeps the original dated TurboTenant exports, original financial workbook, hashes, reconciliation files and coverage report outside the repository. Count every source row once per record type, recording verified, unchanged, excluded and unresolved decisions. Confirm relationships against the current V1 UUIDs before marking a row verified. Never resolve a name collision by title, address spelling or row position alone.

**Operational exports** · Convert the reviewed crosswalk to a JSON array. Open **Private reviews → Reconcile sources**, paste 1–50 rows within the 64 KiB request limit and check the server preview. Approve only if every ready row and its previous facts match the private source. Remove questionable rows and preview again. The following is the field contract.

| Fields | Required interpretation |
|---|---|
| kind, ref | property or unit uses its UUID. lease uses leaseId. tenant uses tenancyId_personId with the literal underscore. room, renewal, signature, rent, rule, deposit, charge, maintenance, listing, lead and application use a stable, opaque source ID per occurrence. ASCII letters, digits, underscore or hyphen, maximum 80. |
| propertyId, unitId, tenancyId, personId, leaseId | Existing UUIDs. Omit unknown optional keys. Supply the unit for unit, room, tenant, lease, signature, rent, rule and deposit. A person must belong to the tenancy. Supply lease for lease/signature, tenancy or lease for money records. Check the whole chain. |
| digest, row, asOf, verified, expected | Lowercase SHA-256 of the original private file, positive physical row, confirmed Eastern YYYY-MM-DD, boolean true after verification, integer 0 for first observation or the current revision for a replacement. Use a distinct digest for revised evidence. |
| facts | Complete replacement facts for this observation. Codes use lowercase letters and underscores for status, category, frequency, priority. Use start, end, due, closed, signed, effective, followUp for dates. Use integer nonnegative amountCents, rentCents or balanceCents. A redacted summary may contain up to 500 characters. No documents or protected personal values. |
| Additional checks | Tenant status is active, past or archived. A dated lease needs start and end. Signature, renewal and workflow records require status. Money records need an amount. Hold uncertain terms, unsupported credits and missing amounts privately for verification. |

The preview reports pending positions and reasons. Preserve the private exception list and original rows. Review again from current versions after any change. The selected set commits atomically. Verify ticket and row coverage with **Source records → current/history**. Imports append private observations linked to existing identities. They cannot create missing people, units or leases, overwrite V1 terms, post charges, publish listings, send communications or adjudicate applications. Use separately approved canonical corrections in V1, refresh and reconcile again. Existing obligations survive task opening. Check the source register and monthly reminders independently of task counts.

**December financial workbook** · Use the [exact mapping, exclusions, opening fingerprint, initialization and verification commands](MANAGED-CONNECTION.md#5-reconcile-and-initialize-once). Account for all physical rows, original workbook bytes, shared facility group IDs, links, property versions, lifecycle/classification, ownership, effective dates, provenance and pending values. Verify totals by unique facility. Resolve partial identity matches separately. Remove initialization rights after independent readback. Use Financial Schedule for later approved edits, reviewed Excel changes and permissioned current-version export.

## One managed acceptance checklist

Run disruptive tests on the isolated rehearsal only. For the authorized cutover, use the same checklist with real approved actions and readbacks. Keep decisions and evidence private.

- [ ] Restore and compare backups, table counts, UUIDs, grants, receipts and V1 functionality. Confirm staff role separation, expiration, sign-out, absence of demo records and denied anonymous, wrong-project and OAuth staff calls.
- [ ] Compare directory, unit, room, tenant statuses, lease dates and signatures, renewal history, maintenance history, deposits and outstanding charges. Reconcile unresolved items. Verify reviewed property, reminder and renewal receipts. Check listings, leads and applications with no external effects.
- [ ] Verify the notice recipient and mailing address manually before unsigned output. Open notices and Firm Book, compare entries, lease preparation and reference documents against approved originals. Verify Drive permissions independently.
- [ ] Confirm financial baseline digest, approved changes, shared-loan totals, history, permissions, XLSX reopening and denied neighboring lookup. Verify SOP dates, allowed property context and denial outside scope. Review redaction before sharing any task titles.
- [ ] Freeze competing task and plan changes. With admin opening permission, use **Private reviews → Preview launch archive**. Compare **every** ID, version, relationship, status, title and due date against V1, and record the old plan ID. Review open obligations and missing evidence independently. Retain the encrypted cutoff report and ticket. If anything changes, cancel and regenerate. No production archive during testing.
- [ ] Only at authorized launch, enter the exact displayed `OPEN <ticket UUID>` and confirm once. The V1 shared board changes for all users. Check the receipt, zero unarchived tasks, empty Focus and no current V2 SOD in a fresh session. Verify old V1 approvals remain historical. Remove opening rights. No automatic task import.
- [ ] After separate task authorization, follow the [ChatGPT setup](CHATGPT-WORKDAY.md) and approve individual proposals. Confirm source, UUID, version, history, rejection and stale/replay handling. Prepare and confirm SOD separately, check order, switch tasks and resume, defer, wait, clear a dependency and record work. Verify completion and personal EOD with another performer's activity excluded. Timers and pause stacks are in memory. Record work before refresh, logout or the 15-minute private snapshot deadline.
- [ ] Obtain one operator sign-off. Keep only approved rights and private credentials. Verify public preview isolation and the continuing V1 fallback. Independent authorization is required for any future deployment or merge.

## Recovery

On timeout, disconnect or failed verification, stop submitting. Retain the ticket. Verify using **Private reviews → Recover a receipt** with the same actor. The launcher confirms a separately retrieved receipt and current readback. A later version can prevent verification. Inspect the protected receipt, native intake session, audit events, current versions and source history before any new review. A missing reply proves nothing about commit. The server rejects expired, cross-session, cancelled and reused confirmations. The ticket lifetime is ten minutes and ends at Eastern midnight.

For a launch reversal, stop other writers, preserve all receipts, reauthorize only the recovery admin and use **Preview launch reversal**. Compare the exact post-archive versions, then enter `RESTORE <ticket UUID>` on approval. A stale row aborts the entire transaction. Verify all original IDs and links, later work, audit events and source obligations. This closes the managed task gate. The opening is one-time. A second launch needs a fresh reviewed plan. Historic approvals are immutable. Reconcile any later approved SOD in V1.

For an access incident contain first, using [90_contain](sql/managed/90_contain.sql) after authorization. This blocks further managed operations including recovery. Preserve evidence and follow the [containment procedure](MANAGED-CONNECTION.md#containment). Reauthorize recovery separately if needed. Use reviewed compensating revisions for facts and finance. Restore a database only after isolated comparison and a separate decision covering subsequent work.
