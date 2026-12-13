# Oaktown Ops — Builder Prompt Registry

This branch and its dedicated draft PR are a permanent coordination archive, not an application feature branch. Keep the PR open and draft; do not merge it into main. ChatGPT maintains this registry and appends new numbered or revised assignments here after Huzy's approval. Do not delete earlier prompts, re-run completed phases, or copy these files into application/public assets.

## Current assignment

**Phase 1C-A.1 — Review corrections and executable database acceptance.** Read [the correction prompt](phase-1c-a1-review-corrections.md) and [Phase 1C](phase-1c.md) in full. Continue existing implementation PR #3; hosted browser checks failed and SQL candidate is incomplete. Phase 1C-B remains a separate stop gate. Do not execute remote migrations, change staff roles, enable staging writes, activate Brain sync or change production.

## Prompt history

| Assignment | File | Status |
| --- | --- | --- |
| Phase 1B | [phase-1b.md](phase-1b.md) | Historical; completed read-only acceptance |
| Phase 1C | [phase-1c.md](phase-1c.md) | Original specification; implementation PR #3 awaiting acceptance |
| Phase 1C-A.1 | [phase-1c-a1-review-corrections.md](phase-1c-a1-review-corrections.md) | Current: corrections and local/CI SQL validation only |

## Builder workflow

1. Read this index and the current prompt in full; historical files are reference only.
2. Fetch the latest actual Ops-2.0 application refs and read AGENTS.md, HANDOFF.md, TASKS.md and roadmap from the implementation branch/main. This registry branch is not the implementation baseline.
3. Implement on a separate development branch in the same repository; never create another repository, commit application changes here, or merge this registry PR. If the builder cannot create branches, provide a reviewable patch/export as instructed in the assignment.
4. Return the exact implementation commit, changed files, tests and evidence, remaining blockers, and next step for ChatGPT review.
5. Continue only the currently authorized assignment. An archived prompt is not standing permission to perform actions.

Do not put passwords, secret keys, private data, real tenant records, or private Brain documents here. Ops-2.0 is public. Preserve V1, the existing Command Deck and production isolation. Keep all future app changes and review PRs separate from this prompt registry.
