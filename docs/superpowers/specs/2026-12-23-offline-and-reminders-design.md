# Offline, sync and reminders (Phases 3 and 4)

Status: built together at the owner's request, 2026-12-23. The owner asked to start building right away, so
the calls below are the builder's; the rules they implement come from
[Business rules](../../business-rules.md), the sync contract in [Architecture](../../architecture.md)
and the owner's Whimsy canvas (screens 8 to 11).

## Intent

Logging a day works anywhere, also without a connection, on more than one phone, and nothing entered is
silently lost. A reminder per category arrives at the chosen time, unless that day is already logged.

**Would make this a failure:** an entry that disappears without a word; a pending entry that looks
synchronized; two reminders for one moment; a reminder hours late; an app update that throws away what is
being typed.

**Not in this change:** offline changes to categories, order, reminders or language (they need a
connection, as decided); a setting to change the time zone; passkeys, export, account deletion, backups
(Phase 5).

## Approaches

1. **Local-first with an outbox (chosen).** The device keeps what the server confirmed, plus a list of
   its own unsent changes. Screens show one laid over the other. Discarding a change is deleting it from
   the list, and new server data can never overwrite an unsent edit.
2. Cache API responses in the service worker and replay failed requests. Less code, but no conflict
   detection, and a cached month says nothing about months not opened before.
3. A sync library or CRDT. Far more than one person's daily log needs.

## Sync

**Version instead of revision number.** Every change to a log or day note is a _mutation_ with an ID made
by the device. A record's `version` is the ID of the mutation that last wrote it, and the feed cursor is
the ID of the last mutation. Because IDs never repeat, a restored backup is noticed by itself: the
server does not know the device's cursor and sends everything again. This replaces the separate "sync
epoch" and number-based revisions in the architecture proposal.

`mutation(rev INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE, user_id, created_at)` orders the feed.
`log` and `day_note` get `rev` (the mutation that last wrote the row). A removed log keeps its row with
`deleted_at` set and its note cleared; a removed day note keeps its row with an empty note.

**`GET /api/sync?cursor=<id>`**

```jsonc
{
  "cursor": "…", // send back next time
  "full": false, // true: unknown or missing cursor, replace everything
  "timeZone": "Europe/Brussels", // or null
  "smartReminders": true,
  "categories": [
    {
      "id": "…",
      "name": "…",
      "prompt": "…",
      "attribution": "today",
      "archived": false,
      "statuses": [{ "id": "…", "name": "…", "score": 0, "retired": false }],
      "reminder": { "time": "21:00", "days": "1111111", "enabled": true }, // or null; Monday first
    },
  ],
  "logs": [
    {
      "id": "…",
      "categoryId": "…",
      "date": "2026-12-23",
      "statusId": "…",
      "statusName": "…",
      "score": 0,
      "note": null,
      "version": "…",
      "deleted": false,
    },
  ],
  "dayNotes": [{ "date": "2026-12-23", "note": "", "version": "…" }], // empty note: removed
}
```

Categories always come in full: there are few and they carry no version. Replaces `GET /api/journal`
and `GET /api/days`. The device works out today, default dates and streaks itself.

**`PUT /api/days/:date`** is one mutation, applied completely or not at all:

```jsonc
{
  "id": "<mutation id>",
  "log": {
    "categoryId": "…",
    "base": "<version or null>",
    "value": { "id": "…", "statusId": "…", "note": null },
  },
  "dayNote": { "base": null, "value": "text or null" },
}
```

`value: null` removes. Answers: 204; 409 `{ "error": "conflict", "parts": ["log"] }`; or a validation
error as before. A mutation ID the server already has answers 204 and changes nothing. A part is
accepted when its `base` is the current version, when both sides have no record, or when the stored
content is already the same. Replaces `DELETE /api/days/:date/logs/:categoryId`.

**On the device** (IndexedDB, no library): `logs`, `dayNotes`, `outbox` and `meta` (cursor, categories,
session). Saving writes one operation to the outbox and returns. Its `base` is the version the
form showed, which can be the ID of an earlier unsent operation; a chain then needs no rewriting when the
server confirms. If something newer arrived while the owner was typing, the server reports a conflict.

**Sync round:** send operations in order, then fetch the feed. One at a time across tabs (Web Locks).
Runs at start, on opening a screen, on return to the app, on reconnect, after a save, on "Try again", and
with growing pauses while something is unsent.

