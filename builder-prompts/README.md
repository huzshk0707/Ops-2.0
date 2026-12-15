# Oaktown Ops — Builder Prompt Registry

This branch and its dedicated draft PR are a permanent coordination archive, not an application feature branch. Keep the PR open and draft; do not merge it into main. ChatGPT maintains this registry and appends new numbered or revised assignments here after Huzy's approval. Do not delete earlier prompts, re-run completed phases, or copy these files into application/public assets.

## Current assignment

**Consolidated managed real-data connection.** [Read active assignment](managed-real-data-connection.md). Owner authorized connection preparation; base merged main 7c377437825070f82a5ad91eacd575818c0cda3a. Existing V1 database is reused in place. One managed runtime/connection PR, no new features, no production mutations or data imports by builder. Private operator activation remains reviewed separately. **Owner launch clarification:** [Fresh task board and reviewed ChatGPT intake](managed-task-opening.md) is part of the same assignment.

**Latest owner priority:** [Visual acceptance and immediate operational connection](operational-launch-priorities.md). This narrows the remaining assignment; direct ChatGPT pending intake is the intended daily workflow, paste/import is fallback only.

## Prompt history

| Assignment | File | Status |
| --- | --- | --- |
| Phase 1B | [phase-1b.md](phase-1b.md) | Historical; completed read-only acceptance |
| Phase 1C | [phase-1c.md](phase-1c.md) | Original specification; implementation PR #3 awaiting acceptance |
| Phase 1C-A.1 | [phase-1c-a1-review-corrections.md](phase-1c-a1-review-corrections.md) | Implemented; browser CI passed; SQL acceptance pending |
| Phase 1C-A.2 | [phase-1c-a2-sql-acceptance.md](phase-1c-a2-sql-acceptance.md) | Completed: hosted application and disposable SQL CI passed |
| Phase 1C-B | [phase-1c-b-controlled-staging.md](phase-1c-b-controlled-staging.md) | Migration installed; live functional acceptance deferred |
| Phase 1C-B backup checkpoint | [phase-1c-b-backup-gate.md](phase-1c-b-backup-gate.md) | Historical; backup waived by owner, not verified |
| Phase 1C-B installation | [phase-1c-b-installation-checkpoint.md](phase-1c-b-installation-checkpoint.md) | Installed; catalog confirmed; real write tests deferred |
| Phase 2 | [phase-2-notices-firm-book.md](phase-2-notices-firm-book.md) | Development accepted; managed data and printing deferred |
| Phase 3 | [phase-3-portfolio-leases-tools.md](phase-3-portfolio-leases-tools.md) | Development accepted; managed integration deferred |
| Phase 4 | [phase-4-integrations.md](phase-4-integrations.md) | Development accepted; managed activation deferred |
| Phase 5 | [phase-5-consolidated-acceptance.md](phase-5-consolidated-acceptance.md) | Development accepted; managed installation complete |
| Phase 5 installation | [phase-5-staging-installation.md](phase-5-staging-installation.md) | Installed; subsequent fixture and Brain preparation completed |
| Phase 5 connected workday | [phase-5-connected-workday.md](phase-5-connected-workday.md) | Development verified on PR #9; managed acceptance pending |
| Phase 5 connected review | [phase-5-connected-review.md](phase-5-connected-review.md) | Reviewed; managed acceptance pending, merge hold |
| Phase 6A | [phase-6a-reconciliation-secure-records.md](phase-6a-reconciliation-secure-records.md) | Development verified on PR #10 |
| Phase 6A review | [phase-6a-review.md](phase-6a-review.md) | Development verified; vault activation deferred |
| Phase 6B | [phase-6b-live-data-compatibility.md](phase-6b-live-data-compatibility.md) | Development accepted on PR #11; live parity pending |
| Phase 6B review | [phase-6b-review.md](phase-6b-review.md) | Reviewed; release gates remain |
| Phase 6C | [phase-6c-financial-schedule.md](phase-6c-financial-schedule.md) | Development accepted after corrections |
| Phase 6C review | [phase-6c-review-corrections.md](phase-6c-review-corrections.md) | Completed; hosted CI and correction review passed |
| Phase 6C acceptance | [phase-6c-acceptance.md](phase-6c-acceptance.md) | Development accepted; managed gates remain |
| Main consolidation | [consolidated-main-checkpoint.md](consolidated-main-checkpoint.md) | Application merged; CI and synthetic publication verified |
| Managed connection | [managed-real-data-connection.md](managed-real-data-connection.md) | Current: private runtime and consolidated operator handoff |
| Launch task opening | [managed-task-opening.md](managed-task-opening.md) | Required: zero active tasks at cutover; reviewed new intake |
| Operational launch priorities | [operational-launch-priorities.md](operational-launch-priorities.md) | Current owner direction: UI approved; real data and direct task intake first |

## Builder workflow

1. Read this index and the current prompt in full; historical files are reference only.
2. Fetch the latest actual Ops-2.0 application refs and read AGENTS.md, HANDOFF.md, TASKS.md and roadmap from the implementation branch/main. This registry branch is not the implementation baseline.
3. Implement on a separate development branch in the same repository; never create another repository, commit application changes here, or merge this registry PR. If the builder cannot create branches, provide a reviewable patch/export as instructed in the assignment.
4. Return the exact implementation commit, changed files, tests and evidence, remaining blockers, and next step for ChatGPT review.
5. Continue only the currently authorized assignment. An archived prompt is not standing permission to perform actions.

Do not put passwords, secret keys, private data, real tenant records, or private Brain documents here. Ops-2.0 is public. Preserve V1, the existing Command Deck and production isolation. Keep all future app changes and review PRs separate from this prompt registry.
