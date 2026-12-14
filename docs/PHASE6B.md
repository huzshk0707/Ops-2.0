# Phase 6B · Reuse V1 in place

**Decision for review** — Keep V1 operational. Live V2 reads and writes remain disabled. The available inventory cannot establish native permissions, source freshness or reviewed write semantics. No installation SQL or new grants are proposed. Secure Records stays locked in managed builds and is optional for launch.

[Assignment](https://github.com/huzshk0707/Ops-2.0/blob/d142f2479a28733d14709123248b21c389f20ff6/builder-prompts/phase-6b-live-data-compatibility.md) · [V1 source](https://github.com/huzshk0707/Oaktown-ops/tree/d1c01a334e3c0a2b2c272cedc602569ef5002522) · [Disposable read adapter](../scripts/phase6b/read.ts) · [Automated checks](../scripts/phase6b/check.ts)

## Compatibility matrix

The inventory confirms native signatures only. The following behavior was checked against pinned source and fictional fixtures. All live V2 operations remain on hold.

| Area | Reusable V1 contract | Boundary before activation |
|---|---|---|
| Property and unit | Read public properties, units, both alias tables and bookings by UUID. `save_property(p_id,p_expected_updated_at,p_data)` checks editor/admin and the original timestamp. Blank tenant preserves the recipient. Addressee edits touch the parent version. | Returned property and addressee lack an independent request ledger. Require a reviewed save, event and reread of both records before any V2 write. Never retry creation on an unknown outcome. |
| Notice recipients | V1 `workspace.js` and migration `20261027074540` use **public.property_addressees**. The adapter omits that table by default. Only the verified fixture path considers a verified entry on a single-unit property. Otherwise V1 suggests names for review from one current tenancy and its linked tenant parties. | Prove the table, access, completeness and verification meaning privately first. Missing or ambiguous names need manual confirmation. No email or phone supplied. A denied read stops the requested snapshot. Preserve manual edits and existing Firm Book review. |
| Notice batches | `save_notice_batch(p_id,p_expected_version,p_title,p_payload)` uses the owner's editor/admin session, an integer version and row policies. V1 returns ID, version, title and time. | Preserve the local draft on conflict. Confirm payload compatibility, independent owner-scoped payload reread and replay handling before cloud save. No automatic sends. |
| Leases and renewals | Join public people, tenancies, tenancy_people and leases by UUID. Keep whole-property renewal cases and unit-only links intact. Read `ops_events` for `renewal_case / renewal_progress_updated` in descending time and ID order. | V1 `renewal-tracking.js` posts an event and checks latest separately. Concurrent updates can race. Require atomic expected-head comparison, actor, request replay, event and history reread. No direct insert. Keep source links, import batches, issues, signatures and rent schedules in place. |
| Lease references | Read staff-visible `lease_reference_documents` metadata only. Validate provider ID, page count and checksum format. Build links only through the existing Drive helper. | No files fetched. A reference proves neither current occupancy nor signature. Full lease export stays held. No Page 8 migration. |
| Bills | Use `ops_bill_reminders()` to project rule and occurrence IDs, dates, status and revisions. Force read-only. `ops_bill_reminder_record(p_rule,p_period,p_action,p_expected_revision,p_note)` records an attestation and returns an occurrence with the last event ID. | Compare revision, actor, event and occurrence via independent approved reads before enabling. Never expose private tables or infer payment from a reminder. |
| Backlog | `ops_master_backlog_import(p_mode,p_manifest,p_preview_token,p_reviewed)` serializes imports, fingerprints manifest and task state, and supports exact reviewed batch replay. | Validate receipt against each task ID, code, parent, status and provenance. Import lock alone cannot exclude unrelated task changes. No replay of source data or blind retry. |
| Tasks | `ops_task_intake(p_action,p_session,p_payload)` uses native review and session/batch receipts. `ops_task_update_v1(p_task,p_expected_updated_at,p_changes)` takes exactly 12 fields. `ops_task_set_archived(p_task,p_expected_updated_at,p_archived)` is reversible. | Preserve timestamp precision, active staff, audit actor, event version and independent row readback. Lease or unit changes can implicitly clear tenancy. Reject relinking tenancy-bound tasks and compare tenancy on edit, archive and restore. Never add tenancy to the 12-field patch or install null-only staging constraints. |
| Work and planning | `ops_morning_plan(action,payload)` distinguishes submission, native review, approval, receipt and approved head. Preserve Eastern work date, ordered versioned tasks, consent and replay. | Inventory ends at `20261122082117` (morning snapshot). The source's later `20261123030000` performer validation is unconfirmed. Hold performer-dependent recording and EOD attribution. Never substitute the recorder for the performer. |

## What must be verified

The [single planner query](../scripts/phase6b/catalog.sql) reads catalog metadata only. It ran only in a disposable database. With separate authorization, compare its private result with the pinned fixture under the same PostgreSQL version and search path. Check columns, constraints including validation state, triggers, role bypass flags, schema usage, table and column grants, RLS policy fingerprints, overloads, owners, definer status, search paths, effective EXECUTE and routine fingerprints including intake. Missing keys, unexpected grants, unvalidated relationships or hash drift require review. A matching fingerprint does not prove real session behavior, authorization hooks or source coverage.

The deployed inventory did not establish `ops_directory_snapshot`, `ops_tool_review`, `ops_renewal_history` or `ops_lease_references`. Keep staging's `ops_directory` and installer separate. If a reviewed wrapper proves necessary, prepare only the affected function in a separate change after exact preconditions are known. Test prior ACLs, race and replay, independent receipt, actor and event readback, failure containment and preservation of existing V1 callers on disposable data first.

## Evidence still needed from the owner

Use the existing private reconciliation first. Request only unresolved evidence.

- [ ] Confirm the as-of date and changed properties, units or leases against the current export. Keep existing UUIDs and historical rows.
- [ ] Confirm uncertain addressees, effective parties and contact verification for the intended use.
- [ ] Resolve conflicting identifiers, duplicate matches and overlapping dates against source references.
- [ ] Supply effective rent changes or signature status and document references only where missing or disputed.

The optional [dry run](PHASE6A.md) can flag conflicts. Counts alone cannot certify freshness. No reimport, database copy or sensitive files in the repository or chat.

## Verification and release order

1. Review the stacked draft. The socket-only harness creates two fresh clusters from pinned schema and synthetic fixtures. The compatibility run excludes post-inventory performer changes. The existing scoped regression run retains its own prerequisites. The read adapter has no browser entry point or credentials. It uses one read-only snapshot, native authenticated role, active membership, session and epoch checks. It rejects more than 5,000 rows per collection or 1,000 renewal events. Larger sets need consistent pagination. A trusted caller would still need to verify actual session validity and detect policy-filtered omissions.
2. Keep the [one private staff acceptance shift](PHASE5-ACCEPTANCE.md), V1 compatibility review and private freshness reconciliation as separate release gates. Compare private catalog evidence before considering a connection. No staging installer, optional Brain package, vault or historical migration belongs on V1.
3. Only with explicit cutover approval, validate a restricted read-only build first. Compare identities, relationships, versions and journal continuity. Authorize each reviewed operation separately after parity and recovery proof. Never dual-write. On drift, disable the new path, retain local drafts and receipts, reconcile uncertain outcomes by ID and continue in V1. Keep all historical rows, permissions and V1 entry points intact.
4. Preserve [native proposal review](CHATGPT-WORKDAY.md). Direct MCP is optional. Keep scoped task OAuth separate from native staff and administration. No connector, Brain publication, managed vault, new authentication service or secret collection is required. Use an independently authorized password manager manually if needed.