| Answer                       | What happens                                                                                                                 |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 204                          | The operation moves from the outbox to the confirmed records in one step.                                                    |
| No connection, 5xx, 429, 403 | Stop, keep everything, try again later.                                                                                      |
| 401                          | Pause. Screens and saving keep working; a notice asks to sign in again.                                                      |
| 401 `revoked`                | Signed out elsewhere: confirmed records are removed from the device, unsent ones stay for the next sign-in by the same user. |
| 409 conflict, 4xx validation | The operation is _blocked_ with its reason. Later operations on the same record wait; the rest continues.                    |

**A blocked operation** is shown with both versions. "Keep mine" sends it again on top of the server's
version; "Keep the other" drops the parts that conflict, also from later operations on that record.
A refused status or archived category offers Change, Try again and Discard. A new save on the Log page
replaces a refused (not a conflicting) operation on that record.

**Notice under the header:** nothing when all is well; no connection (with the number
waiting and "Try again"; also when the server cannot answer), sending (only after a second), changes that
need a choice, or sign in again. The calendar's day card
also says that a day still waits.

**Signing out** first tries to sync. If something is still unsent it asks before discarding it. It needs a
connection, as now. Then the device's data and push subscription are removed.

## App shell and updates

A hand-written service worker. `vite build` fills in the file list and a version. It precaches the shell
and answers every page load from it, so the app opens offline; API requests are never cached. A new
version waits. It is applied at the next start before anything is typed, or when the owner taps
"Refresh" in the message that a new version is ready. The page never reloads by itself.

## Reminders

`reminder(category_id PRIMARY KEY, time 'HH:MM', days '1111111', enabled)`. "Smart" is one switch for the
account (`users.smart_reminders`), as on the canvas; this replaces the proposed flag per category.

| Request                            | Body                                                                  |
| ---------------------------------- | --------------------------------------------------------------------- |
| `PUT /api/categories/:id/reminder` | `{ "time": "21:00", "days": "1111100", "enabled": true }`             |
| `PUT /api/smart-reminders`         | `{ "enabled": true }`                                                 |
| `GET /api/push`                    | answers `{ "publicKey": "…" }`                                        |
| `PUT /api/push`                    | `{ "endpoint": "https://…", "keys": { "p256dh": "…", "auth": "…" } }` |

- The server checks every 30 seconds which reminders are due in the user's time zone. A skipped local
  time becomes the first minute after the gap; a repeated one counts once, the first time. After 30
  minutes an unsent reminder lapses.
- Smart: no reminder when the day it asks about is already logged on the server.
- `reminder_dispatch(category_id, occurrence, endpoint)` is written before sending, so a restart never
  repeats one. A failed send clears it, so the next check tries again within the 30 minutes. Endpoints
  the push service reports as gone are deleted.
- A subscription belongs to a session. Signing out, on that device or everywhere, stops its reminders; an
  expired session does not.
- The message is the category's name and its question, as on the canvas. The push service only sees
  encrypted bytes; notes and statuses are never sent. It does show on a lock screen.
- A tap opens Log for that category and day. An app that is already open keeps its unsaved input and
  asks first, as the calendar links do. After signing in again the same page opens.
- VAPID keys are made at the first start and kept in the database.

## Screens

- **Settings:** a row "Reminders" with "2 of 3 active", above Language.
- **Reminders (`/reminders`):** title and intro; if this device cannot or may not receive notifications,
  a card that says why and what to do (allow, install on the home screen first, blocked in the phone's
  settings); a card per active category with name, question, switch, and a large time button with the
  days; a card for "Smart reminders"; the time zone used.
- **Time sheet:** hour and minute with up and down buttons (minutes per five), seven day buttons, Save.
- **Category editor:** a row "Reminder" with "20:00 · Every day" or "Off", which opens the same sheet.
- **Conflict sheet:** opened from the notice, see above.

First defaults when switching on: 21:00 for a category about today, 09:00 for one about yesterday, every
day.

## Checking it

Tests for: version checks, replay, atomic save, tombstones, restored database, outbox chains, conflict
choices, clock changes, grace period, suppression, one dispatch per occurrence, sign-out. Then one session
in a browser with two installations: offline start, edits on both, conflict, refusal, expired and revoked
session, update while typing, reminder screens at 320 to 430 px. Delivery to a real iPhone and Android
phone is the owner's check.
