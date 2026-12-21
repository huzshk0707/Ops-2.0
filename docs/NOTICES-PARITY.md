# Phase 2 · Notices and USPS Firm Book

[Draft PR #4](https://github.com/huzshk0707/Ops-2.0/pull/4) extends [the approved PR #3 baseline](https://github.com/huzshk0707/Ops-2.0/tree/7e0bac09f73fe32b04392820f5533d9a4054a938). All checks below used fictional records. Managed Staging, physical printing, operational acceptance and release remain pending.

## What the operator sees

| Select or import | Edit and resolve warnings | Review and download |
|---|---|---|
| [Choose units](design-review/phase2/select-units.png) | [Review a draft](design-review/phase2/edit-draft.png) | [Seven-day notice](design-review/phase2/letter-review.png) · [Firm Book](design-review/phase2/firm-book.png) |
| Mobile | [Edit details](design-review/phase2/mobile-edit.png) | [Correct a mailing entry](design-review/phase2/mobile-firm.png) |

The existing Notices module opens from the Command Deck or a linked task. Return to Focus preserves the active task. Downloading, printing or copying leaves task state unchanged. Staff must verify identity, address, amounts, wording and delivery. The tool cannot send mail, submit filings or certify USPS acceptance.

## Capability audit

V1 paths refer to [Oaktown-ops v0.5.6](https://github.com/huzshk0707/Oaktown-ops/tree/d1c01a334e3c0a2b2c272cedc602569ef5002522) including [merged PR #98](https://github.com/huzshk0707/Oaktown-ops/pull/98). V2 paths below start at `src/notices/` unless qualified. Test results describe the recorded cases only.

| Capability | V1 source | V2 implementation | Evidence and boundaries |
|---|---|---|---|
| Open from Focus, resume | `workspace.js`, `notice-workflow.js/.css` | `src/components/LinkedModuleShell.tsx`, `NoticeStudio.tsx`, `studio.css` | Both browser sizes return to the original task. The shell retains navigation and low-stimulation settings. |
| Search and select a unit | `notice-picker.js/.css`, `workspace.js` | `UnitPicker.tsx`, `directory.ts` | Address, unit and alias search tested on fictional data. Incomplete snapshots suppress selection. Manual drafting remains available. |
| Individual, ordered bulk and ambiguous input | `notice-bulk-model.js`, `notice-picker.js` | `v1/notice-bulk-model.js`, `UnitPicker.tsx`, `directory.ts` | Tests cover ambiguous matches, duplicate units, order and preserving corrected fields on reselection. |
| Exact recipient, address and source | `notice-recipient.js`, `workspace.js`, `generator.html` | `v1/notice-recipient.js`, `directory.ts`, `Editor.tsx` | Single-unit property addressee or eligible tenancy when available. Missing data requires manual verification. Tests cover unresolved names and legacy property references. |
| Charges, dates and readiness | `generator.html`, `notice-readiness.css`, `model.js` | `Editor.tsx`, `batch.ts`, `v1/model.js` | Entries use integer cents. Field-level errors cover impossible dates, invalid balances, paid rows with a balance and missing fields. Review blocks invalid notice exports. |
| CSV file or paste | `notice-statement.js`, `generator.html` | `v1/notice-statement.js`, `Editor.tsx`, `batch.ts` | Lease/address matching, invalid input, repeated rows, grouped rent and late fees, retained totals and explicit review. No invented charges. Changing target invalidates the review. |
| Draft operations, saved addresses and JSON | `generator.html` workspace validation | `v1/batch.js`, `NoticeStudio.tsx`, `batch.ts` | Add, duplicate, edit, remove, clear, reload, validate and replace with confirmation. Round trip retains IDs, linked source, sender and optional court metadata. Court workflows are separate. |
| Seven-day letter and ledger | `generator.html` page templates and print styles | `Review.tsx`, `public/notices/render.js` and `pages.css` | Preview, fit or actual size, overflow check, manual confirmation, print and PDF. First and continuation pages matched the V1 fixture. |
| USPS PS Form 3877 | `generator.html` sender and recipient corrections, embedded form and PDF loop | `Review.tsx`, `batch.ts`, `public/notices/render.js` and `form-3877.png` | Correct missing entries inline. Explicit sender takes precedence over the owner name before “dba”. Review the three exact mailing lines. No extra “& All Occupants” on the form. Firm Book checks mailing fields independently of charges. |
| Property PDF, ZIP, mailing CSV | `generator.html`, `vendor/` | `Review.tsx`, `NoticeStudio.tsx`, `public/notices/render.js` | Download checks cover filenames, duplicate suffixes, contents, geometry, page order and draft mailing CSV. |
| Message and email copy | `generator.html`, `notice-contact.js` | `Review.tsx`, `directory.ts`, `v1/notice-contact.js` | Verified message and exact matched contact via browser clipboard. Unavailable or ambiguous contacts do not yield a guessed address. |

## Source and asset provenance

The active [V1 generator](https://github.com/huzshk0707/Oaktown-ops/blob/d1c01a334e3c0a2b2c272cedc602569ef5002522/generator.html) is the document reference. Its Git blob is `8f745f4e1ca11c2ab63e4c31fed074d9bedd84b1`. The earlier `app.js` worksheet did not supply the approved template. The standalone renderer uses the generator’s notice pages, charge table, recipient mapping, Firm Book layout, tenant message and canvas PDF logic. Its own `renderer.html` isolates the original page styles from V2. The cleaned form image was decoded from `FIRM_BACKGROUND_DATA`. The libraries and licenses live under `public/notices/vendor/`. Document generation requires no CDN.

| File | SHA-256 |
|---|---|
| V1 `generator.html` | `760823d4d602e0e79a833eee423b51be825acf43872ef2b0885750104a414824` |
| `form-3877.png` | `799cd6f6441d79aa3e5240bacb136080832fb73b301799c209062dd95d5a7d70` |
| `html2canvas-1.4.1.min.js` | `e87e550794322e574a1fda0c1549a3c70dae5a93d9113417a429016838eab8cb` |
| `jspdf-2.5.1.umd.min.js` | `98ccf17aa10c20bb1301762618fcc9b6ab3a4e7f26b6071d64d0b41154df3875` |
| `jszip-3.10.1.min.js` | `acc7e41455a80765b5fd9c7ee1b8078a6d160bbbca455aeae854de65c947d59e` |

## Executable evidence

[Browser comparison](../scripts/verify-notices.mjs) verifies pinned source hashes before running the V1 generator and built V2 in Chromium with the same fictional batch. The browser uses local resources. CI downloads the pinned public reference files at test time. For offline comparison set `NOTICE_V1_DIR` to a local archive of that commit. See [handoff](../HANDOFF.md) for commands and CI.

| Check | Result |
|---|---|
| Single property | `101 Fictional Way.pdf` matched. 19 charges totaling $1,904.75. Same date, recipient, ledger text and six columns. Three 612 × 792 pt pages with 1, 17 and 1 rows. |
| Firm Book | Nine recipients across two 792 × 612 pt sheets, 8 then 1. Sender override, fallback, exact mailing fields and file name matched. Separate browser flow corrected missing recipient and sender before download. |
| ZIP | Same archive name and nine ordered PDF filenames including `101 Fictional Way (2).pdf`. All 11 enclosed pages matched. |
| Text and images | Compared DOM text, `pdfinfo` geometry, `pdftotext` output and SHA-256 of every page rendered by `pdftoppm` at 96 dpi. Image-based PDFs can have empty native text. Tesseract also produced matching nonempty text on all five standalone pages. PDF metadata and ZIP timestamps can vary. |

### Local comparison log

```text
Passed desktop/mobile search, ordered bulk resolution, guarded CSV, drafts, JSON, copy, missing recipients and corrected Firm Book download.
V1/V2 notice markup, three pages, recipient, balance, date and six ledger columns match.
new.pdf page 1 612 x 792 render 4c55bf86d1fa222daeb8270188b262ec392201ddf033dd6e7c57bdd96223f857 OCR chars 1208
new.pdf page 2 612 x 792 render 880258e4a28821c9ae50c95b2caf29ad650c4b7c0f84cf91fb093e46b30745a0 OCR chars 43
new.pdf page 3 612 x 792 render 55c839e880a9c94f7430b57770efe419e09282fd2daac2c1b27ac8cb4e206b11 OCR chars 40
new-firm.pdf page 1 792 x 612 render c3321c170796348a8ab3c4a2db0db0787694638ac8290596540de5d83d69bfee OCR chars 1419
new-firm.pdf page 2 792 x 612 render 9eab3022be9c8f15fe57348f4db9f52eb8119a59fec144b9b7b2977df4407ac1 OCR chars 836
Both ZIPs contain the same 9 property filenames and 11 rendered pages.
```

### Remaining files and test sources

- `src/App.tsx` supplies the existing read-only snapshot and profile key. `src/services/demoData.ts` uses the approved seven-day label. `src/components/RoadmapView.tsx` and `src/services/parityAudit.ts` update the in-app checkpoints.
- `scripts/notice-tests/notice-{bulk-model,contact,recipient,statement}.test.cjs` adapt the matching V1 tests. `src/notices/batch.test.ts` covers the V2 boundary. Browser coverage draws on V1 `tests/notice-workflow.e2e.spec.cjs`, `tests/notice-readiness.e2e.spec.cjs`, `tests/downloads.e2e.spec.cjs` and `tests/generator-integration.test.cjs`.
- `package.json`, `.github/workflows/ci.yml` and `.gitattributes` cover execution and vendor asset integrity. [All changed files](https://github.com/huzshk0707/Ops-2.0/pull/4/files) include the roadmap, release gates, staging receipt references, handoff and fictional screenshots.

## Data and acceptance limits

The six-table staging snapshot supplies properties and units. It lacks the optional addressee, tenancy, party, person, lease and alias sources used by V1. Those paths were exercised with synthetic records only. The adapter keeps unavailable fields empty and disables unverified email copy. Connecting those sources requires a separately authorized read path and testing. No new remote schema, API or account changes were made.

[Phase 3 update](PHASE3-PARITY.md) — the proposed staff-only snapshot now has a tested adapter and disposable SQL coverage. Managed acceptance is still outstanding. The new contact guard requires explicit verification and a single current tenancy. A managed draft is memory-only, keyed by account and purged on logout or mode change. Export before leaving or reloading. A pre-existing unencrypted copy is kept separate with explicit download and removal controls. Importing it is optional. Fictional demo batches still use unencrypted browser storage. Protect exports, avoid shared profiles and never use real records for demos. No browser storage is a secure backup.

All output in these checks was fictional. Managed authorization, real directory completeness, physical printing and integrated acceptance are deferred to the [final release checklist](RELEASE-AND-ROLLBACK.md). No immediate live testing is requested.

## Staff recipient update

For **Notices → Select units → Create drafts**, the private Command Deck now uses its existing property, unit, tenancy, tenant links and display names. The old staff view explicitly discarded the last three collections. This change needs no database migration. It changes no V1 files or document templates.

V1 preferred a saved property addressee for a single-unit property and otherwise used the current unit's named tenants. The staff app uses the selected unit's current tenants. Property-wide mailing history is unreliable after turnover. The public demo and earlier staging flows keep their separate sources.

- Exactly one current tenancy must match the unit. Active, current, current month-to-month and ending-soon statuses are eligible. The start date is included and the end date is excluded, using Eastern calendar days. The existing staff snapshot already checks move-in, move-out and party start dates.
- Include all eligible tenant names. Never borrow a neighbor, an old resident, a future tenant or a non-tenant contact. Ambiguous or incomplete matches stay blank with the reason. Staff can enter the intended recipient. No automatic email, phone, lease, balance or fee import.
- Reopening a unit keeps edits. **Use current tenant names** replaces just the recipient on request. A saved address can suggest a name when its linked ID and both mailing lines agree. Staff still review recipients and amounts before export.

### Operator check against the newest Drive roster

1. Locate the most recent owner-designated property and tenant dataset in Drive. Confirm its effective date and coverage. Brain's dated historical snapshot cannot establish current occupancy. Compare privately, read-only, with the actual staff snapshot. Match exact property and unit IDs or an existing approved crosswalk. Never match by street alone.
2. For occupied units compare current tenancies, tenant roles, effective dates and the full set of names. Distinguish missing links, multiple current tenancies, name differences and missing unit identifiers. Report counts only. Keep the row-level exceptions private. Corrections belong in the existing reviewed source workflow. Do not import a workbook or edit live records as part of this check.
3. Preserve the deployed Worker source and configuration. Apply the notice changes to that source, retaining current login, task, ChatGPT and Debrief behavior. Avoid deploying a stale branch over the Worker. Rehearse a single unit, co-tenants, an unresolved unit and edited mailing lines in an isolated session. Publish only with approval. Do not send a notice or change the database.
