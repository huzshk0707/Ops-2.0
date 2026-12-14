# Huzy’s consolidated acceptance shift

**Pending managed acceptance.** The [connected workday assignment](https://github.com/huzshk0707/Ops-2.0/blob/e5af3c41cba5a4279dc96cb53efe13ed06272767/builder-prompts/phase-5-connected-workday.md) records the installed backend, fictional Editor and fixtures, two existing Viewers and six generation 1 guidance projections. Use the existing records. Skip installation and seeding. Guidance approval expires January 12, 2027. Verify the current approval at the time of the shift.

## Private access for the single shift

Use an access-controlled browser profile and Node 22 on the same private host. Record the reviewed commit, operator, receipt references, UTC start and Eastern date privately. Keep the loopback port private. Disable forwarding and sharing. The staging origin is `https://plfzlbuoqqxfckslfrev.supabase.co`. Use a clean checkout of the reviewed branch with `npm ci` and `npm run verify:guards`.

Supply only that project's existing `sb_publishable_` key through the private environment as `OAKTOWN_STAGING_PUBLIC_KEY`. A Bash alternative uses a hidden input in a subshell.

```bash
(
  read -rs -p 'Staging publishable key ' OAKTOWN_STAGING_PUBLIC_KEY
  export OAKTOWN_STAGING_PUBLIC_KEY
  node --import tsx scripts/private-preview.mjs
)
```

Open `http://127.0.0.1:4196/` in that browser. The launcher injects the key into the uncached loopback response. Staff authenticate in the native read-only gate. The approved guidance read uses the current staff session. Automatic sync and Live remain disabled.

For the separately approved fictional Editor exercise, use `node --import tsx scripts/private-preview.mjs --approved-editor-test` in the same launch recipe. With that approval the entire shift can use this one launch. It still starts in read-only mode. After the Viewer checks, sign out, choose **Switch mode → Staging Write-Test**, and sign in as the dedicated Editor. Use only the prepared fictional cases. Preserve open work before switching sessions. Park It notes stay in memory until reload, mode change or sign-out. Keep verified operational updates in the reviewed task history.

Keep private evidence outside Git. A missing fixture or expired approval blocks its case. Never replace it with a demo record. Preserve the four null-only lease and tenancy links. At close sign out and stop the launcher with Ctrl+C. The temporary build is removed on normal shutdown.

## One run sheet · all boxes start pending

For every row record **managed pass**, **failed** or **blocked**, operator, Eastern date, UTC time, build SHA, anonymized case and receipt references, expected versus observed result and private evidence location. Use two isolated browser profiles for competing edits. Stop writes on any wrong host, unknown commit, wrong user, attribution mismatch or data exposure.

| Done | Action during the shift | Evidence required |
|---|---|---|
| ☐ | **Start at 7 PM.** Sign in as Viewer, then the dedicated Editor. Inspect Scan, urgent items, waiting and one focus choice. Check keyboard navigation, 390 px and desktop, low stimulation and refresh. | Only authorized staging data. Anonymous, inactive and Viewer mutations fail. Test scoped direct table mutation denial with the authorized negative harness on fictional data. No fallback on missing endpoints, partial pages or offline state. |
| ☐ | **Guidance.** Open Portfolio → Oaktown Brain SOP → Guidance for. Compare all six approved projections to the private review list. Recheck the matching guidance in Focus and the linked tool. | Verify scope, version, source, steps, exceptions, open questions and checkpoints. Verify missing or ambiguous guidance stays unavailable. Confirm sign-out clears checks. Keep private content out of shared logs. |
| ☐ | **Capture.** Open Scan → Capture → Review ChatGPT proposals → Copy ChatGPT workday prompt. Use the [handoff](CHATGPT-WORKDAY.md) and one unique reference each for a fictional email requesting a statement, a text requiring Leslie’s decision, and a call confirming a time. Export, clear and import the packet. Cancel once. Check a forwarded duplicate and payment received without deposit evidence. | Retain unresolved items for manual review. Confirm the duplicate and inferred deposit are excluded. No writes on import or cancel. Exact evidence and priorities visible. Search by title, displayed code and ID. An open duplicate is blocked. A completed repeat needs confirmation. A changed proposal cannot inherit a saved label. |
| ☐ | **Review and plan.** Approve each save individually. Review an exact-ID, exact-version next-step change. Recheck unchanged and stale cases. Choose the statement in SOD, review and approve. | Each receipt matches the saved task and attributed event after independent reread. Verify the approved SOD ID against the current head, including competing or expired review rejection. |
| ☐ | **Focus.** Pause for the call, park a next step, switch and resume. Record waiting on Leslie with reason and confirmed follow-up. Review property details, make a reviewed fictional correction and verify the linked unit. | Timing and task preserved. No automatic completion. Exact version advances, directory reread and property audit agree. No contact guessing. |
| ☐ | **Notices.** Choose one unit then a batch. Import fictional charges including a duplicate and an invalid row. Resolve warnings, missing recipient and sender. Preview, download individual PDF, ZIP and PS Form 3877. Print a fictional sample privately. | Correct dates, cents, addresses, legal wording, ledger pagination, eight entries per full landscape sheet, no clipped text. Compare ZIP members. Unverified email unavailable. No sending. Return to the original Focus task. |
| ☐ | **Leases.** Record a Renewal Watch update, review its history, prepare the unsigned five-page renewal, property condition preview, Page 8 and holding-deposit packet. | Verify last-event concurrency, names, exact terms and totals, printed page boundaries, DOCX and packet attachments. Compare to the approved original master privately. Full ten-page export and Page 8 migration stay off. |
| ☐ | **Other work.** Walk through listing, lead and application guides. Review a reminder, ICS and occurrence revision. Preview backlog, cancel, re-preview and explicitly approve once. Check reference library metadata and Drive ACL. | No external action. A reminder is distinct from payment. Read back the revision and journal. Validate parent/child IDs, counts and repeat-safe import. Unauthorized reference access remains denied. |
| ☐ | **Recovery.** Use a second authorized session for one stale save. Simulate an interrupted response on one approved fixture. Check identical receipt lookup, conflicting replay refusal and independent history. Try defer, undo, completion, archive and restore. | Stale changes fail. Resolve uncertainty using original actor, request and payload before another save. No blind retry. Confirm only selected task changed, preserved identity, status and history after restore. |
| ☐ | **Personal EOD and rollover.** Record preparing the statement and preparing an inspection report as Huzy. Record a fictional inspection performed by Leslie separately. Inspect Debrief before and after Eastern midnight and at 5 AM. Reopen the next shift. | Only Huzy’s work appears on the corresponding Eastern date. Verify both dates when the shift crosses midnight. Completed status alone is insufficient. Check next steps, waiting, saved tasks and history after reload. No automatic EOD delivery. |
| ☐ | **Reconciliation.** In Portfolio → Reconcile sources compare the clean and conflict examples. Review counts, exact versions, fingerprints, contact restrictions, invalid cents and dependent rows. Acknowledge one snapshot and switch examples. | Clean run has 18 matches and two candidates. Exceptions remain quarantined. Acknowledgement resets and there are zero writes. Never supply a real export. |
| ☐ | **Secure Records.** Confirm the private build stays locked. In the [isolated fictional exercise](PHASE6A.md#isolated-exercise-and-recovery) use the creator window to create. Search again and attempt self-verification. In the reviewer window refresh, verify independently, then refresh the creator, choose property access, reveal and return to Focus. Rotate, reverify and revoke. Close both windows. | Deny self-verification. No reveal until verified. Check masking after ten seconds, blur and navigation. Old version and revoked access fail. Check the same revision’s automated role, grant, MFA, expiry, tamper, denial, concurrency and restore evidence. Keep managed vault access off pending independent custody, authorized session and isolated recovery tests. No captures or values in reports. |
| ☐ | **Close.** Check draft export and old local draft purge in the private profile. Exercise logout, account switch and expiration while a tool is open. Remove private test downloads per retention rules. | Unsaved managed drafts are memory-only and can be lost. No old user data or stale checklist appears after identity change. No further requests on an expired session. Close write-test and verify read-only default. Preserve labeled audit history. |

## Real-source reconciliation · independent approval required

The public foundation provides task/event and property/unit/renewal structures. Current row contents, real source completeness and production contracts remain unverified. The prepared staging fixtures are for acceptance only. Use a private immutable mapping register with source owner, approved snapshot hash/date, external stable key, target UUID and exact version, provenance, disposition and independent reviewer. No real-data import is part of testing.

| Data | Requested authority and matching rule |
|---|---|
| Properties, units, aliases, addressees | Portfolio owner verifies the property register and exact unit IDs, mailing lines, approved aliases and dated instructions. An address alone cannot decide identity. |
| Tenancies, leases, parties and contacts | Leasing owner verifies signed records, effective intervals, tenancy and lease IDs, unit ownership, permitted parties, contact consent and explicit verification. Only a unique verified match permits email copying. |
| Renewal cases and references | Leasing reviewer verifies each case ID and prior event, signed source and current master, dates and terms. Document custodian confirms file IDs, page counts, SHA-256 and private Drive ACL. |
| Tasks, SOD, EOD and journals | Operations owner reconciles authorized source IDs, task codes, parent links, assignments, statuses, exact timestamps, actors, performers and request receipts. Preserve history and compare fingerprints. |
| Recurring rules and backlog | Operations owner verifies rule key, period, recipient, source evidence and revision. Confirm backlog batch hash, unique codes, hierarchy and duplicates against existing work. No guessed payments or statuses. |

Quarantine missing, conflicting or ambiguous mappings. Compare counts, exceptions and an independent sample before any release decision. Obtain separate approval for any production read-only inspection, later import and relational-link upgrade. Do not repurpose staging fixtures as real data.
