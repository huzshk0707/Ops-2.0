# Oaktown Ops — V1 + V2 Unified Application

## Project direction

We are consolidating Oaktown Ops V1 and V2 into one unified application.

V2 is the foundation and destination for all future Oaktown Ops development. V1 is the source of established operational tools, tested business logic, document generation, database architecture, security controls and integration capabilities.

The objective is not to redesign V2 or rebuild V1 from scratch. It is to combine the excellent user experience of V2 with the functional maturity of V1.

The final product will be called **Oaktown Ops**.

## 1. Source repositories

### V1 — Existing operational application

https://github.com/huzshk0707/Oaktown-ops

Current verified main checkpoint:
`d1c01a334e3c0a2b2c272cedc602569ef5002522`

Existing application:
https://huzshk0707.github.io/Oaktown-ops/

### V2 — Command Deck and destination repository

https://github.com/huzshk0707/OAK-OPS-

Current verified main checkpoint:
`2adb686eda978e48fb5800ed626662a75cef4678`

### Oaktown Brain — Knowledge repository

https://github.com/huzshk0707/Oaktownbrain

This is our authoritative repository for reviewed SOPs, operating instructions, workflow guidance, business rules and source-backed knowledge.

Refresh all GitHub refs before starting. The checkpoints above are reference points, not permission to overwrite newer changes.

All three repositories must be understood before substantial implementation begins.

## 2. Non-negotiable design direction

I specifically liked V2 because its builder understood how I want to work, including my ADHD-related requirements.

Preserve the V2:

- Command Deck.
- Overall visual design and design system.
- Left-side navigation.
- Top bar and dual clocks.
- Start-of-Day experience.
- Boot, Scan, Focus and Debrief stages.
- Limited visible priorities.
- Focus timer.
- Interruption stack.
- Park It functionality.
- Return-to-task experience.
- Low-stimulation mode.
- Command palette.
- Full List mode.
- Task-linked operational modules.
- SOP Rail.
- End-of-Day experience.

Do not replace V2's interface with V1's interface.

V1 is functionally valuable but its daily operational experience has become scattered. V2 resolves much of this problem.

Every migrated module should visually belong to V2.

The user should have a consistent navigation system, consistent components and a predictable working experience.

Do not introduce a second dashboard, duplicate navigation or competing task systems.

## 3. Terminology improvements

The Command Deck concept is approved, but some of its terminology may be too technical or unnecessarily futuristic.

Prepare a terminology review with existing labels, suggested replacements and reasons.

Examples for consideration:

- Boot → Start My Day
- Scan → Today's Priorities
- Debrief → End of Day
- Park It → Save for Later
- Full List → All Tasks
- SOP Rail → Workflow Guide
- Low-Stim → Calm Mode
- Reactor Timer → Focus Timer

These are proposals, not finalized replacements.

Keep the underlying workflow and functionality. Do not rename everything without reviewing the proposed wording with me.

Use professional, simple, natural language that makes sense to a property management operator.

## 4. Architecture principles

V2 shall own presentation, navigation and the daily operating experience.

V1 shall provide the established operational logic and integration contracts.

Oaktown Brain shall remain the independent knowledge and workflow source.

Supabase shall continue to provide the existing protected operational database, staff authentication, authorization and approved API infrastructure.

Do not create a duplicate production database merely because we are changing the frontend.

Do not invent new tables or duplicate data when an existing verified contract already satisfies the requirement.

Use adapters and reusable domain services to migrate V1 functionality into V2's React and TypeScript architecture.

Where a V1 generator already works reliably, preserve its validated implementation and dependencies rather than rewriting it unnecessarily.

Do not embed the entire V1 application inside V2 as a permanent solution.

Temporary compatibility wrappers may be used for isolated document generators where justified, but they must integrate naturally with V2.

## 5. Phase 0 — Comprehensive consolidation audit

Inspect the current main branches, open pull requests, issues, implementation files, migrations, tests and handoff documentation.

For V1, begin with:

- README.md
- AGENTS.md
- HANDOFF.md
- TASKS.md
- docs/ROADMAP.md
- docs/CHATGPT-TASK-CONNECTION.md
- docs/LIVE-VALIDATION.md
- supabase/migrations/
- supabase/functions/oaktown-task-api/
- plugins/
- tests/

For V2, begin with:

- README.md
- docs/BACKEND_AUDIT_AND_PARITY.md
- src/App.tsx
- src/components/
- src/domain/
- src/services/
- src/types/
- src/index.css
- Existing deployment workflows.

For Oaktown Brain, begin with:

