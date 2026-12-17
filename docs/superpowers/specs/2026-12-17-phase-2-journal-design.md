# Phase 2: Daily journal and category calendar

Approved by the owner on 2026-12-17.

## Intent

Let the owner record a day per category in a few taps and see difficult and unrecorded days at a glance, online. Phase 3 adds offline support and sync; Phase 4 adds reminders.

## Goals

- **First run:** when the owner has no categories, offer the templates as editable cards. Each can be included or skipped and edited (name, prompt, attribution, statuses and scores) before one explicit save. Nothing is created silently. The templates are created in the active language.
- **Categories:** list active and archived categories with their score scale. The category editor covers name, prompt, `today`/`yesterday` attribution, order (move up/down) and archive/restore. The status editor covers label, score 0–100 (Ionic range, green→red), retire/restore, and a visible resulting order.
- **Log:** pick one active status for a category and date, with an optional category note and a separate day note, saved atomically. The selected status snapshots its label and score. A note-only edit keeps the snapshots. Backfill is unlimited, never past the category's default date. Removing a log asks for confirmation and keeps the day note. Archived categories are read-only until restored.
- **Calendar:** pick a category and a month. Cells are coloured from the stored score snapshot, and unrecorded and future days look different from any status. A day card shows the status, the category note and the day note. Tapping a past or current day opens the log for exactly that date.
- **Time zone:** the owner's IANA time zone is stored on the server. It is initialized once from the first device that loads the session and determines "today".

## Non-goals

Offline storage, outbox, revisions and conflicts (Phase 3). Reminders and the reminder shortcut (Phase 4). Export and deletion (Phase 5). Aggregate scores. Desktop layout.

## Templates (proposed scores, reviewed in the first-run screen)

| Category (NL / EN) | Attribution | Statuses with score                                                                                                |
| ------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------ |
| Slaap / Sleep      | yesterday   | Goed geslapen / Slept well 0 · Onrustig / Restless 50 · Te laat naar bed / Late to bed 75 · Te kort / Too short 90 |
| Eten / Food        | today       | Gezond / Healthy 0 · Oké / Okay 40 · Veel snacks / Lots of snacks 75 · Overgeslagen / Skipped 90                   |
| Sporten / Exercise | today       | Getraind / Trained 0 · Wandeling / Walk 25 · Rustdag / Rest day 50 · Niet bewogen / Didn't move 90                 |

The owner chose not to add a Water template.

## Approach

Extend the existing Fastify + `node:sqlite` server with one migration and a `journal` route module. Validate requests with Fastify JSON schemas, and keep the pure date and colour rules in small tested modules shared by name, not by package. The client creates IDs (`crypto.randomUUID`) so Phase 3 can reuse them. The UI uses Ionic list, segment, range, modal, alert and toast components; only the month grid and the score swatch are custom. Rejected: a client-side store with sync now (Phase 3 scope), and a generic REST layer per table (more code, and no atomic log + day-note save).

## Decisions left to the builder

- Note length limit: 2000 characters per note; category and status labels: 60 characters; prompt: 120 characters.
- Colour interpolation: oklch from green through amber to red at fixed lightness per theme, with the label always shown next to the colour.
- Status order: by score, then by creation order.
