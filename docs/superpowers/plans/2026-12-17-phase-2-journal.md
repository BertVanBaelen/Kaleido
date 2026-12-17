# Phase 2 Journal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Online daily journal: first-run templates, category/status editing with archiving, logging with category and day notes, and a category calendar.

**Architecture:** One SQLite migration plus a `journal.ts` Fastify plugin (categories, templates, order, time zone) and a `days.ts` plugin (logs and day notes). The client gets thin API wrappers, small pure helpers (score colour/word, month grid) and Ionic pages that follow mockup screens 3–7.

**Tech Stack:** Fastify 5 JSON schemas, `node:sqlite`, Vitest, Ionic React 9, i18next.

**Spec:** `docs/superpowers/specs/2026-12-17-phase-2-journal-design.md`, `docs/business-rules.md`, `docs/product-and-ux.md`.

## Global Constraints

- IDs for categories, statuses and logs are client-generated UUIDs (`crypto.randomUUID()`); the server validates `format: uuid`.
- Dates are `YYYY-MM-DD` strings; never UTC timestamps. Timestamps are epoch ms UTC.
- Score is an integer 0–100; 0 = favourable (green), 100 = unfavourable (red).
- Limits: notes 2000 chars, category/status names 60, prompt 120. Names are trimmed; whitespace-only notes are absent.
- Status order everywhere: score ascending, then creation order.
- All UI strings in `locales/{nl,en}.json`; code, comments and commits in English.
- No offline store, reminders, export, aggregate score or desktop layout.

## Review Focus

- Logging a future date (or tomorrow for a `yesterday` category) → 400 `future`. Test in Task 2.
- Note-only edit after the status was rescored or retired → snapshots stay. Test in Task 2.
- Saving a category that drops an existing status, or leaves no active status → 400. Test in Task 1.
- Duplicate status labels differing only in case/whitespace → 400 `duplicate_status`. Test in Task 1.
- Owner with no stored time zone → "today" uses UTC until the client sets it; the client sets it on first load. Test in Task 1.

---

### Task 1: Journal schema, categories and time zone (server)

**Files:**

- Modify: `app/server/src/db.ts` (append migration 2), `app/server/src/app.ts` (register plugin), `app/server/src/session.ts` (`GET /session` adds `timeZone`)
- Create: `app/server/src/journal.ts`, `app/server/src/journal.test.ts`, `app/server/src/dates.ts`, `app/server/src/dates.test.ts`

**Interfaces:**

- Produces: migration 2 with `owner.time_zone TEXT`, tables `category(id, name, prompt, attribution CHECK IN ('today','yesterday'), position, archived_at, created_at)`, `status(id, category_id FK, name, score CHECK 0..100, retired_at, created_at)`, `log(id, category_id FK, date, status_id FK, status_name, score, note, source DEFAULT 'manual', created_at, updated_at, UNIQUE(category_id, date))`, `day_note(date PRIMARY KEY, note, updated_at)`.
- Produces in `dates.ts`: `localDate(timeZone: string, now: number): string`, `addDays(date: string, days: number): string`, `defaultDate(attribution: 'today' | 'yesterday', today: string): string`.
- Produces HTTP (all behind `requireSession`):
  - `GET /api/journal` → `{ today: string, categories: Category[] }` where `Category = { id, name, prompt, attribution, archived: boolean, defaultDate: string, statuses: { id, name, score, retired: boolean }[] }`, ordered by position.
  - `PUT /api/categories/:id` body `{ name, prompt, attribution, archived, statuses: { id, name, score, retired }[] }` → 204 (upsert; new categories get position max+1).
  - `POST /api/templates` body `{ categories: (CategoryBody & { id })[] }` → 204, one transaction.
  - `PUT /api/categories/order` body `{ ids: string[] }` → 204.
  - `PUT /api/time-zone` body `{ timeZone: string }` → 204; 400 `time_zone` if `new Intl.DateTimeFormat('en', { timeZone })` throws.

- [ ] **Step 1: Write failing tests** in `dates.test.ts`: `localDate('Europe/Brussels', Date.UTC(2026, 11, 13, 23, 30))` is `'2026-12-14'`; `addDays('2026-03-01', -1)` is `'2026-02-28'`; `defaultDate('yesterday', '2026-12-14')` is `'2026-12-13'`. In `journal.test.ts` (signed-in app as in `session.test.ts`): create category with 2 statuses then `GET /api/journal` returns it with statuses sorted by score; dropping an existing status id → 400 `status_removed`; all statuses retired and not archived → 400 `no_active_status`; labels `'Goed'` and `' goed '` → 400 `duplicate_status`; `POST /api/templates` with two categories creates both in order; reorder changes order; without a time zone `today` equals `localDate('UTC', now)`, after `PUT /api/time-zone` it uses that zone; invalid zone → 400.
- [ ] **Step 2: Run** `npx -y pnpm@12.29.0 vitest run app/server` → new tests fail.
- [ ] **Step 3: Implement** migration, `dates.ts` (Intl `en-CA` formatter with `timeZone`; UTC date arithmetic), `journal.ts` (shared `upsertCategory(db, id, body, now)` used by both PUT and templates inside `BEGIN/COMMIT`), registration in `app.ts`, `timeZone` in `GET /session`.
- [ ] **Step 4: Run** `npx -y pnpm@12.29.0 check` → all pass.
- [ ] **Step 5: Commit** `feat(server): store categories, statuses and the owner time zone`.

