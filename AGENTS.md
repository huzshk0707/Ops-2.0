# AGENTS.md — Oaktown Ops Unified Coordination Rules

Adapted from the established V1 `huzshk0707/Oaktown-ops` coordination protocol for the permanent unified **Oaktown Ops** development repository (`huzshk0707/Ops-2.0`).

## 1. Repository Roles & Boundaries

- **Permanent Unified Development Repository (`Ops-2.0`):** `https://github.com/huzshk0707/Ops-2.0` — Permanent development destination for the unified Oaktown Ops application (presentation, navigation, Command Deck, migrated TypeScript/React adapters, lockfile, CI, and governance docs). Baseline checkpoint reviewed: `d5114e1f90972eb367de2ca9d045ec3cf1fd6a45`.
- **Operational Source (V1 — Read-Only Reference):** `https://github.com/huzshk0707/Oaktown-ops` (reviewed `d1c01a334e3c0a2b2c272cedc602569ef5002522`, tag `v0.5.6`) — Remains **operational and unchanged** throughout consolidation. Authoritative source of verified business logic, document generators, database migrations, RLS policies, and `oaktown-task-api` Edge Function.
- **Original V2 Prototype (`OAK-OPS-` — Historical Reference Only):** `https://github.com/huzshk0707/OAK-OPS-` (reviewed `2adb686eda978e48fb5800ed626662a75cef4678`) — Preserved as historical reference for the original V2 Command Deck prototype. Do **not** push new consolidation work to `OAK-OPS-`.
- **Knowledge Source (Oaktown Brain — Private):** `https://github.com/huzshk0707/Oaktownbrain` — Authoritative independent private repository for reviewed SOPs, workflows, and operating rules. ChatGPT's connected GitHub account has read access (observed `main` at `7bda9f9e05c7ec6497cdb9f6962b6c8e0d2de842`); AI Studio builders without private credentials receive HTTP 404 and must never fabricate Brain workflow IDs or SOP content. Private GitHub tokens must never enter client bundles, and production Brain sync remains inactive until authorized review.

## 2. Mandatory Startup Sequence (Every Builder / Session)

Before editing any file or starting a new task:
1. Read `AGENTS.md`, `HANDOFF.md`, `TASKS.md`, and `docs/MASTER-ROADMAP.md`.
2. Refresh Git refs for `Ops-2.0`, `Oaktown-ops`, and (when the session holds authorized credentials) `Oaktownbrain`. Never rely on stale handoff notes over current branch/PR state.
3. Verify open pull requests and active branch claims on `Ops-2.0`. Do not duplicate completed work or overwrite another builder's active branch.
4. Confirm the single current **NEXT STEP** in `HANDOFF.md` and `TASKS.md`.

## 3. Branching, PRs, and Ownership Discipline

- Work on small, reviewable feature branches on `huzshk0707/Ops-2.0` (e.g., `phase1b/foundation-corrections`), never directly on `main`.
- Open a **Draft PR** on `Ops-2.0` for reviewable checkpoints; never merge to `main`, force-push, or deploy live without explicit operator (Huzy) approval.
- **AI Studio Workspace Limitation:** AI Studio builder sessions cannot push directly to GitHub or open PRs without repository push credentials. When operating in AI Studio, deliver a complete, verified workspace checkpoint ready for export/sync into `Ops-2.0` (maintaining the permanent `Ops-2.0` GitHub link and never creating a new repository).
- Record an ownership checkpoint in `HANDOFF.md` (owner label, branch, base SHA, latest verified SHA, claim status, and exact next step) and release the claim when handing off.
- Never report an unmerged patch as a shipped feature, and never report a feature or authenticated staging check as verified solely because code compiles, mocks pass, or UI renders visually.

## 4. Non-Negotiable UX & Architectural Guardrails

- **Preserve the V2 Command Deck:** Keep left-side navigation, top bar with dual Eastern/IST clocks, Boot/Scan/Focus/Debrief stages, 3-item priority window, Focus timer, Interruption stack, Park It, Return-to-task, Low-Stimulation mode, Command Palette (`Ctrl/Cmd+K`), Full List mode, task-linked operational modules, and SOP Rail.
- **No Second Dashboard:** Do not introduce competing navigation systems, duplicate task databases, or V1-styled page clones inside V2.
- **Terminology Review Policy:** Keep existing V2 Command Deck labels unchanged until Huzy explicitly approves proposed replacements in `docs/TERMINOLOGY.md`.
- **Preserve V1 Verified Contracts:** Retain exact UUIDs (`task_id`, `property_id`, `unit_id`), microsecond `updated_at` concurrency versions, `request_ref` idempotency, reviewed-write validation, `oaktown.task-receipt.v1` / `oaktown.plan-approval-receipt.v1` independent readback, and Huzy-isolated Eastern-date EOD attribution.
- **Zero Fabrication:** Never invent urgency, due dates, assignees, dependencies, balances, late fees, or completion status. Undated alone never implies late.

## 5. Production, Auth & Privacy Safety Rules

- **Operating Modes:** Retain `Synthetic Demo`, `Staging / Test Backend (Read-Only)`, and hard-disabled `Live Operations`. Staging failures must **never** silently fall back to synthetic demo records.
- **No Unapproved Production Actions:** Do not run production SQL migrations, modify Supabase Auth/RLS/OAuth clients, rotate credentials, activate `ops_knowledge_cache` Brain sync, merge Draft PR #97 (Secure Records), or modify V1's GitHub Pages deployment without separate explicit approval.
- **No Auto-Sending:** Notices, emails, texts, filings, and accounting postings remain Display + Action / manual-copy / unsigned-download only.
- **Confidential Data Exclusion:** Never commit tenant records, applicant files, lockbox codes, utility verification digits, identity documents, or private keys to Git or the general knowledge cache.

## 6. Verification & Evidence Standards

- Distinguish unit tests, browser rehearsals (with fictional fixtures), read-only staging verification, and live acceptance.
- Record exact commands run and actual pass/fail counts in `HANDOFF.md`.
- Preserve untouched V1 document templates and verify parity with fictional fixtures before declaring any migrated generator ready.
