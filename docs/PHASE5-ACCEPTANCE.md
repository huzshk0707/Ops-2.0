# Huzy’s consolidated acceptance shift

**Pending.** Do this once, after the [staging packet](sql/phase5/README.md), read-only verification, authorized fictional sources and separate Editor approval. No intermediate operator testing. Development checks are [recorded separately](../HANDOFF.md). Production remains locked.

## Prepare one private workstation

A reviewer first records the exact PR #7 SHA, migration receipt, recovery decision, UTC start and Eastern work date. Keep the two existing Viewers unchanged. Authorize one dedicated fictional Editor, an approved Viewer session and supervised negative tests. Never exchange passwords, tokens, unredacted logs, documents or browser traces. A role denial must be verified through the native session and ordinary REST permissions. Privileged database access cannot prove staff behavior.

Use a private device with Node 22, a clean checkout at the approved SHA, a separate browser profile, no port forwarding, no hosted preview or shared downloads. Run `npm ci` then `npm run verify:guards`. The private launcher uses a temporary build, no env files, loopback only, no cache and the exact staging origin `https://plfzlbuoqqxfckslfrev.supabase.co`. Supply only its public browser key through the workstation secret manager or a non-echoing Bash read. Never use a service key. The key is visible to that local browser. Staff authenticate in the app.

```bash
read -rs -p 'Staging publishable key ' OAKTOWN_STAGING_PUBLIC_KEY
export OAKTOWN_STAGING_PUBLIC_KEY
node --import tsx scripts/private-preview.mjs
```

Visit `http://127.0.0.1:4196`. Select **Staging Read-Only**. The launcher pins Vite mode `private-staging`, Live and Brain off, and write-test false. Check the host and native sign-in. After the read-only gate and **separate approval for Editor testing**, stop with Ctrl+C and run `node --import tsx scripts/private-preview.mjs --approved-editor-test`. This sets `VITE_SUPABASE_STAGING_WRITE_TEST_ENABLED=true` only in that temporary build. Select Staging Write-Test explicitly. No query parameter, demo session or client switch grants a role. Public Pages remains the credential-free demo. Sign out, stop the launcher and `unset OAKTOWN_STAGING_PUBLIC_KEY` at close. Remove any leftover private build folder after an abnormal exit.

### Prerequisites for a meaningful shift

Only under separate fixture approval, privately prepare a uniquely labeled `FICTIONAL-P5-<run>` case, two test units, one verified test contact with an `example.invalid` address, one missing/ambiguous addressee, one current test tenancy/lease, one renewal case, a fictional monthly rule, a restricted blank reference and a reviewed two-row parent/child backlog with unused allowed codes. Retain IDs, versions, hashes and expected counts in a private run sheet. No real records, automatic seeds or checked-in database fixtures. Do not edit pre-existing records to manufacture prerequisites. Missing source means **blocked** for that case. Never substitute demo data as managed evidence. The four null-only task/renewal lease/tenancy links stay null.

## One run sheet · all boxes start pending

For every row record **managed pass**, **failed** or **blocked**, operator, Eastern date, UTC time, build SHA, anonymized case and receipt references, expected versus observed result and private evidence location. Use two isolated browser profiles for competing edits. Stop writes on any wrong host, unknown commit, wrong user, attribution mismatch or data exposure.

