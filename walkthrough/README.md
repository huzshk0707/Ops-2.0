# Oaktown move-out walkthrough

This optional mobile companion is independent of the Command Deck. It never connects to the Ops database or sends messages. Only fictional examples live in Git. No GitHub Pages deployment is needed.

## Try the interface

Open a downloaded copy of `Index.html` in a browser that supports IndexedDB and local storage. Choose the three-bedroom example, confirm its layout and add a hallway. Record a short clip or choose an existing file, type an optional note, then save and continue. The standalone preview stores media on this device and makes no Drive calls. Use harmless test media. The HTML file itself contains no uploaded files. Clearing browser data will remove device drafts.

Test the isolated client and mock service with Node 22 or newer from the repository root.

```sh
node --test walkthrough/walkthrough.test.mjs
```

## Private owner test

Create a **standalone** Apps Script project under the account that owns the inspection folder and tracker. Copy `Code.gs` into the project. Add an HTML file named `Index` and copy `Index.html` into it. Alternatively, use the locally assembled single-file private version with embedded markup.

In the private project only, replace the null SETTINGS value with an object containing `sheet` (spreadsheet ID), `folder` (master folder ID), and `units` (an array). Each record holds a unique string `id`, `address`, `unit` and `city`, plus optional numeric `bed` and `bath`. Use empty strings for blank units. Never commit that object, evidence, generated private bundles or credentials.

Select **Deploy → New deployment → Web app**. Choose **Execute as me** and **Only myself**. Review permissions as the owner. If the Drive API is disabled, use the project's approved Google Cloud settings to enable it before uploads. Keep this private. Wider staff access requires a separate access design and review.

The app uses the existing spreadsheet and root folder. The first recorded area creates a separate **Walkthroughs** tab. No changes to the Form, its response tab or its submission trigger are required. Each area is linked to its files by Drive ID, unit, inspection ID and area ID. Confirmed layouts are reused from tracker rows on subsequent visits. New custom units and inspection history are device-specific. A finished inspection gets completion dates on its rows. The device preview has its own storage and never automatically imports into the Google copy.

## Acceptance

1. Use a test unit and a harmless short video. Confirm file size and playback in the expected property folder. Confirm the room and note on a single matching row.
2. Try multiple clips, a photo, an extra area, half bath, and a missing area. Check the summary. Changing units must start a separate checklist.
3. Interrupt a longer upload, return to that browser and retry. Check the original bytes and that there are no duplicate tracker rows. Keep original media until verified. A completed file can remain in Drive if the tracker update is interrupted. Reopen the draft and retry.
4. Verify a different account cannot open the app. Leave the original Form available during acceptance.

Files use 3 MiB chunks through Apps Script into private Drive resumable sessions, up to ten files per room and 1 GiB per file. Phone storage, Apps Script quotas and network conditions can limit large transfers. The app reads the server's confirmed byte count on retry. Keep the page open while sending. Device-only testing, mock service tests, and live mobile acceptance are separate checks.

## No-Gmail guest links (separate project only)

Do not change the existing owner deployment or Form. Set up a **separate** Apps Script project with a single verified unit in the private configuration, the approved spreadsheet and folder, and a private script property named `GUEST_LINK`. Set `GUEST_MODE = true` only in that separate project. Keep the GitHub configuration null and guest mode off.

The property value is JSON with `hash` (lower-case SHA-256 hex of a cryptographically random 32-byte token encoded as 64 lowercase hex characters), `job` (a separate random 16-byte value rendered as 32 lowercase hex characters; use a fresh value per inspection), `unitId` (the verified private unit ID), and `expires` (UTC Unix epoch milliseconds; max 72 hours ahead). The owner-only project must never receive this setting. Launch the guest project as the deploying user with anonymous web app access. Send the `/exec#key=<token>` URL privately, never log or commit it, and never send it to staff before signed-out acceptance. Opening the bare URL must load only the shell; guest RPCs must deny it without the token. Remove `GUEST_LINK` to revoke it. The link is a bearer credential: a forwarded copy works until expiration or revocation. Browser drafts are device-specific.

Guest scope is one inspection and one unit. The property list and other inspections are not available. Limits: 24 areas, up to 10 attachments per area and 40 per inspection, up to 1 GiB per file and 3 GiB reserved across the link. The existing tracker and Drive ACLs are not changed. Test real signed-out mobile upload and denial without a valid link before handoff.

### Permanent private bookmark

In the guest project only, set the private grant to `{"hash":"...","permanent":true,"expires":null,"id":"...","unitId":"..."}`. Use a fresh random 32-hex ID instead of the expiring grant's job field. The URL uses the same `#key=` format and does not expire automatically. Only provide it to the intended recipient; a forwarded copy works until the owner removes or replaces the grant. Each new inspection gets a separate server-issued ID and can be edited for seven days. Up to four new inspections per day, at most 30 currently writable, each retaining the same upload limits. The bookmark remains valid for new inspections beyond these draft windows. This one-unit test is not a broader staff rollout; confirm access scope and a signed-out phone media upload first.

### Approved roster on a permanent bookmark

Add `"allUnits":true` to the private permanent grant only when the owner has approved the configured roster for the key holder. Keep `unitId` pointing to the original test unit so any previously opened legacy test inspections still resolve. A new inspection is bound server-side to the selected unit ID, and cannot be retargeted by editing an address or sending another unit's media. Do not put the private roster in source control or change Drive or Sheets sharing. The bare URL still denies access.
