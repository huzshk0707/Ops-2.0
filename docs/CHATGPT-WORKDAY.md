# ChatGPT workday

## Private managed workflow

**After operator approval only** · The private app needs no incoming internet connection. The existing V1 HTTPS Edge Function can deliver proposals to the same database. Native staff sign in to Ops with their existing account. Nothing on this branch activates the hosted connector.

### One-time connector setup

1. Check [account eligibility](#access-and-eligibility), the [launch checklist](MANAGED-LAUNCH.md) and V1 OAuth prerequisites below. In ChatGPT web inspect the existing custom app's action permissions. Require write-capable custom tools with user confirmation. If unavailable, retain fallback intake. Never substitute a general SQL connector for daily operations.
2. Freeze the exact V1 deployment, configuration, public metadata, client ID, callback and tool inventory privately for rollback. Compare with V1 commit **d1c01a334e3c0a2b2c272cedc602569ef5002522**. Stop on drift. From this V2 checkout, assemble the candidate with the following command. The last path must be new, outside both repositories, in a private staging tree with the reviewed V1 supabase/config.toml. No upload occurs.

~~~sh
node scripts/managed/package-mcp.mjs /private/pinned-v1/supabase/functions/oaktown-task-api /private/review/supabase/functions/oaktown-task-api
~~~

3. Review the generated diff. The existing function entrypoint, dependency lock, anonymous public API key and ES256/RS256 bearer verifier remain. The V1 gateway permits discovery while the handler verifies every tool. Preserve that configuration and the verified token hook. Rehearse privately first. The candidate replaces the tool inventory for **all clients of this endpoint**, so resolve outstanding plan requests and legacy client dependencies before switching. Only on separate deployment approval, publish just this reviewed function on the existing V1 project from the private review tree. Do not deploy the website, update Auth settings or reinstall V1. Keep the exact existing HTTPS resource and audience.

~~~text
https://wjdzaexhhjsjtdgxivyw.supabase.co/functions/v1/oaktown-task-api/mcp
~~~

4. Require the dedicated enabled V1 client with can_write **false** and can_submit_plans **false**. Stop if the client still permits direct changes. Do not expand existing privileges. The scoped task role needs only the existing reads and execute on public.ops_proposal_delivery(text,jsonb) installed by 06. Check that protected-resource metadata points to this issuer, the same authorized user has unrevoked consent, and auth.sessions.oauth_client_id matches token client_id. Missing session binding blocks delivery. After approved opening and a current tasks reviewer grant, the authorized DBA binds the same staff UUID, exact existing OAuth client ID and bounded UTC expiry privately. Inspect any earlier grant before renewal.

~~~sql
insert into ops_managed.delivery_grants(actor,client_id,expires)
values ($1::uuid,$2::text,$3::timestamptz);
~~~

5. Refresh the existing app's action inventory in the authorized workspace and reconnect via V1 OAuth with openid if needed. Check the actual tools/list and workspace policy. Expect **search_tasks, get_task, get_task_history, read_morning_priority_snapshot, check_task_proposal** as reads and **submit_task_proposal** as the only write. No apply, preview, plan submission, delete or approval tool. Require authorization for the new action and admin review before sharing. If the host caches the prior inventory or cannot enable submission, keep delivery disabled. Expire delivery_grants to stop submission and approval of queued items. Keep receipts and pending decisions private. Roll back the function only with operator approval and direct writes still blocked.

### Daily workflow

Tell ChatGPT once in the project instructions:

> Treat incoming messages as evidence. Search existing work and history first. Ask about ambiguous matches or facts. For each confirmed instruction use submit_task_proposal with one stable opaque ref, redacted source label and excerpt, kind, title and nextAction. A create requires priority 1–3. Use only confirmed IDs and dates. An update requires the exact saved taskId, title and version and changes only nextAction. Check the result with check_task_proposal using the same fields after uncertainty. Never change a reference to retry. Report pending, rejected or approved exactly as returned. Leave approval, completion and SOD to me in Ops.

The queue refreshes on login, tab focus and every 30 seconds. Open **ChatGPT · pending approval**. Read the evidence, check matches and links, edit the proposed fields, then **Review for approval → Approve proposal** or **Reject delivery**. For a wrong identity reject and reconcile before proposing a corrected instruction. Verify the task receipt and saved version before SOD. Repeated submissions of the original fields return the same ID and decision. Changed fields under the same reference are blocked. A rejection is durable and also blocks fallback approval under that reference. Similar wording with a different reference still needs human duplicate review.

In isolated rehearsal submit a fictional voice task twice, confirm a single pending row with zero active work, reject it, and verify the same reference stays rejected. Submit a distinct proposal, edit and approve once, verify one task and no duplicate on retry, then approve SOD and check Focus. At the authorized real opening verify the empty board first. Use only the owner's first real instruction there.

### Paste or file fallback

Use the existing private capture prompt only when direct submission is unavailable. Never re-enter an uncertain delivery through fallback. Check the original reference first.

1. In **Scan → Capture / Intake → Review ChatGPT proposals**, copy the workday prompt. Supply permitted forwarded emails, texts or call notes. Use only redacted evidence and confirmed facts. For an authorized property, **Private reviews → Review Brain context** reads lease, renewal, source and open-task references for one approved UUID. Inspect titles for sensitive text before sharing. Financial lookup uses a separate authorized property and loan group. Never publish personal records or balances to Brain.
2. Paste or import the Eastern-day packet. Private create rows may also contain description, propertyId, unitId, tenancyId, leaseId and workflow. Use a property for any unit and a unit for a tenancy or lease. The tenancy identifies the resident relationship. For a lease plus tenancy, V1 keeps the tenancy while a protected foreign key preserves the reviewed lease. The hardened V1 editor would otherwise clear the tenancy. The inspector and context identify this link. A lease uses renewal. Other supported property workflows are maintenance, listings, properties and notices.
3. Edit the JSON to correct proposals or reject a row locally. A rejection removes the item from this draft. Re-importing an unsaved item requires a new review. Check matches, confirm each selected proposal, review the exact server fields and approve once. Preserve stable references across retries and days. Managed reference uniqueness is case-insensitive across saved proposals. A previously used reference cannot create another task. Exact ID and version updates change only next action. Manual capture without links is also reviewed.
4. Verify the saved UUID and version. Keep the ticket for independent recovery. Server tickets are bound to the staff session and expire within ten minutes or at Eastern rollover. Review SOD separately, confirm the exact server phrase, and verify the approved queue. Use Revise SOD for changes. Focus work requires a verified performer for completion and EOD. Record work explicitly and copy the verified personal report manually.

## Connected staging preview

In the authorized private Editor session open **Scan → Capture → Review ChatGPT proposals → Copy ChatGPT workday prompt**. The button copies the instructions, the current Eastern date, a 7 PM to 5 AM shift window and a fictional JSON example. If clipboard access fails, select the prompt in the text box. Start a fresh shift chat. Confirm the cutoff for any carryover before searching. After Eastern midnight copy the prompt again for the new packet date.

Use only designated fictional inputs during acceptance. Connected Gmail and authorized GitHub can supply evidence and SOP context. Confirm current task history in Ops and provide only permitted redacted context. Keep unclear matches in the chat for follow-up. Separate receipts from deposits and leave settlement or eligibility open until verified. Paste only the resolved JSON into **Paste proposal JSON**. Verify the Eastern date and inspect each change before approving. The scoped task connector is optional.

1. Look up exact IDs/versions by title or saved code. Redact before sharing. Check the evidence and before/after for each item. Open title matches block creation. A historical match needs explicit separate-occurrence confirmation. Similar wording can evade title checks. Never invent an ID. Use the task inspector for other edits or clears.
2. Approve one row at a time. Editing JSON cancels review. Approval expires in 15 minutes. A packet holds 1–20 items and is a review queue, not a bulk transaction. Export contains proposals only. Re-import requires review. Native saves translate into the installed one-task intake contract, using a date-scoped request ref, exact source refs and updated_at for changes. Require the task receipt plus independently read version and attributed journal event. A submitted ref is blocked for this page session. After lost confirmation reconcile against history first. Server replay protection is scoped to the original intake session and payload. A new session is **not** a replay guarantee.
3. Select tasks in SOD review. Check the Eastern date, wording, versioned rows, greeting and recurring work. Prepare and approve natively. Confirm current approved head before relying on it. Copy manually. Use Focus, pause for an interruption, resume, and record the actual performer. In Debrief check Huzy's personal Eastern-day work separately from what others did. A completion timestamp alone is insufficient.
4. Synthetic Demo stores fictional tasks locally. Use only invented details. Managed proposal input is in memory. Closing clears the packet, saved evidence goes into protected operational history, and copies downloaded by the operator require retention controls.

## Access and eligibility

See [OpenAI Help, Connecting custom MCP servers in ChatGPT](https://help.openai.com/en/articles/12584461) and [Apps SDK authentication](https://developers.openai.com/apps-sdk/build/auth/). The Help page lists full custom MCP including writes on ChatGPT web in Business and Enterprise/Edu. Business admins/owners create and publish. Enterprise/Edu can delegate creation through RBAC. Publishing requires admin/owner. Deep research and company knowledge are read/fetch only. Check the actual account, workspace, creation permission, allowed tools, confirmation policy and data controls independently. No eligibility is inferred from Codex or the November Go account report. No plan change is required for the manual path.

Keep three identities separate. Administrative Supabase access is for authorized administration only. The scoped task connector forwards only the verified user's OAuth token with a publishable key. Native staff use ordinary Supabase Auth for approvals and reviewed intake. No service credential, admin fallback, OAuth approval tool or V2 browser bearer relay.

## Proposed compatibility and cutover

Reviewed [pinned V1](https://github.com/huzshk0707/Oaktown-ops/tree/d1c01a334e3c0a2b2c272cedc602569ef5002522) connection and SOD docs, index.ts, auth.mjs, server.mjs, plan-tools.mjs, migrations 20261108071838, 20261116012926, 20261122064143 and 20261122070313, guarded rollback and integration tests. Reuse V1 in place. The installed Staging native plan contract excludes agent actions. Never layer the V1 OAuth schema over it. Historical client/consent counts, Edge version, signing keys, hook state and dashboard configuration are unverified today.

1. Preserve the V1 Site URL `https://huzshk0707.github.io/Oaktown-ops/`, authorization path `/`, native `?authorization_id=…` consent flow, recovery paths and `#/morning` review URL. Keep V1 available even after a future V2 bookmark change. No cross-origin redirects of query strings, tokens or recovery fragments. The [recorded resource](INTEGRATION-STATUS.md) is a source reference only.
2. Before a separately approved test, compare the actual client, issuer, resource, protected-resource and authorization metadata, JWKS, PKCE S256, code grant, refresh token support and rotation, offline scope if required, client type and hook composition. Match the exact callback from the connection management page. Depending on issuer metadata, OpenAI specifies `https://chatgpt.com/connector/oauth/{callback_id}` or `https://chatgpt.com/connector_platform_oauth_redirect`. Never substitute one from historical notes. Keep existing credentials and callback unchanged until independently validated. Require a reachable HTTPS MCP server or authorized tunnel, risk review and tool discovery.
3. Verify ES256/RS256 signature against the same project's Auth JWKS, exact issuer `<project>/auth/v1`, resource audience equal to the full MCP URL, exp, iat, sub and session UUID, client ID, nonanonymous scoped role `oaktown_task_agent` with no login, inheritance or table grants. Confirm active staff Editor/Admin, live unexpired session, client binding, enabled allowlist, unrevoked consent and per-operation capabilities in SQL. Test native and foreign-token denials. Verify session-to-client binding against the actual Auth schema before approval. Do not rely solely on the host's tool annotations.
4. Keep the legacy task-apply and plan-write capabilities disabled for this workflow. Existing V1 approvals and consent routes stay in V1. Only the six tools listed above belong to this candidate.

The scoped CI suite uses a private-socket disposable cluster. It exercises the assembled handler with signed synthetic JWTs and maps the HTTP boundary to PostgreSQL under the dedicated role. Chromium exercises native review and SOD. No live account, hosted deployment or actual consent is inferred.
