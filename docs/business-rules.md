# Business rules and domain model

**Basis:** the supplied analysis defines one status per category/date, date attribution, optional separate notes, a stored 0–100 score, server scheduling, offline logging and historical preservation through category archiving. Where the sources do not specify outcomes, the following rules are proposed V1 behavior, not user-confirmed decisions.

## Records and invariants

| Record | Identity and important fields |
| --- | --- |
| Owner | One configured owner email; IANA time zone; preferred language (`nl`/`en`), theme mode (`system`/`light`/`dark`) and palette; account lifecycle status. Sessions, passkeys and pending email challenges are separate operational records. Preferences change online only, like other configuration. |
| Category | Client-generated ID; owner, name, logging prompt, sort order, archived state, date attribution (`today` or `yesterday`). Only the single daily status category type is supported in V1. |
| Status | Client-generated ID; owning category, name, integer score from 0 through 100, retirement state. An active category needs at least one selectable status. Trim labels and reject equivalent status labels within a category; allow tied scores, displayed in a stable order. |
| Log | One active log per owner + category + attributed local date. Client-generated ID; selected status, status label and score snapshots, optional category note, `manual` source and timestamps. |
| Day note | One note per owner + local date, separate from all category logs. Clearing it removes it; deleting a category entry never deletes a day note. |
| Reminder | At most one rule per category: local time, selected weekdays, enabled flag and smart suppression. Propose a per-category smart flag; the notification screen may provide a bulk switch without changing that model. |
| Push subscription | One record per browser subscription, linked to the owner and installation. Each active installation can receive the same scheduled reminder. |

Persist date-only values as calendar dates, not UTC timestamps. Persist event timestamps separately in UTC. Syncable records carry server revisions and deletion markers; clients generate IDs for offline changes, but the server enforces ownership, relationships, logical uniqueness and authoritative ordering.

## Recording and history

- Default date equals the current date in the owner's configured time zone, minus one calendar day for a `yesterday` category. A log opened from a calendar cell uses that date exactly, with no second offset. A user can backfill or edit any past date without a lower limit (confirmed); the latest allowed date is the category's default date, so future days cannot be logged. Changing time zone or attribution changes future defaults and reminder behavior, not dates already recorded. Keep the explicitly selected date visible during editing and verify it again on save when settings changed.
- Users select a valid active status to create a category log. A category note is optional and belongs to that log. A day note can be written or cleared independently without inventing a status. Empty notes are absent, not placeholder text. Accept ordinary multiline text; expose agreed length limits and render notes as text, never as markup.
- Selecting a different status updates the status label and score snapshots. Editing only a note leaves them unchanged, even if the status was renamed, rescored or retired. Retiring a status prevents new use while existing logs keep their original meaning. Archiving a category keeps history visible, stops reminders and prevents new logs; proposed V1 rule: restore it before making edits. Removing a log removes its status and category note, not its shared day note; use an explicit confirmation.
- `0` is the favorable (green) end; `100` is the unfavorable (red) end. Interpolate colors consistently and keep them accessible with labels/patterns as needed. An unrecorded or future day is not zero and is visually distinct from any recorded status. Do not display an across-category aggregate in V1.
- If a save touches a category log and a day note through one action, commit the local changes atomically and send them as a single logical mutation. Validate all parts before accepting either on the server. If a part conflicts, preserve the draft and let the owner resolve it rather than leaving a partial save.

## Reminders

Match the configured weekday and send time in the owner's time zone. Determine the target date from the category's attribution at that scheduled occurrence. With smart reminders enabled, skip only if a matching active category log is already on the server; another category, a day note or a device-only unsynced log does not count. Do not send when the rule/category is disabled or archived. The scheduler should maintain a persistent occurrence/subscription key to prevent repeat dispatch on restart or repeated clock hours; exact-once delivery cannot be assumed after a transport failure.

Proposed scheduler defaults: at a spring-forward gap use the first valid local minute after the gap; at a repeated fall-back time use the first occurrence; expire an unsent reminder 30 minutes after its computed due time rather than sending it hours later. Handle provider throttling with bounded retries within that window and remove permanently invalid subscriptions. Never send notes or scores to push providers. Deep links carry category/date and are revalidated when opened; restore the route after sign-in, and show a safe calendar fallback for deleted or inaccessible categories.

## Data ownership

Export the acknowledged server data as versioned JSON containing categories, statuses, logs, notes and reminder settings, but no session, passkey, email-code or push credentials. Explain when local changes are not included. Export is not the same operation as restoring a server backup. Account deletion is online-only, requires recent authentication and explicit confirmation, revokes access, removes live journal data and push subscriptions, and clears this installation after confirmation. Other offline devices cannot be remotely erased while disconnected; they must clear on confirmed invalidation when they reconnect. Explain backup retention and existing exports separately.

## Behavior examples for acceptance

| Given | Expected result |
| --- | --- |
| It is Monday locally, and Sleep is attributed to yesterday. | The Log tab opens Sleep for Sunday; tapping Saturday in the calendar edits Saturday, not Friday. A Monday reminder targets Sunday. |
| A status scored 80 when logged; it is now scored 60. | The old cell stays at 80. Saving only a note does not change its color. Explicitly choosing a new status snapshots its current score. |
| There is a day note but no Sport log. | The Sport cell has no status, the day note remains visible in details, and smart reminders are not suppressed. |
| Two devices make offline edits to the same category/day. | The server keeps a single logical log. The second incompatible change is staged for comparison and resolution, not silently discarded or duplicated. |
| A reminder comes due when the clock repeats or the add-on restarts. | At most one occurrence is scheduled for each subscribed installation; no late reminder is sent after the grace window. |
| A category is archived after a reminder was scheduled. | No further dispatch for that category; past entries can still be inspected. |
