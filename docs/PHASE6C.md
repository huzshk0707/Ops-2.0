# Financial Schedule and Property Profile

[Phase 6C assignment](https://github.com/huzshk0707/Ops-2.0/blob/9cf02fe2f1ec85cf0613024a91be38d0d7149304/builder-prompts/phase-6c-financial-schedule.md) · [Accepted Phase 6B](https://github.com/huzshk0707/Ops-2.0/pull/11) · [Draft #12](https://github.com/huzshk0707/Ops-2.0/pull/12)

**Synthetic development only.** The app uses the existing fictional directory. Managed access remains locked. Keep the owner workbook and private crosswalks in their authorized location. No workbook belongs in the public app, Git, CI artifacts, chat or Brain.

## Operator workflow

1. Choose **Financial Schedule** from Operations or Ctrl/Cmd+K. Search by address, entity, lender or group. Counts and totals describe the whole approved register while filters narrow the list. Open a property from the table or Portfolio. Return to Focus preserves the task.
2. Check Overview, Lease/Tenant, Maintenance, Finance and Activity. The profile joins existing property and unit IDs to supplied leases, parties, bookings, cases and tasks. Missing maintenance or rent data stays unknown. No status comes from the address or a listing.
3. The synthetic session starts as **Demo viewer**. **Demo reviewer** allows fictional edits and exports. The selector only simulates roles. The browser holds the example register and workbook in memory until reload. It has no access to a real finance service.
4. Under **Finance**, update an obligation or property. Enter a source reference, reason and effective date. Blank fields keep prior facts. Explicitly reverify an unchanged balance if appropriate. Compare the old and new values, dates and every affected property. Approve once. Use Activity to check the revision and receipt. A correction is a new reviewed revision.
5. **Import reviewed Excel** accepts a local synthetic XLSX. Set the effective date first. Compare matched rows. A nine-column source may need explicit property and obligation mapping. Mapping changes reset selections. Resolve duplicate identities, unmatched aliases, notes, formulas, incompatible groups and conflicting entities outside the approval set. Select complete rows, then review and approve. No automatic creation of properties, groups or collateral links.
6. **Export latest Excel** previews all approved obligations. Download the dated, versioned single sheet. The first nine columns preserve the requested order. Additional columns carry stable IDs, grouping, basis, review state, dates and version. Shared continuations carry their IDs. Where a property has multiple obligations its property amounts appear once. Totals and generated section lines remain excluded on reimport.

## Accounting and evidence rules

- V1 owns canonical UUIDs and operational history. TurboTenant supports lease and rent verification. The dated schedule supplies estimates. Lender evidence supports obligation details. REI Hub remains authoritative for actual accounting. Never infer principal, payments made, delinquency or a release from a balance change.
- One facility can secure multiple properties and a property can secure multiple facilities. A credit limit is separate from outstanding debt. Show full facility amounts and any documented allocation separately. Fractional ownership never drives automatic allocation. An unlinked obligation stays visible. A blank or zero balance never certifies free-and-clear.
- Decimal strings and integer cents preserve amounts. Export formulas reference unique rows and include cached totals. Monthly payments include only known monthly amounts on obligations without confirmed payoff. Outstanding includes known balances on those facilities. Unknown or stale evidence triggers review. Never treat a partial total as complete.
- Monthly rent includes active schedule estimates. Valuation totals use gross active and held values only. Annual direct insurance and taxes include annual direct amounts and twelve months of monthly direct amounts. Escrowed and unknown bases are excluded. Review the cell notes before comparing totals.
- Each change records previous and approved values, field date, source, actor, verification time, reason and affected property IDs. Import includes row numbers, source digest and mapping. The preserved bytes retain original cells, formatting, annotations and formulas. The generated export is separate from the archive.
- Input limits are one visible sheet, 4 MB compressed, 16 MB declared expansion, fewer than 256 archive entries, 3,000 rows and 80 columns. Review only trusted synthetic files. Unsupported columns, compound cells, hidden rows and formulas require review. Do not enable private file handling without controlled file validation and storage.

## Private candidates and safeguards

[Schema and scoped lookup](../scripts/phase6c/candidate.sql) · [Transaction and export](../scripts/phase6c/transaction.ts) · [Non-destructive containment](../scripts/phase6c/contain.sql) · [Brain SOP](PHASE6C-BRAIN.md)

The additive candidate starts disabled and empty. It references existing identities and adds isolated finance relations. There is no client grant, new account, public RPC, deployed worker, background sync or automatic installer. A disposable database owner exercises the private contract in CI. That role is unsuitable for a runtime connector. Any managed transport needs separate least-privilege review, trusted session verification, request limits and redacted diagnostics.

- Verify native session, expiry, membership, explicit rights and the full affected group. Portfolio visibility, review, export and single-property assistant access are separate. An editor role alone grants no finance access.
- Serialize changes on the gate row. Verify the version and before-values. Reparse original bytes and verify complete selected rows on the trusted side. A unique digest blocks repeat imports. The same actor and request with the same fingerprint can recover the original revision. A changed payload conflicts. On uncertain outcome reconcile by receipt and reread before another attempt.
- Insert the receipt, original bytes for imports, and append-only snapshots in one transaction. The writer never updates operational records. An independent approved-version export rejects stale previews. The database harness checks receipts and the property projection after commit and forces a failure on the second snapshot to prove atomic rollback.

## Backup, containment and release

Before any separately approved installation, reconcile [Phase 6B evidence](PHASE6B.md), native sessions, ACLs, canonical IDs and schema against the intended environment. Record an encrypted restricted backup of schema, grants, records, journal, existing receipts and archived evidence with checksums and a restore point. Rehearse restoring to an isolated authorized target and compare IDs, record versions, linkage and journal continuity. Keep backup material outside this repository. No real backup was taken during development.

Keep the gate off until an authorized private baseline and crosswalk have been verified. For containment, stop new requests, drain in-flight operations and use the reviewed containment candidate to disable the gate and revoke client access. Preserve all receipts, snapshots, archives and V1 records. Revert the application to the last approved build. Reconcile uncertain requests before any re-enable. Restore a damaged store to an isolated copy, compare against post-backup receipts and obtain approval before recovery. Never drop the schema or restore over live operations as a shortcut.

**One consolidated private acceptance later.** Use the already archived current workbook and prepared crosswalks. Confirm unresolved aliases, parcels, entities, loan groups, allocations, dates and evidence only where needed. Compare the exact sheet layout, totals, formula conventions and current loan statements with the private original. Confirm role grants, isolation, restore and export in the authorized environment. Real workbook parity, baseline import, managed access, Brain publication and cutover each remain separately gated. Secure Records stays optional and locked. Preserve the full lease-export hold.

## REI Hub roadmap

A later authorized monthly reconciliation can match posted bank transactions to lender statements and the register by facility and period. Compare documented principal, interest, escrow and fees with actual postings. Flag duplicates, omissions, wrong allocations and discrepancies. Record reviewer, date and source for each disposition. No API, credential, posting, automatic payment status or synchronization is part of this release.