- AGENTS.md
- README.md
- config/source-of-truth.md
- knowledge/WORKFLOW-CATALOG.md
- integrations/oaktown-ops.md
- integrations/chatgpt-projects.md
- Relevant workflow and source documents.

Review every V1 functional capability, not just the major features mentioned in README files.

Classify each capability as:

- Working and verified.
- Implemented but awaiting deployment.
- Partially implemented.
- Pending approval.
- Placeholder.
- Planned.
- Deprecated.
- Superseded by V2.

For every capability, record:

- Source files.
- Dependencies.
- Database tables and RPC contracts.
- Authentication and authorization requirements.
- Existing tests.
- Deployment status and available evidence.
- V2 equivalent, if any.
- Migration approach.
- Acceptance criteria.
- Risks and unresolved questions.

Review current PR status rather than relying on old handoff statements.

Specifically account for V1 PR #98, which has merged and fixes Firm Book download and recipient review.

Inspect the still-open draft PR #97 for Secure Records. Do not merge it or activate its proposed infrastructure.

Review any previously prepared V2 Phase 1.5 patches or handoffs, but verify whether the relevant code actually exists on the current branch.

Do not report an unmerged patch as a shipped feature.

## 6. Phase 1 — Unified Command Deck and task execution

Preserve the existing V2 user experience and integrate the verified V1 operational foundations.

Required workflow:

1. Open Oaktown Ops.
2. See the current Eastern business date and local time.
3. Resume incomplete work where appropriate.
4. Review urgent, overdue, due-today and genuinely actionable priorities.
5. Review recorded dependencies and waiting items.
6. Capture incoming emails, messages, transcripts and instructions.
7. Prepare the daily plan.
8. Review and approve the Start-of-Day plan.
9. Select a manageable number of priorities.
10. Enter Focus Mode.
11. Work on one task.
12. Open the relevant operational tool directly from that task.
13. Record progress, completion, a next action or a genuine dependency.
14. Capture interruptions without losing the original task.
15. Resume the original task.
16. Generate the End-of-Day summary from verified work.

Reuse and audit V1's existing:

- Task intake and review system.
- Morning priority snapshot.
- Daily plan submission and approval contracts.
- Focus Board ordering.
- Task creation and editing contracts.
- Reviewed-write validation.
- Completion and defer functionality.
- Undo.
- Archive and restore.
- Task history.
- Activity journal.
- Performer attribution.
- SOD and EOD composition logic.
- Task concurrency and receipt verification.

Retain exact task IDs, property IDs, unit IDs and record versions.

Do not silently truncate timestamp precision.

Preserve duplicate-request prevention, stale-write protection, reviewed changes and independent readback.

Do not fabricate task urgency, due dates, assignees, dependencies or completion.

The Command Deck must be the default daily working experience.

The full backlog must remain accessible without overwhelming the initial screen.

### Focus-to-tool experience

A task must be able to open its associated functional module with the correct task and property context.

For example:

- Prepare notices → Open Notice Generator.
- Prepare renewal → Open Renewal Workspace.
- Check property details → Open Property Workspace.
- Prepare move-in documents → Open the applicable document workflow.

Returning from a tool must restore the previous Focus context.

Opening a tool or downloading a document does not automatically mean the task is complete.

## 7. Phase 2 — Notices and working document generators

Migrate the complete working V1 notice system into V2.

Include:

- Property and unit selection.
- Individual and bulk notices.
- Exact recipient and address handling.
- Outstanding-balance input and verification.
- Existing CSV or statement import workflows.
- Notice draft editor.
- Seven-day notice generation.
- USPS Firm Book generation.
- PDF download.
- ZIP download.
- JSON import/export.
- Draft persistence.
- Field-specific validation.
- Recipient and sender correction.
- Copy-message functionality.

Preserve the current approved document templates and formatting.

Inspect V1's latest Firm Book correction from PR #98.

Do not simplify or remove an existing working capability to make the migration easier.

Use fictional fixtures to compare V1 and V2 output, including rendered text, pagination, dimensions, address formatting and download behavior.

Existing document generators must produce equivalent approved documents.

No notices, emails, texts or filings may be automatically sent.

## 8. Phase 3 — Portfolio, leases and other working modules

Migrate the existing V1 functionality for:

### Properties

- Properties and units.
- Property search and filtering.
- Multi-unit relationships.
- Protected portfolio editing.
- Existing property and addressee workflows.
- Staff permissions.

### Leases and renewals

- Renewal Watch.
- Renewal case management.
- Renewal lease generation.
- Renewal progress and activity.
- New lease preparation.
- Room-condition and Page 8 preparation.
- Existing lease templates and validation.
- Holding-deposit and move-in packet preparation.