| Done | Action during the shift | Evidence required |
|---|---|---|
| ☐ | **Start at 7 PM.** Sign in as Viewer, then the dedicated Editor. Inspect Scan, urgent items, waiting and one focus choice. Check keyboard navigation, 390 px and desktop, low stimulation and refresh. | Only authorized staging data. Anonymous, inactive and Viewer mutations fail. Test scoped direct table mutation denial with the authorized negative harness on fictional data. No fallback on missing endpoints, partial pages or offline state. |
| ☐ | **Capture.** Open Scan → Capture → Review ChatGPT proposals. Use the [manual format](CHATGPT-WORKDAY.md) and one unique reference each for a fictional email requesting a statement, a text requiring Leslie’s decision, and a call confirming a time. Export, clear and import the packet. Cancel once. | No writes on import or cancel. Exact evidence and priorities visible. Search by title, displayed code and ID. An open duplicate is blocked. A completed repeat needs confirmation. A changed proposal cannot inherit a saved label. |
| ☐ | **Review and plan.** Approve each save individually. Review an exact-ID, exact-version next-step change. Recheck unchanged and stale cases. Choose the statement in SOD, review and approve. | Each receipt matches the saved task and attributed event after independent reread. Verify the approved SOD ID against the current head, including competing or expired review rejection. |
| ☐ | **Focus.** Pause for the call, park a next step, switch and resume. Record waiting on Leslie with reason and confirmed follow-up. Review property details, make a reviewed fictional correction and verify the linked unit. | Timing and task preserved. No automatic completion. Exact version advances, directory reread and property audit agree. No contact guessing. |
| ☐ | **Notices.** Choose one unit then a batch. Import fictional charges including a duplicate and an invalid row. Resolve warnings, missing recipient and sender. Preview, download individual PDF, ZIP and PS Form 3877. Print a fictional sample privately. | Correct dates, cents, addresses, legal wording, ledger pagination, eight entries per full landscape sheet, no clipped text. Compare ZIP members. Unverified email unavailable. No sending. Return to the original Focus task. |
| ☐ | **Leases.** Record a Renewal Watch update, review its history, prepare the unsigned five-page renewal, property condition preview, Page 8 and holding-deposit packet. | Verify last-event concurrency, names, exact terms and totals, printed page boundaries, DOCX and packet attachments. Compare to the approved original master privately. Full ten-page export and Page 8 migration stay off. |
| ☐ | **Other work.** Walk through listing, lead and application guides. Review a reminder, ICS and occurrence revision. Preview backlog, cancel, re-preview and explicitly approve once. Check reference library metadata and Drive ACL. | No external action. A reminder is distinct from payment. Read back the revision and journal. Validate parent/child IDs, counts and repeat-safe import. Unauthorized reference access remains denied. |
| ☐ | **Recovery.** Use a second authorized session for one stale save. Simulate an interrupted response on one approved fixture. Check identical receipt lookup, conflicting replay refusal and independent history. Try defer, undo, completion, archive and restore. | Stale changes fail. Resolve uncertainty using original actor, request and payload before another save. No blind retry. Confirm only selected task changed, preserved identity, status and history after restore. |
| ☐ | **Personal EOD and rollover.** Record preparing the statement and preparing an inspection report as Huzy. Record a fictional inspection performed by Leslie separately. Inspect Debrief before and after Eastern midnight and at 5 AM. Reopen the next shift. | Only Huzy’s work appears on the corresponding Eastern date. Verify both dates when the shift crosses midnight. Completed status alone is insufficient. Check next steps, waiting, saved tasks and history after reload. No automatic EOD delivery. |
| ☐ | **Close.** Check draft export and old local draft purge in the private profile. Exercise logout, account switch and expiration while a tool is open. Remove private test downloads per retention rules. | Unsaved managed drafts are memory-only and can be lost. No old user data or stale checklist appears after identity change. No further requests on an expired session. Close write-test and verify read-only default. Preserve labeled audit history. |

## Real-source reconciliation · independent approval required

The public foundation provides task/event and property/unit/renewal structures. Current row contents, real source completeness and production contracts remain unverified. The new catalogs start empty. Use a private immutable mapping register with source owner, approved snapshot hash/date, external stable key, target UUID and exact version, provenance, disposition and independent reviewer. No real-data import is part of testing.

| Data | Requested authority and matching rule |
|---|---|
| Properties, units, aliases, addressees | Portfolio owner verifies the property register and exact unit IDs, mailing lines, approved aliases and dated instructions. An address alone cannot decide identity. |
| Tenancies, leases, parties and contacts | Leasing owner verifies signed records, effective intervals, tenancy and lease IDs, unit ownership, permitted parties, contact consent and explicit verification. Only a unique verified match permits email copying. |
| Renewal cases and references | Leasing reviewer verifies each case ID and prior event, signed source and current master, dates and terms. Document custodian confirms file IDs, page counts, SHA-256 and private Drive ACL. |
| Tasks, SOD, EOD and journals | Operations owner reconciles authorized source IDs, task codes, parent links, assignments, statuses, exact timestamps, actors, performers and request receipts. Preserve history and compare fingerprints. |
| Recurring rules and backlog | Operations owner verifies rule key, period, recipient, source evidence and revision. Confirm backlog batch hash, unique codes, hierarchy and duplicates against existing work. No guessed payments or statuses. |

Quarantine missing, conflicting or ambiguous mappings. Compare counts, exceptions and an independent sample before any release decision. Obtain separate approval for any production read-only inspection, later import and relational-link upgrade. Do not repurpose staging fixtures as real data.
