# One address for Oaktown Ops

## Approved now · paused page only

The Cloudflare operator can publish [this standalone Worker](https://github.com/huzshk0707/Ops-2.0/blob/19bf3052b1bd642d17e084423c6e05ecec1f55ac/scripts/hosted/sign-in.mjs). Select the account hosting `oaktown.rentals10.workers.dev`. Confirm that the separate name `oaktown-ops` is free. If taken, check ownership and report back before replacing anything.

Create a module Worker on workers.dev with just that file. Leave its bindings and custom routes empty. Keep rentals, Pages, Supabase, ChatGPT and all tasks unchanged. Verify HTTPS GET / shows “Sign-in is paused”, POST /native-api/login with an empty body returns 405 and GET /index.html returns 404. Report the actual URL. The page cannot collect credentials. It can stay at this address through the next steps.

## Prepared for later · requires separate authorization

1. Check whether the existing app in ChatGPT can run write tools with confirmation. The operator's current V1 inventory does not include `submit_task_proposal`. No change to the existing app or OAuth is needed for this check.
2. Follow [the recovery and native read steps](MANAGED-LAUNCH.md#install-in-order) before installing the missing managed functions. Verify the read contract on a restored copy. The hosted build can start with the native staff reads alone. Preserve V1 throughout. Compare the live board at that time, including completed tasks and already archived records.
3. For an approved connected build, use Node 22+, `npm ci`, `npm run test:hosted`, `npm run build:hosted` and `wrangler deploy --dry-run --config wrangler.ops.jsonc`. Confirm the target and retain the paused Worker version for rollback. This package uses the same private Command Deck entry as the desktop app. Only `build/ops-assets` is the asset directory. The Worker runs before assets. Configure the Worker through Cloudflare with these runtime values only after approval.

   | Setting | Value |
   | --- | --- |
   | OPS_ORIGIN | Exact verified https origin without a trailing slash |
   | OPS_SESSION_SECRET | Fresh 32 random bytes encoded as 64 hex characters, kept as a Worker secret |
   | OAKTOWN_NATIVE_PUBLIC_KEY | Existing project publishable key, set on the Worker |
   | OAKTOWN_WORKDAY | Omit for read-only access |

   The first three settings and ASSETS are required for connected mode. The hosted app rechecks the current Supabase user and staff role. It keeps the short-lived access token in an encrypted HttpOnly cookie, with one active sign-in per browser profile. Each device signs in separately. The existing 15-minute snapshot deadline applies. Closing the page ends local work. No database password, service role, refresh token, Brain sync, financial connection or ChatGPT credentials are needed by this Worker. To pause access, restore the standalone version and invalidate the session secret.
4. After approval for the remaining [workday prerequisites](MANAGED-LAUNCH.md) including the performer guard, reviewer grant and [pending-only connector](CHATGPT-WORKDAY.md), the operator can set OAKTOWN_WORKDAY to `approved`. The database still controls each capability. Verify the full flow on an isolated copy first. Do not archive tasks to test connectivity. Obtain separate approval for any shared-board opening. Recount and compare the exact IDs and versions immediately before that review. Preserve rollback and stop on changes.
5. After the approved switch, refresh the existing ChatGPT app and verify `submit_task_proposal` is exposed and direct write and plan submission tools are absent. One real instruction should produce a pending proposal, then one saved task only after staff approval. If the app cannot expose the tool, the existing paste-to-review flow remains available. Do not resubmit an uncertain delivery.

No database installation, connector switch, archive, production login or live deployment is performed by the build or tests.

## Board settings and optional staff reads

For daily work, leave task editing on. The header and footer report the current task permission. Refresh when records change or the Eastern day rolls over. The performer profile controls work attribution separately. Board settings shows property editing, lead record access and the optional services separately.

On a preserve-board installation, preview opens a review ticket. Cancel leaves the board unchanged. Confirming a pause stops V2 task editing and retains the shared tasks. Resume after maintenance. The older launch archive and reversal are separate recovery actions. This branch does not install the preserve-board database functions. Reconcile with the deployed private source before any release.

- Portfolio reads the authorized property directory. Leases & Renewals separates lease dates from actual cases. Listings & Leads loads the current register for the selected property using the existing operations or source grant. Related tasks never count as a saved lead or renewal case.
- The optional Financial Schedule reader requires an approved register, existing portfolio grant, matching property IDs and entities, and TLS connectivity to the existing database. Only an authorized operator can configure the Worker variable `OAKTOWN_FINANCE_READ` as `approved` and the Worker secret `OAKTOWN_REGISTER_PASSWORD` for the dedicated `ops_register` role. The hosted reader disables editing and exports. No other database credentials are used. Test connectivity separately on an isolated deployment before enabling. A missing configuration shows disconnected. A denied or invalid read shows unavailable.
- Secure Vault accepts an optional private `OPS_VAULT` service binding to an independently authenticated and audited Secure Records service. It must implement the search contract at `https://vault.internal/private/records` and verify the original staff token and grant. The development harness is fictional only. This branch provisions no service. The deck requests one exact property or unit and returns device type, unit and status only. No codes, document contents, identity numbers or reveal actions are included.
- Before deciding to import anything, compare authorized counts with the source inventory by category. Record missing services, denied reads and zero results separately. Do not upload source files or private patch contents to the public repository.

Run `npm run build:hosted` and `node --import tsx scripts/hosted/verify-board.mjs` for a Chromium rehearsal with intercepted fictional responses. The disposable database suite checks the optional read against a local register. These tests do not verify live grants, connectivity or counts.
