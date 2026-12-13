# Oaktown Ops — Builder Prompt Registry

This branch and its dedicated draft PR are a permanent coordination archive, not an application feature branch. Keep the PR open and draft; do not merge it into main. ChatGPT maintains this registry and appends new numbered or revised assignments here after Huzy's approval. Do not delete earlier prompts, re-run completed phases, or copy these files into application/public assets.

## Current assignment

**Phase 1C-B — Controlled staging integration (owner approved; backup gate pending).** [Read rollout plan](phase-1c-b-controlled-staging.md) and [readiness checkpoint](phase-1c-b-backup-gate.md). Phase 1C-A.2 passed at PR #3 head 7e0bac0. Huzy approved proceeding with staging only, beginning with backup verification. Do not apply the migration, provision an Editor, enable writes, deploy, or access production until the restorable backup and remaining preflight checks are verified.

## Prompt history

| Assignment | File | Status |
| --- | --- | --- |
| Phase 1B | [phase-1b.md](phase-1b.md) | Historical; completed read-only acceptance |
| Phase 1C | [phase-1c.md](phase-1c.md) | Original specification; implementation PR #3 awaiting acceptance |
| Phase 1C-A.1 | [phase-1c-a1-review-corrections.md](phase-1c-a1-review-corrections.md) | Implemented; browser CI passed; SQL acceptance pending |
| Phase 1C-A.2 | [phase-1c-a2-sql-acceptance.md](phase-1c-a2-sql-acceptance.md) | Completed: hosted application and disposable SQL CI passed |
| Phase 1C-B | [phase-1c-b-controlled-staging.md](phase-1c-b-controlled-staging.md) | Owner approved; blocked at backup verification |
| Phase 1C-B checkpoint | [phase-1c-b-backup-gate.md](phase-1c-b-backup-gate.md) | Current: backup and recovery verification only |

## Builder workflow

1. Read this index and the current prompt in full; historical files are reference only.
2. Fetch the latest actual Ops-2.0 application refs and read AGENTS.md, HANDOFF.md, TASKS.md and roadmap from the implementation branch/main. This registry branch is not the implementation baseline.
3. Implement on a separate development branch in the same repository; never create another repository, commit application changes here, or merge this registry PR. If the builder cannot create branches, provide a reviewable patch/export as instructed in the assignment.
4. Return the exact implementation commit, changed files, tests and evidence, remaining blockers, and next step for ChatGPT review.
5. Continue only the currently authorized assignment. An archived prompt is not standing permission to perform actions.

Do not put passwords, secret keys, private data, real tenant records, or private Brain documents here. Ops-2.0 is public. Preserve V1, the existing Command Deck and production isolation. Keep all future app changes and review PRs separate from this prompt registry.