Preserve all existing restrictions on incomplete or unapproved generators. Do not enable the full new-lease exporter or pending Page 8 database functionality simply because the UI has been migrated.

### Additional operational tools

- Listings.
- Lead handling.
- Applications.
- Guided workflows.
- Bill reminders.
- Existing backlog import tools.
- Reference library.
- Existing document preparation utilities.

Inspect all associated models, export modules, tests and supporting files.

Some V1 modules are guided workflows rather than complete live integrations. Preserve and accurately label their actual capabilities.

Every module must use the V2 design system and integrate with the Command Deck wherever relevant.

## 9. Phase 4 — Supabase, ChatGPT and Oaktown Brain

### Supabase

Audit the existing Oaktown Ops backend.

Existing project reference:
`wjdzaexhhjsjtdgxivyw`

Review:

- Staff authentication.
- Staff memberships.
- Admin, editor and viewer permissions.
- Row-level security.
- Properties and units.
- Tasks and activity events.
- Renewal cases.
- Morning Plan RPC.
- Reviewed task write contracts.
- Property write contracts.
- Existing migrations.
- Edge Functions.
- Existing storage architecture.

Preserve the existing security boundaries.

Do not disable RLS, broaden database permissions or expose service-role credentials.

Do not run production migrations as part of a frontend migration without separate approval.

Compare the installed backend contracts against the current repository before proposing any changes.

### ChatGPT connection

V1 already contains substantial implementation for connecting ChatGPT to Oaktown Ops.

Review the existing:

- `oaktown-task-api` Edge Function.
- MCP server.
- OAuth client configuration.
- Scoped task permissions.
- Consent flow.
- Token verification.
- Client allowlist.
- Task proposal, approval and receipt system.
- Morning Plan tools.
- ChatGPT plugin configuration.
- Connection management UI.

The existing MCP endpoint is documented as:

https://wjdzaexhhjsjtdgxivyw.supabase.co/functions/v1/oaktown-task-api/mcp

Do not assume the connection is fully operational just because the Supabase connector exists in ChatGPT.

Distinguish:

1. The administrative Supabase connector.
2. The dedicated Oaktown scoped MCP task connection.
3. The ordinary staff browser session.

Verify each separately.

Inspect existing configurations before creating new OAuth clients or tokens.

Do not rotate existing credentials, change redirect URLs, overwrite token hooks or recreate authentication unless necessary and separately approved.

Determine whether the existing OAuth consent page and Site URL need a compatibility or migration plan when V2 becomes the primary application.

Verify current ChatGPT account and workspace eligibility for the intended integration.

If direct scoped ChatGPT writes are unavailable, preserve the manual proposal-review-save workflow.

The eventual intended workflow is:

- I forward Oaktown emails to my ChatGPT-accessible inbox.
- ChatGPT reads the authorized incoming information.
- I provide any additional messages and call transcripts.
- ChatGPT retrieves relevant existing tasks and Brain workflows.
- ChatGPT prepares task proposals and my Start of Day.
- I review and approve the proposals.
- The authorized task API or native staff workflow saves the approved records.
- The Command Deck retrieves the approved plan.
- I execute the work.
- Activity is recorded with proper attribution.
- ChatGPT can help prepare the End of Day.

All communication delivery remains a separate explicitly authorized action.

### Oaktown Brain

Preserve Oaktown Brain as the central operational knowledge source.

Do not duplicate its entire contents across application repositories.

Use the existing V2 knowledge-cache architecture as the starting point.

Design a secure, authorized, server-side, read-only synchronization mechanism with:

- Source paths.
- Source commit references.
- Workflow IDs.
- Review status.
- Version tracking.
- Last synchronization date.
- Source citations.
- Explicit handling of unavailable or outdated guidance.

Private GitHub credentials must never appear in a frontend bundle.

Only approved and appropriately classified knowledge may be made available through the application.

Do not put tenant records, applicant files, access codes, identity verification details or confidential financial records in GitHub or the general knowledge cache.

Brain synchronization is currently inactive. Do not enable it without completing the required security review and obtaining approval.

## 10. Source-of-truth boundaries

Maintain the following distinctions:

- Oaktown Ops/Supabase: current operational tasks, activity and supported portfolio records.
- Oaktown Brain: reviewed workflows, SOPs and business knowledge.
- TurboTenant: authoritative current rental, tenant and lease information where applicable.
- REI Hub: posted accounting and financial transactions.
- Gmail and Drive: authorized source communications, original documents and evidence.
- Secure Records Vault: separately authorized sensitive records.

Do not make Oaktown Ops an unofficial accounting ledger.

Do not calculate or post unverified financial charges.

