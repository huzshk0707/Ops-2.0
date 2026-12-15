# Managed connection · private operator runbook

Start with the [consolidated launch checklist](MANAGED-LAUNCH.md). This reference covers the initial read-only connection, finance and SOP prerequisites.

Development candidate for the [approved assignment](https://github.com/huzshk0707/Ops-2.0/blob/be2281f85838a23fcd4729e923cf7bfbe581a879/builder-prompts/managed-real-data-connection.md). This supersedes the missing-runtime notes in Phase 6B and 6C. Only the planner and authorized operator can approve the exact installation, grants, reconciliation and activation. One acceptance session follows preparation. Keep all evidence, SQL results, manifests, workbooks, secrets, backups and exports in restricted encrypted storage outside GitHub, CI, public previews, logs and chat.

## 1. Freeze and compare

- Pin the reviewed PR commit. Use a clean private checkout, Node 22 with current patches and `npm ci` from the lockfile. Run `sha256sum -c docs/sql/managed/SHA256SUMS` from the root. The list includes preflight and containment. Never run the whole list as migrations.
- Compare [catalog](../scripts/phase6b/catalog.sql) in a read-only transaction to the planner's existing checkpoint. Retain results privately. Check table and column types, valid constraints, RLS and effective table, column, routine, inherited and PUBLIC permissions. Confirm the same production project, active staff role enum, native Auth issuer, authenticated audience, session IDs, expiry, client separation, task-agent restrictions, original RPC signatures, microsecond versions and the absence of conflicting managed objects. Stop for drift. Existing addressees remain unverified. No performer migration is assumed.
- Verify that the installation principal can own the narrowly scoped functions, compare counts across existing policies, inspect active Auth sessions and take the specified share locks. Review default privileges, trusted schema ownership, fixed search paths and PostgREST schema exposure. Expose only public RPCs. Keep all three new private schemas out of the exposed list. Never replay historical V1 migrations or install staging relationship constraints here.

## 2. Recovery before changes

Capture a fresh managed restore point with retention and operator access verified. Take an encrypted, access-restricted logical backup of definitions, grants, policies, V1 data, identities and relationships, audit journal, documents and receipt history, including existing private evidence. Inventory provider-managed Auth and Storage objects separately. Record the recovery time, SHA-256 checksums, coverage, key custody and rollback owner privately. Restore into an authorized isolated recovery environment with outbound actions disabled. Compare counts, canonical IDs, versions, grants, links and journal continuity. Verify a representative read and record restore time. Stop on any discrepancy. Never copy production to staging. Rehearse application changes separately on synthetic fixtures.

## 3. Native staff reads first

1. After recovery approval install only [01_native.sql](sql/managed/01_native.sql). Refresh the API schema cache if required. No V1 table, role, policy, function or data is replaced. Definer helpers validate an existing session and compare collection counts. The actual data query runs as the authenticated caller with RLS. The phase 6B projection adds the existing bill model fields and an allowlisted audit stream.
2. On a trusted operator-only workstation, inject only `OAKTOWN_NATIVE_PUBLIC_KEY` from private process configuration. Use a clean browser profile and local terminal. No environment file, cloud forwarding, tunnel, LAN sharing, proxy or deployed server. Run **`npm run managed`** and open **http://127.0.0.1:4198**. The ordinary build stays synthetic. Sign in using the existing native staff email and password. Sign out explicitly, then stop with Ctrl+C.
3. The Node process pins `https://wjdzaexhhjsjtdgxivyw.supabase.co`, refuses redirects and checks the Supabase user endpoint and authenticated RPCs before trusting the session. No browser Supabase token, task OAuth or refresh-token persistence. One in-memory session at a time. Revalidation runs on requests, focus and 30-second heartbeats. Refresh before the 15-minute snapshot limit or earlier session expiry. Refresh discards local drafts. Access loss clears the workspace.
4. Compare the private read with the planner's V1 counts, several exact UUIDs, archived and open task versions, unit and whole-property cases, tenancy, lease, journal, reference and reminder links. A missing collection, RLS mismatch, broken link, over 5,000 records per collection or over 1,000 renewal updates fails closed. Review larger sources before enabling access. Renewal watch requires an applicable dated case. The directory retains the other cases. Notice names must be entered manually. Operations and bill reminders remain read-only. Use V1 for actual operational changes, SOD approval and EOD while performer attribution is unverified.

## 4. Add only approved capabilities

Install the unchanged [Phase 6C schema](../scripts/phase6c/candidate.sql) once on the same existing database, then [02_register.sql](sql/managed/02_register.sql). Both gates start false. Pre-provision the following separate restricted logins through approved DBA controls before 02. No role creation or passwords are in the packet. Require LOGIN, NOINHERIT, no memberships, ownership, CREATE, table privileges, superuser, replication, role/database creation or RLS bypass. Audit effective PUBLIC grants first. No privileged fallback. Permit only private connections to `db.wjdzaexhhjsjtdgxivyw.supabase.co:5432/postgres` with hostname and CA verification. Ensure direct endpoint routing and approved trust chain. Never disable TLS verification.

| Login | Private process variable | Only intended operation |
| --- | --- | --- |
| ops_register | OAKTOWN_REGISTER_PASSWORD | Portfolio read and own update receipt |
| ops_export | OAKTOWN_EXPORT_PASSWORD | Approved export read |
| ops_reviewer | OAKTOWN_REVIEWER_PASSWORD | Append reviewed version |
| ops_lookup | OAKTOWN_LOOKUP_PASSWORD | Single scoped Brain financial answer |
| ops_opening | OAKTOWN_OPENING_PASSWORD | Temporary opening and independent closed-gate verification |

These are trusted server credentials. Keep each in a protected operator process, never in client configuration. The gateway binds verified native claims transaction-locally. SQL rechecks session, role, membership, requested capability and expiry. No SQL or identity parameter is accepted from the browser. Each login receives routine execution only. Supply only approved credentials, at least 16 characters each. The launcher refuses opening credentials.

Install [03_guidance.sql](sql/managed/03_guidance.sql) separately when approved. Its cache starts empty. Validate the existing private allowlist, approved commits, source and projection digests using [the reviewed preparation contract](../scripts/brain-review.mjs). Only publish explicitly reviewed staff workflow projections with provenance, review and sync dates and expiry within 30 days. No raw files, balances, credentials or personal records in guidance. The existing SOP rail rejects expired, ambiguous and revoked results. No automated sync or new MCP permission.

## 5. Reconcile and initialize once

Use the planner's existing source archive and private crosswalks. Reconcile changes against current V1 IDs and exact versions. Use separately authorized V1 review paths for operational corrections. Re-read changed versions. Never clone properties or import V1 wholesale. Keep pending figures absent, document unclear groups, release evidence, parcels, ownership and dates, and exclude unverified rows with a reason.

Prepare a private JSON manifest following [Book and field definitions](../src/finance/register.ts) and [the fictional test](../scripts/managed/test.mjs).

- `actor` is the native reviewer UUID, `request` a new UUID, `expectedRevision` zero, `digest` lowercase SHA-256 of the exact original XLSX, `propertyVersions` a UUID-to-original timestamp map including full precision and offset.
- `book` has version 1, empty history, property, loan and links arrays. Use one canonical property per UUID, one facility per obligation ID with explicit group, and one collateral link per pair. Match entity exactly. Each approved field has source, reason and ISO asOf proof. Each collateral link needs proof. Decimal amounts use two digits after the point. Omit unknown amounts. Never infer an allocation.
- `mapping` keys are physical row numbers with property UUID and optional loan ID for reviewed legacy matches. `excluded` maps physical rows to short explicit reasons. Preserve the complete source even when excluding a row. The preview checks row coverage and shared obligations. Keep the crosswalk frozen through verification. One visible sheet, 4 MB file and manifest limits each, under 256 ZIP entries, 16 MB actual expansion, 3,000 rows, 80 columns. Stop for unsafe archives or unsupported layouts. Resolve formulas, hidden data and notes privately before approval.

Use a separate private process with the publishable key, `OAKTOWN_NATIVE_EMAIL` and `OAKTOWN_NATIVE_PASSWORD` supplied by the secret manager. Never pass passwords on the command line. Redirect output directly to restricted files. The shell variables below identify private paths and the approved fingerprint.

```sh
umask 077
node --import tsx scripts/managed/opening.mjs review "$MANIFEST" "$XLSX" > "$PRIVATE/review.json"
```

Compare the exact plan, fingerprint, source digest, actor, property versions, source row numbers, exclusions, pending fields, dated proofs, shared facilities and unique totals with the original. Reject discrepancies. Freeze the reviewed bytes. The fingerprint binds the proposal. Independent approval comes from a separate operator-controlled ticket.

After explicit opening approval only, the planner verifies empty finance tables and both gates false. Authorize the active editor/admin in `ops_finance.permissions` with short `expires`, portfolio, can_review and can_initialize. Insert a single `ops_finance.opening_ticket` for that actor and exact fingerprint with expiry within 15 minutes of issuance. Use a private parameterized operator transaction. Inject only the additional opening password for the following commands.

```sh
node --import tsx scripts/managed/opening.mjs initialize "$MANIFEST" "$XLSX" "$FINGERPRINT" > "$PRIVATE/opening.json"
node --import tsx scripts/managed/opening.mjs verify "$MANIFEST" "$XLSX" "$FINGERPRINT" > "$PRIVATE/verified.json"
```

Initialization archives the original bytes, stamps actor and time, consumes the ticket and clears can_initialize in the same transaction. It leaves both gates closed. On uncertainty use **verify only** with the same inputs. Compare the independent receipt, archived digest, complete approved book, links, row counts, exceptions and totals. Verify no V1 changes. Remove temporary grants, disable the opening login and clear the opening environment. A committed discrepancy requires separate append-only correction approval.

## 6. One managed acceptance and controlled activation

- After reconciliation approval set only `gate.enabled` true for the reviewed acceptance window. Restrict access by short-lived permissions for the approved actors. Portfolio permits the full register. Export additionally requires can_export. Single-property lookup independently requires current brain_until, the exact property_ids entry and every linked loan_groups entry. Check dated lender, payment, frequency, balance, pending states and denied neighboring IDs. No portfolio access is implied by lookup.
- Restart the launcher with approved read credentials. Check native sign-in, identities, focus, linked tools, manual notice review, document output, renewal history, approved SOP, restricted schedule and separately approved export. Compare the downloaded workbook against source totals and current revision. Check viewer denials and sign-out. Keep exports private.
- Only after separate write approval enable `gate.reviews`, grant can_review to the authorized portfolio editor/admin, provide the reviewer credential and set `OAKTOWN_REVIEW_WRITES=approved`. Review the exact change, affected group, evidence date and request before confirming once. Recover uncertain outcomes using **Check receipt** with the original request. Reconcile stale reviews against a fresh snapshot. Never resubmit an uncertain write blindly. Use fictional fixtures for destructive or race tests.
- Operational writes and performer-gated EOD require [separate reviewed permissions](MANAGED-LAUNCH.md). Bulk workbook replacement, real-time sync, task OAuth expansion, REI Hub posting, Secure Records activation and full lease export remain outside this connection.

## Containment

Stop the launcher and new requests, drain in-flight operations and preserve request references. After approval run [90_contain.sql](sql/managed/90_contain.sql) against only this installation. It closes gates, revokes candidate access and preserves original records and receipts. Continue V1. Reconcile any in-flight receipts privately. Investigate damage using isolated recovery and compare later journal entries before any separately authorized restore. Re-enabling requires a fresh review. Never drop the register or replay installation over an existing schema.
