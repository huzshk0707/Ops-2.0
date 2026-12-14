# Phase 5 · release decision

**Hold managed installation and release.** [Draft #7](https://github.com/huzshk0707/Ops-2.0/pull/7) prepares the consolidated cycle. Phase 4 passed independent development review at [9b5d86b](https://github.com/huzshk0707/Ops-2.0/commit/9b5d86bc8c2fea0ffeb80579e3011a98dda2483a). The remaining decisions are separate. Do not request intermediate live tests.

| Decision | Current evidence | Required before proceeding |
|---|---|---|
| 5A · Development freeze | [Executable checks and limitations](../HANDOFF.md), [parity matrix](FEATURE-PARITY-MATRIX.md) | Approve the exact final #7 head after both hosted runs. Revalidate if any stack head changes. |
| 5B · Staging installation | [Atomic package](sql/phase5/README.md) tested on disposable PostgreSQL. Read-only metadata lists two prior migrations and six public tables. Estimates differ from earlier counts. | Obtain private catalog results and exact current counts, verify roles, signatures, grants and recovery choice. Stop on drift. Obtain explicit staging-only install authorization for the reviewed digest. |
| 5C · Operator acceptance | [Private preview and one workday checklist](PHASE5-ACCEPTANCE.md) prepared. No managed pass. | Confirm receipt and read-only access, authorize fictional fixtures and dedicated Editor separately. Preserve existing Viewers. Use real staff REST/UI and private evidence. Verify next shift, physical printing and current legal master. |
| 5D · Optional integration | [Manual proposals](CHATGPT-WORKDAY.md) and synthetic MCP/Brain tests passed. Account and content approvals pending. | Keep MCP and [Brain](PHASE4-BRAIN-REVIEW.md) off pending separate scoped reviews. Manual review and staff checks remain usable independently. |
| 5E · Production decision | No production access or live switch. V1 remains operational. | Require separate read-only production inspection authority, source reconciliation and mappings, secure delivery and rollback rehearsal, accepted managed results, legal acceptance, and explicit owner cutover approval. No staging SQL may be replayed into V1. |

## ChatGPT handoff

Use the exact final #7 commit from the PR description. Review [the three-file packet and six input hashes](sql/phase5/README.md) for staging `plfzlbuoqqxfckslfrev` only. First obtain the private read-only `00_catalog.sql` result and Data API exposure settings. Reconcile discrepancies. Ask Huzy for the one fresh recovery decision and explicit installation approval. The previous waiver applies only to 20261213055130. Once approved, use only the verified atomic `01_required.sql` as a single connector migration. Record receipt and compare fingerprints before requesting any Editor or fixture authority. `02_revoke.sql` is a separately approved contingency. Keep optional Brain and OAuth out of this operation. Then schedule the single operator shift.

## Release sequence for future approval

Freeze the current stack in order. Preserve branch refs until descendants have been retargeted and verified. Avoid merging a child into its unmerged parent.

1. Main stays at `d38d2662ca610ce2b36615c6157247f1fbf5dbfc`. Preserve V1 `d1c01a334e3c0a2b2c272cedc602569ef5002522` and its existing service, consent, review and recovery URLs. PR #2 is permanently excluded.
2. **Order** — #3 `7e0bac09f73fe32b04392820f5533d9a4054a938` → #4 `813ea5f755c272dd9c8e1b76e817ffec5f552316` → #5 `ff96c585a7f43711c75cb0759a58c1f731206770` → #6 `9b5d86bc8c2fea0ffeb80579e3011a98dda2483a` → #7 at the exact reviewed final SHA. On separate approval for each main push, use ancestry-preserving merges. Retarget the next child to main only after its parent lands. Verify the intended incremental diff, hashes, CI and Pages exposure again before each merge. Stop for new review if resolving conflicts changes content.
3. A main push can publish the credential-free demo through `pages-preview.yml`. Every such push requires a deployment decision, including intermediate builds. A production staff build requires its own tested, private hosting, trusted origin, CSP, access, secrets, monitoring and incident plan. No automatic promotion of the demo or test build.
4. Before cutover, establish a write freeze, accepted reconciliation snapshot, tested independent recovery, change owner and stop criteria. During a later approved release monitor auth denials, errors, receipt/readback mismatches, missing records and divergence. If unsafe, stop writes and reconcile in-flight requests first. Resume V1 use only after confirming compatibility and data currency. [Revocation](sql/phase5/README.md) preserves history and does not reverse committed writes. Recovery time and cross-version compatibility are unverified.

## Scope after this gate

The original ten-page lease master, separate Page 8 migration `20261116060547` and validated relational links require explicit decisions. Full lease export stays disabled. New maintenance and inspection automation, accounting, Secure Records and additional design work remain in Phase 6. A guided procedure does not perform an external action.