### Task 2: Logs and day notes (server)

**Files:**

- Create: `app/server/src/days.ts`, `app/server/src/days.test.ts`; Modify: `app/server/src/app.ts`

**Interfaces:**

- Consumes: Task 1 tables, `localDate`, `defaultDate`.
- Produces HTTP:
  - `GET /api/days?from=YYYY-MM-DD&to=YYYY-MM-DD` (max 62 days) → `{ logs: { id, categoryId, date, statusId, statusName, score, note: string | null }[], dayNotes: { date, note }[] }`.
  - `PUT /api/days/:date` body `{ log?: { id, categoryId, statusId, note: string | null }, dayNote?: string | null }` → 204. One transaction; validates every part before writing.
  - `DELETE /api/days/:date/logs/:categoryId` → 204; day note untouched.
- Errors (400 unless noted): `future` (log date > category default date, or day-note date > today), `archived` (409), `status_invalid` (status not in category, or retired and different from the stored status), `not_found` (404).

- [ ] **Step 1: Write failing tests** in `days.test.ts`, with `now` fixed to Monday 2026-12-14 10:00 Brussels and owner zone Europe/Brussels: Sleep (`yesterday`) accepts `2026-12-13` and rejects `2026-12-14` with `future`; a log at score 80, status rescored to 60, note-only save keeps `score: 80`, choosing the same status again keeps 80, choosing another status snapshots its current score; a retired stored status keeps working for note-only saves but cannot be newly chosen; day note without a log is stored and returned, and `''` removes it; deleting a log keeps the day note; archived category → 409; a log plus day note where the log is invalid stores neither.
- [ ] **Step 2: Run** `npx -y pnpm@12.29.0 vitest run app/server/src/days.test.ts` → fail.
- [ ] **Step 3: Implement** `days.ts`.
- [ ] **Step 4: Run** `npx -y pnpm@12.29.0 check` → pass.
- [ ] **Step 5: Commit** `feat(server): log statuses and day notes with score snapshots`.

### Task 3: Client journal helpers

**Files:**

- Create: `app/client/src/journal.ts`, `app/client/src/journal.test.ts`

**Interfaces:**

- Produces: types `Category`, `Status`, `Log`, `DayNote`, `Journal` matching Task 1/2 payloads; `loadJournal(): Promise<Journal>`, `saveCategory(c: Category): Promise<void>`, `saveTemplates(c: Category[]): Promise<void>`, `saveOrder(ids: string[])`, `saveTimeZone(tz: string)`, `loadDays(from, to): Promise<{ logs: Log[]; dayNotes: DayNote[] }>`, `saveDay(date, body)`, `deleteLog(date, categoryId)`; `scoreColor(score: number): string` returning `color-mix(in oklch, var(--score-good) X%, var(--score-ok))` for ≤50 and ok→bad above; `scoreWord(score): 'veryGood' | 'good' | 'fair' | 'bad' | 'veryBad'` with bounds <20, <40, <60, <80; `monthGrid(month: string /* YYYY-MM */): (string | null)[]` Monday-first with leading nulls; `templates(t: TFunction): Category[]` with the spec's names, prompts, attributions and scores, fresh UUIDs per call.

- [ ] **Step 1: Write failing tests**: `scoreWord(19)` `'veryGood'`, `scoreWord(20)` `'good'`, `scoreWord(80)` `'veryBad'`; `scoreColor(0)` contains `100%`, `scoreColor(50)` equals the ok colour mix at 0%/100%; `monthGrid('2026-12')` starts with one `null` (1 Dec 2026 is Tuesday), has 31 dates and ends `'2026-12-31'`; `templates` returns Sleep (`yesterday`) with scores `[0, 50, 75, 90]`, Food `[0, 40, 75, 90]`, Exercise `[0, 25, 50, 90]`.
- [ ] **Step 2–4:** run fails, implement, `check` passes. CSS: define `--score-good: #8ed8c4; --score-ok: #fbe2a0; --score-bad: #f096b0` in `theme.css` (same in both modes; cell text uses `#25223a`).
- [ ] **Step 5: Commit** `feat(client): add journal API and score helpers`.

