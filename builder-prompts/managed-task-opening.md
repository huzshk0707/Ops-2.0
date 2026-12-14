# Owner launch clarification — fresh task board and reviewed ChatGPT intake

Owner direction, December 14, 2026: start the real-data launch with zero active tasks. New operational tasks will be proposed through the ChatGPT connection and created only after the owner reviews and approves them.

This is a launch requirement within the existing managed connection assignment, not permission to delete production data now or to start a new feature phase. Update the existing PR #13 if implementation changes are required; preserve the original reviewed application and financial scope.

## Fresh task opening

- Keep real properties, leases, tenants, financial and maintenance records, recurring obligations and all canonical relationships. Task reset is not a portfolio reset.
- Prefer a reversible, reviewed launch archive/baseline of pre-launch task records using existing native archive contracts and preserving task UUIDs, parent/child relationships, existing statuses, notes, audit events, receipts and prior daily plans. Do not mark unfinished work completed, delete records, truncate tables, reset identity counters or erase history.
- Before cutover, preview the exact existing tasks and versions affected, distinguish outstanding obligations from task-board membership, and identify unresolved items for private review. Freeze the cutoff; new tasks must not accidentally fall into the reset. Preserve recovery evidence and report any stale or partial archive outcome. Do not alter the V1 shared active board before the separately authorized cutover. Do not hide an active compliance, tenant, maintenance or payment obligation simply because its old task is archived; source records remain available for review and fresh task proposals.
- On approved launch, independently verify the new active task queue, Focus board and current SOD selection are empty (no old plan automatically reused). Historical views and archive recovery remain available. No fictional/demo tasks in managed data. A read-only build must not fabricate an empty snapshot or conceal a failed source read.
- Test the zero-active-task opening, history preservation, partial failures, stale versions, no loss of linked records, and rollback using disposable synthetic data only. Actual archive and new-task activation are separately reviewed operator actions.

## ChatGPT intake after launch

Use the existing ChatGPT workday proposal and native review contracts, not a broad administrative database connection. User supplies forwarded emails, texts, call notes or explicit instructions; ChatGPT produces task proposals with source, suggested title, priority, next action and known links/dates. Show pending proposals separately from active tasks. User can edit, reject or explicitly approve selected tasks. Only approved, validated proposals become actual tasks. Existing exact-ID/version updates must also be reviewed. Duplicate source refs, stale proposals, canceled previews, uncertain outcomes and retries must not create duplicates. Confirm the saved UUID/version and receipt by independent readback. Then allow the user to review and approve SOD/Focus selection; task approval is not SOD approval.

If the available ChatGPT plan/connector cannot directly submit proposals, retain the existing copy/paste/import review workflow as a functional fallback and clearly label any direct connection as pending. Do not claim an active connector or enable new OAuth scopes without review. Extend the private managed task-intake transport only as needed, using scoped native authorization, existing compatible RPCs, explicit review, test evidence and default-off gates. The current read-only operational gateway does not by itself satisfy task creation. Preserve the performer/EOD hold and separate actual accounting/maintenance facts from task proposals.

Do not change production, archive actual tasks, activate OAuth, install SQL, import data or merge as a result of this addendum. Return the launch plan and only necessary implementation/test changes in the existing PR. One consolidated acceptance.