Do not represent historical Brain records as current tenant or financial data.

## 11. Operating modes and deployment safety

Retain V2's three distinct operating modes:

1. Synthetic Demo.
2. Staging / Test Backend.
3. Live Operations.

Demo mode must clearly identify fictional records.

Staging failures must never silently fall back to fictional data.

First establish reliable read-only staging access using authorized staff accounts.

Any write-enabled staging work must use an independently verified test environment, fictional records and reviewed write contracts.

Do not mistake a production database connected in read-only mode for an isolated test database.

Live Operations must remain hard-disabled until the production transition is explicitly approved.

Keep V1 available and unchanged throughout development.

Do not change its GitHub Pages deployment, authentication settings or operational data.

## 12. Phase 5 — Final parity and production transition

Before replacing V1, verify:

- All working V1 features are accounted for.
- The original V2 user experience remains intact.
- All required document outputs are equivalent.
- Staff sign-in and permissions function correctly.
- Database records are preserved.
- Task writes are reviewed and verified.
- ChatGPT integration status is accurately established.
- Oaktown Brain integration respects security and knowledge boundaries.
- No accidental production writes occur.
- Demo and staging are clearly separated.
- Responsive layouts work.
- Accessibility and keyboard navigation work.
- Errors and unavailable services are explicitly handled.

Run realistic fictional workday rehearsals covering:

- Morning intake.
- SOD approval.
- Notice generation.
- Renewal preparation.
- New interruption.
- Waiting for Leslie.
- Maintenance follow-up.
- Task completion.
- Returning to interrupted work.
- EOD preparation.
- Resuming the following shift.

Preserve a documented rollback strategy.

Only retire V1 as the primary interface after I explicitly approve the unified version.

## 13. Phase 6 — Future roadmap

Preserve, but do not prematurely implement, our planned expansions:

- Maintenance management.
- Work orders and technician coordination.
- Property inspections.
- Move-in and move-out inspections.
- Damage documentation.
- Move-out statements and supporting evidence.
- Collections workflow.
- Payment received/deposited tracking.
- Accounting evidence and REI Hub integration.
- Secure Records Vault.

These must not distract from the immediate V1-to-V2 consolidation.

## 14. Permanent development coordination

One of the reasons for this consolidation is that our development history and instructions have become scattered across different chats, AI builders, branches and repositories.

Create a durable project management and handoff system inside the destination repository.

Adapt the established V1 AGENTS.md coordination rules into V2.

Maintain:

- AGENTS.md
- HANDOFF.md
- TASKS.md
- docs/MASTER-ROADMAP.md
- docs/FEATURE-PARITY-MATRIX.md
- docs/ARCHITECTURE.md
- docs/INTEGRATION-STATUS.md
- docs/DECISION-LOG.md
- docs/TERMINOLOGY.md
- docs/RELEASE-AND-ROLLBACK.md

Maintain one authoritative roadmap and one clear current NEXT STEP.

Every future builder must read the current handoff, inspect GitHub state and continue the existing work rather than recreating already completed functionality.

Record exact source commits, completed tests, deployment status, open questions, blockers and decisions.

Use small, reviewable branches and draft pull requests.

Never force-push, overwrite another builder's work or merge unrelated changes.

Record and push checkpoints with the established ownership and handoff procedure.

Do not report a feature as working solely because it compiles or its interface is visible.

## 15. Immediate assignment

Begin with Phase 0.

Perform the complete consolidation audit and establish the unified roadmap, parity matrix, architecture, integration status and terminology proposals.

Then begin the non-destructive Phase 1 foundation on a dedicated V2 branch.

Preserve the existing Command Deck and prove that the migration architecture supports the established V1 contracts.

Use synthetic fixtures and authorized read-only staging verification where available.

Do not begin production writes, modify authentication, activate Brain synchronization, merge to main or deploy live without separate approval.

If access to either V1 or Oaktown Brain is unavailable, report the exact access blocker. Do not fabricate their implementation.

At the first review checkpoint, provide:

1. Exact source commits reviewed.
2. Complete V1 and V2 feature inventory.
3. Features already shared between both versions.
4. Features missing from V2.
5. Current Supabase and ChatGPT integration findings.
6. Proposed terminology changes.
7. Final phased roadmap.
8. Files created or changed.
9. Tests and their actual results.
10. Draft PR and reviewable V2 preview links, where available.
11. Explicit confirmation of any production changes or that none occurred.
12. Exact next implementation step.

The central principle throughout this project is:

**Keep what makes V2 wonderful to use. Bring in everything that makes V1 reliable and functional. Maintain one unified Oaktown Ops application from this point forward.**