### Task 4: Categories and editors (client)

**Files:**

- Create: `app/client/src/pages/Categories.tsx`, `app/client/src/pages/CategoryEditor.tsx`, `app/client/src/components/CategoryForm.tsx`, `app/client/src/components/StatusSheet.tsx`, `app/client/src/components/ScoreTrack.tsx`, `app/client/src/components/AppHeader.tsx` (header extracted from `Tabs.tsx`)
- Modify: `app/client/src/pages/Tabs.tsx` (routes `categories`, `categories/:id`; tab label `Loggen`/`Log` with `addOutline`), `theme.css`, locales.

**Interfaces:**

- Consumes: Task 3 API and helpers.
- Produces: `CategoryForm({ value: Category, onChange(c: Category) })` reused by first run; `ScoreTrack({ scores: number[] })` gradient track with dots.

- [ ] **Step 1:** Categories list (mockup screen 5): cards with name, prompt, status count, `ScoreTrack`; `IonReorderGroup` behind an "Order" toggle calls `saveOrder`; archived section below; "+ New category" → `/categories/new`.
- [ ] **Step 2:** Editor (screen 6): name, prompt, `IonSegment` today/yesterday, statuses card with track and numbered list (score word), "+ Add status" opens `StatusSheet` (screen 7: name, `IonRange` 0–100 with gradient, live order with "New" badge, retire/restore for existing statuses). Footer Cancel / Save; archive/restore via `IonAlert` confirmation. Server errors show as inline text via `errors.*` keys.
- [ ] **Step 3:** `check` passes; verify in the shared browser at phone width: create, edit, retire, archive, restore, reorder.
- [ ] **Step 4: Commit** `feat(client): manage categories and statuses`.

### Task 5: First run (client)

**Files:** Create `app/client/src/pages/FirstRun.tsx`; Modify `Tabs.tsx`, `App.tsx` (on session load with `timeZone === null`, call `saveTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone)`).

- [ ] **Step 1:** When `loadJournal()` returns no categories (active or archived), Calendar, Log and Categories show `FirstRun`: one card per template with an include toggle and "Edit" (opens `CategoryForm` in an `IonModal`), plus "Save" (`saveTemplates` with included ones) and "Start empty" (goes to `/categories/new`).
- [ ] **Step 2:** `check` passes; verify in the browser that skipping one template and editing a score creates exactly the chosen categories.
- [ ] **Step 3: Commit** `feat(client): offer editable templates on first run`.

### Task 6: Log page (client)

**Files:** Create `app/client/src/pages/Log.tsx`; Modify `Tabs.tsx`, locales, `theme.css`.

- [ ] **Step 1:** Route `log` reads `?category=&date=`; default category is the first active one, default date its `defaultDate`. Shows the date subtitle (localized weekday), prompt, status cards as `IonRadioGroup` (screen 4), category note `IonTextarea` (maxlength 2000, counter), "+ Note for the whole day" reveals the day-note textarea, bottom card with category `IonSegment` and Save. Existing data loads via `loadDays(date, date)`. Delete via `IonAlert` when a log exists. Archived category: read-only with a "Restore in Categories" hint. Saved → `IonToast`.
- [ ] **Step 2:** `check` passes; verify Sleep defaults to yesterday, a note-only edit keeps the colour, delete keeps the day note.
- [ ] **Step 3: Commit** `feat(client): log statuses and notes`.

### Task 7: Calendar page (client)

**Files:** Create `app/client/src/pages/Calendar.tsx`, `app/client/src/components/MonthGrid.tsx`; Modify `Tabs.tsx`, locales, `theme.css`.

- [ ] **Step 1:** Screen 3: category name as title, "month · N days logged", `MonthGrid` (buttons with `aria-label` "date, status" or "date, not logged"; logged cells coloured with `scoreColor`, unlogged neutral, future disabled; today ringed in primary, selected ringed in ink; `user-select: none`), month summary bar (share per score word), bottom card with category segment, selected-day card (date, status chip, category note, day note, "Edit" → `/log?category=&date=`), month navigation. Reload on `useIonViewWillEnter`.
- [ ] **Step 2:** `check` passes; verify in the browser: month navigation, unrecorded vs recorded, tap a past day → log for that date, future days disabled.
- [ ] **Step 3: Commit** `feat(client): show the category calendar`.

### Task 8: Wrap-up

- [ ] Remove the now-unused `EmptyTab`/`empty.*` strings; run `ponytail-review` and a code review; fix findings.
- [ ] Run `npx -y pnpm@12.29.0 check` and `build`; run the app locally with the dev mailer and walk through the business-rule examples in the shared browser in NL and EN, light and dark.
- [ ] Commit; open the PR after the owner's go.
