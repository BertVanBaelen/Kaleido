# The rest of V1: backups, export, erasing and passkeys

**Goal:** finish phase 5 for 0.6.0, on top of [other users](2026-12-23-users-design.md). The owner picked export and passkeys, and asked on 2026-12-23 to build the remaining features before releasing.

**Not included:** insights (they need weeks of logs), importing an export, an install guide, deleting the user itself (the add-on options decide who exists).

## Approaches

- **Backups.** (1) Only `backup: cold`: Home Assistant stops Kaleido for a few seconds, so the copy is always whole. (2) Also daily copies of our own (chosen by the owner on 2026-12-23): they help against a mistake or a damaged database and are easy to copy elsewhere, but not when the disk fails. An external backup location in Home Assistant remains the advice for that.
- **Export.** (1) A server endpoint. (2) Built on the device (chosen): every device already holds the whole journal, unsent changes included, so the server needs nothing new and it works without a connection.
- **Passkeys.** (1) `@simplewebauthn/server` with the browser's own JSON functions (chosen). (2) Its browser package too: only needed for browsers older than about spring 2025, which keep the email code.

## Backups and headers

- `backup: cold` in the add-on configuration.
- Once a day a copy made with `VACUUM INTO`, checked at start and every hour, in the add-on's own folder (`addon_config`, `/config` in the container). The last 14 are kept; other files there are never touched.
- The folder is part of Home Assistant backups on purpose: restoring one empties the folder first, so leaving it out would delete the copies.
- Going back: a file named `restore.db` replaces the database at the next start. It is renamed first, so it never happens twice; refused when it is damaged, not Kaleido's or from a newer version; and the previous database is kept in the folder.
- All restored sessions are expired, not revoked: nobody who was signed out gets back in, and devices keep what they had not sent yet. Reminders stop until a device signs in again.
- Every answer gets a content security policy that only allows Kaleido's own files, plus `nosniff`, a same-origin referrer policy and a ban on framing. HSTS is left to Cloudflare, which owns the public HTTPS name.

## Export

- Settings → "Export data": first a sync, then a choice between a table (CSV) and everything (JSON).
- CSV: one row per log and per day note, sorted by date, with a BOM and the separator that Excel expects for the chosen language (`;` in Dutch, `,` in English). Text that Excel would run as a formula gets an apostrophe in front.
- JSON: `version: 1` with categories, statuses, reminders, logs and day notes, exactly as stored.
- The file is ready before the last tap, because iOS only opens its share sheet directly from a tap. Elsewhere it is a normal download.
- Without a connection it still works and says that changes from other devices may be missing.

## Erasing the journal

- Settings → "Erase journal": an explanation, then an email code, then it is gone. The code proves that the owner of the mailbox wants it, not someone who found an unlocked phone.
- Removes categories, statuses, logs, notes, reminders and push subscriptions of that user only, and signs them out everywhere, so every device drops its copy. The user and passkeys stay; signing in again starts empty. The daily copies and Home Assistant backups still hold the old journal for a while; the app says so.
- A day note that another device never got to send can still arrive after that device signs in again.

## Passkeys

- Added and removed in Settings, used from the sign-in screen without typing an address. The email code always keeps working.
- User verification (face, finger or PIN) is required, because a passkey replaces the code.
- The relying party is the host of `public_url`; another host means new passkeys.
- Challenges live in memory for five minutes and work once. A restart only means trying again.
- A passkey works only while its user is allowed. Removing an address, or changing `owner_email`, also removes the passkeys, like it ends the sessions.
- Adding one asks for no fresh email code: someone holding an unlocked, signed-in phone can already read everything. The list in Settings shows what was added and when.
- The device compares the passkey's user with whose unsent changes it holds, and asks before those are lost, as with an email address.
