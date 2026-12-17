# Phase 1 — Foundation and Single-Owner Sign-In Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Phase 0 preview with a themed, bilingual Ionic React shell behind single-owner email-code sign-in, backed by SQLite with migrations.

**Architecture:** One Fastify process serves the built client and a JSON API under `/api`. SQLite (`node:sqlite`) in the data directory holds the owner, email challenges and sessions. The client is Ionic React with react-router tabs, i18next and Ionic CSS-variable palettes. Preferences live on the server and are cached in `localStorage` so they apply before first paint.

**Tech Stack:** Node 26, TypeScript ~6.0, Fastify 5, `@fastify/rate-limit`, `@fastify/cookie`, `node:sqlite`, Nodemailer, Ionic React 9, `@ionic/react-router`, react-router (the version Ionic 9 supports), i18next + react-i18next, Vite 8, Vitest 5.

**Spec:** `docs/development-phases.md` (Phase 1 row and Confirmed decisions), `docs/architecture.md` (Identity section), `docs/product-and-ux.md` (screens 1, 2 and 8; appearance and language; native-feeling interaction), `docs/business-rules.md` (Owner entity).

## Global Constraints

- Owner decisions (2026-12-17): the email code is 6 digits, valid for 10 minutes, with max 5 verify attempts per code and max 3 code requests per 15 minutes. Sessions last 30 days and slide on use. Settings offers "sign out everywhere". Remove the Phase 0 device test now. Use the built-in `node:sqlite`.
- No public signup. Only the configured `owner_email` (trimmed, lower-cased) can receive a code. Code requests return the same response for known and unknown addresses.
- Never log codes, session tokens or SMTP passwords. Store only SHA-256 hashes of codes and session tokens.
- Cookies: `HttpOnly; Secure; SameSite=Strict; Path=/`. Every non-GET `/api` request must carry an `Origin` equal to the configured public URL origin; otherwise it gets 403.
- Rate limits key on the connection peer address, never on `X-Forwarded-For`.
- All `/api` responses send `cache-control: no-store`.
- Sign-in is enabled only when `public_url`, `owner_email` and the SMTP options are all set. Otherwise `/api/auth/*` returns 503 and the client shows a "not configured" message.
- Every UI string goes through i18next. The Dutch and English key sets are identical. Default language: `en` when the phone language starts with `en`, otherwise `nl`.
- Theme modes: `system | light | dark`. Palettes: `lavender` (default), `forest`, `sunset` and `rose`. The status scale is the same in every palette.
- Apply `user-select: none` only to the tab bar, toolbars and buttons; inputs and content stay selectable. Do not lock zoom.
- No real journal data in Phase 1: the Calendar, Log and Categories tabs show only an empty state.
- Ponytail: rely on Ionic components; no custom component system and no new dependency for a few lines of code.

## Review Focus

1. The owner email in the options changes after sessions exist → all existing sessions are revoked at start-up (Task 2 test).
2. The correct code is submitted after the 5th wrong attempt → rejected; a new code is needed (Task 3 test).
3. The same valid code is submitted twice → the second attempt is rejected as a replay (Task 3 test).
4. A cross-site POST with no `Origin` or a foreign one → 403, even with a valid cookie (Task 4 test).
5. The app restarts with the same data directory → the owner, preferences and sessions survive (Task 2 test).

---

### Task 1: Owner and SMTP options; remove the device test

**Files:**

- Modify: `app/server/src/config.ts`, `app/server/src/config.test.ts`, `app/server/src/app.ts`, `app/server/src/app.test.ts`, `app/server/src/main.ts`, `app/server/package.json`
- Delete: `app/server/src/device-test.ts`, `device-test.test.ts`, `device-worker.test.ts`
- Modify: `kaleido/config.yaml`, `kaleido/DOCS.md`

**Interfaces:**

- Produces: `interface SmtpOptions { host: string; port: number; security: 'tls' | 'starttls' | 'none'; username?: string; password?: string; from: string }`, `interface Options { publicUrl?: URL; ownerEmail?: string; smtp?: SmtpOptions }` and `loadOptions(path: string): Options`. `ownerEmail` is trimmed and lower-cased. `smtp` is set only when `smtp_host`, `smtp_port` and `smtp_from` are present; `security` defaults to `starttls`.

- [ ] **Step 1:** Rewrite `config.test.ts`. Keep the existing `public_url` cases and add:
  - `parses owner email and smtp`: input `{ owner_email: ' Me@Example.com ', smtp_host: 'smtp.example.com', smtp_port: 587, smtp_from: 'Kaleido <k@example.com>' }` gives `ownerEmail: 'me@example.com'` and `smtp.security: 'starttls'`.
  - `rejects an invalid owner email`: `'nope'` throws `owner_email must be an email address.`
  - `rejects partial smtp`: `smtp_host` without `smtp_from` throws `Set smtp_host, smtp_port and smtp_from together.`
- [ ] **Step 2:** Run `npx -y pnpm@12.29.0 exec vitest run app/server/src/config.test.ts` → FAIL.
- [ ] **Step 3:** Implement `loadOptions` and rename `PreviewOptions`.
  - Delete the device-test files and the `/device-test` route.
  - Drop `@simplewebauthn/server`, `web-push` and `@types/web-push`; Phases 4 and 5 add them back.
  - Update the `config.yaml` schema: `public_url: url?`, `owner_email: email?`, `smtp_host: str?`, `smtp_port: port?`, `smtp_security: list(tls|starttls|none)?`, `smtp_username: str?`, `smtp_password: password?`, `smtp_from: str?`.
  - In `DOCS.md`, replace the device checklist with the sign-in options and the provider-neutral SMTP notes (SPF/DKIM).
- [ ] **Step 4:** `npx -y pnpm@12.29.0 check` → PASS.
- [ ] **Step 5:** Commit `feat: add owner and SMTP options`.

### Task 2: SQLite, migrations, owner provisioning and health

**Files:**

- Create: `app/server/src/db.ts`, `app/server/src/db.test.ts`
- Modify: `app/server/src/app.ts`, `app/server/src/app.test.ts`, `app/server/src/main.ts`

**Interfaces:**

- Consumes: `Options` (Task 1).
- Produces:
  - `openDatabase(path: string): DatabaseSync`. It enables `foreign_keys` and WAL, and applies migrations by `PRAGMA user_version`.
  - Migration 1 tables (times are epoch milliseconds):
    - `owner(id INTEGER PRIMARY KEY CHECK (id = 1), email TEXT NOT NULL, language TEXT, theme TEXT NOT NULL DEFAULT 'system', palette TEXT NOT NULL DEFAULT 'lavender')`
    - `email_challenge(id TEXT PRIMARY KEY, code_hash TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, used_at INTEGER)`
    - `session(token_hash TEXT PRIMARY KEY, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, revoked_at INTEGER)`
  - `provisionOwner(db, email: string | undefined): void` upserts the owner. A changed email revokes all sessions.
  - `createApp({ db, options, clientRoot?, mailer?, now? })`.
  - `/health` runs `SELECT 1` and returns 503 on failure.
  - `main.ts` opens `${KALEIDO_DATA_DIR ?? '/data'}/kaleido.db`.

- [ ] **Step 1:** Write the tests in `db.test.ts`:
  - `migrates an empty database to the latest version`
  - `keeps data across reopen`: use a temp file, write the owner, close, reopen and read it back.
  - `revokes sessions when the owner email changes`
  - `keeps sessions when the owner email is unchanged`
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement `db.ts` and wire it into `createApp` and `main.ts`. Update `app.test.ts` to pass an in-memory database.
- [ ] **Step 4:** `npx -y pnpm@12.29.0 check` → PASS.
- [ ] **Step 5:** Commit `feat: store owner data in SQLite`.

### Task 3: Email-code challenge

**Files:**

- Create: `app/server/src/auth.ts`, `app/server/src/auth.test.ts`, `app/server/src/mailer.ts`
- Modify: `app/server/src/app.ts`, `app/server/package.json` (add `nodemailer`, `@types/nodemailer` and `@fastify/cookie`)

**Interfaces:**

- Consumes: `openDatabase`, `Options`, `createApp`.
- Produces:
  - `type SendCode = (to: string, code: string, language: 'nl' | 'en') => Promise<void>`.
  - `createMailer(smtp: SmtpOptions): SendCode`, using Nodemailer. `security: 'tls'` maps to `secure: true`; `'starttls'` maps to `requireTLS: true`.
- Routes under `/api/auth`:
  - `POST /code` with `{ email: string, language?: 'nl' | 'en' }` always returns `202 { challengeId }`, with a random UUID for unknown emails too.
    - For the owner, skip silently when 3 challenges were created in the last 15 minutes.
    - Otherwise, generate the code with `crypto.randomInt(0, 1_000_000)`, zero-padded to 6 digits. Store `sha256(challengeId + code)` with `expires_at = now + 10 min`, then send the code.
    - Per-peer rate limit: 10 requests per 15 minutes.
  - `POST /verify` with `{ challengeId: string, code: string }` returns `204` with a session cookie, or `400 { error: 'invalid_code' }`.
    - Increment `attempts` before comparing, and compare in constant time.
    - Reject when `attempts > 5`, when the code has expired or when `used_at` is set. Set `used_at` on success.
    - Per-peer rate limit: 30 requests per 15 minutes.
  - A mail send failure also returns 202. Log the failure without the code.

- [ ] **Step 1:** Write the tests, using a fake `SendCode` that captures codes and an injectable `now`:
  - `sends a code to the owner only`
  - `returns the same shape for unknown emails`
  - `accepts the correct code once`: a second use returns 400.
  - `rejects an expired code`: at now + 10 min + 1 ms.
  - `locks after five wrong attempts`: after that, the correct code returns 400.
  - `stops sending after three requests in 15 minutes`
  - `returns 503 when sign-in is not configured`
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement `auth.ts` and `mailer.ts`. The email body is plain text in the request language: the code, its 10-minute validity and the public URL.
- [ ] **Step 4:** `npx -y pnpm@12.29.0 check` → PASS.
- [ ] **Step 5:** Commit `feat: sign in with an emailed code`.

### Task 4: Sessions, origin check, sign-out and preferences

**Files:**

- Create: `app/server/src/session.ts`, `app/server/src/session.test.ts`
- Modify: `app/server/src/auth.ts`, `app/server/src/app.ts`

**Interfaces:**

- Consumes: the Task 3 routes.
- Produces:
  - The `kaleido_session` cookie: 32 random bytes in base64url, with `Max-Age` of 30 days.
  - An `onRequest` hook for `/api`: non-GET requests need `Origin === publicUrl.origin`; otherwise they get 403 `{ error: 'origin' }`.
  - A `requireSession` preHandler. It looks up `sha256(token)` and rejects revoked or expired sessions with 401. When less than 29 days remain, it extends `expires_at` to now + 30 days and sets the cookie again.
- Routes:
  - `GET /api/session` returns `{ email, language, theme, palette }`, or 401.
  - `PUT /api/preferences` with `{ language: 'nl'|'en', theme: 'system'|'light'|'dark', palette: 'lavender'|'forest'|'sunset'|'rose' }` returns 204. Invalid input returns 400 (Fastify JSON schema).
  - `POST /api/auth/sign-out` revokes the current session, clears the cookie and returns 204.
  - `POST /api/auth/sign-out-all` revokes every session and returns 204.

- [ ] **Step 1:** Write the tests:
  - `rejects a POST without the public origin`: with a valid cookie, no `Origin` gives 403, and `Origin: https://evil.example` gives 403.
  - `returns the session after verify`
  - `slides the expiry on use`: at now + 2 days, the new expiry is now + 30 days.
  - `rejects an expired session`: at now + 30 days + 1 ms, the response is 401.
  - `sign-out revokes only this session`
  - `sign-out-all revokes every session`
  - `saves preferences`
  - `rejects an unknown palette`
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npx -y pnpm@12.29.0 check` → PASS.
- [ ] **Step 5:** Commit `feat: add sessions and owner preferences`.

### Task 5: Ionic React shell, i18n and palettes

**Files:**

- Replace: `app/client/src/main.ts` with `app/client/src/main.tsx` and `App.tsx`; replace `style.css` with `theme.css`.
- Create: `app/client/src/i18n.ts`, `locales/en.json`, `locales/nl.json`, `preferences.ts`, `theme.ts`, `pages/Tabs.tsx`, `pages/Settings.tsx`, `theme.test.ts`, `i18n.test.ts`
- Modify:
  - `app/client/index.html`, `package.json`, `tsconfig.json` and `public/manifest.webmanifest`
  - `public/sw.js`: drop the push code but keep a minimal service worker, so the app stays installable.
  - The ESLint config, if JSX needs it, and the Vitest config, so it includes the client tests.

**Interfaces:**

- Produces:
  - `type Preferences = { language: 'nl'|'en'; theme: 'system'|'light'|'dark'; palette: 'lavender'|'forest'|'sunset'|'rose' }`.
  - `applyPreferences(p: Preferences): void`. It sets `html[data-palette]`, toggles Ionic's `ion-palette-dark` class for dark (or system when the system is dark), calls `i18n.changeLanguage` and writes `localStorage['kaleido.preferences']`.
  - `cachedPreferences(): Preferences`. It falls back to the defaults and the phone language.
  - `statusScale: readonly string[]` in `theme.ts`: 5 colours from green to red, mirrored as the CSS variables `--kaleido-status-1..5` in `theme.css`.
  - Routes: `/calendar`, `/log` and `/categories` (`IonTabs`, with empty states), plus `/settings`.

- [ ] **Step 1:** Write the tests:
  - `i18n.test.ts`: `en and nl have the same keys`.
  - `theme.test.ts`: `status colours reach 3:1 contrast on light and dark backgrounds`, using WCAG relative luminance against `#ffffff` and Ionic's dark background `#121212`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Install Ionic React, `@ionic/react-router`, the router version Ionic 9 supports, React 19, i18next and react-i18next, then build the shell.
  - Palette CSS sets `--ion-color-primary` (plus `-rgb`, `-contrast`, `-shade` and `-tint`) per `[data-palette]`, using values from Ionic's colour generator. Lavender matches the mockup.
  - Settings has Appearance (an `IonSegment` for the theme mode and an `IonRadioGroup` for the palette), Language (`IonSelect`), and Sign out and Sign out everywhere (each confirmed with an `IonAlert`).
  - Saving preferences calls `PUT /api/preferences`, then `applyPreferences`.
- [ ] **Step 4:** `npx -y pnpm@12.29.0 check && npx -y pnpm@12.29.0 build` → PASS.
- [ ] **Step 5:** Commit `feat: add the Ionic shell with themes and languages`.

### Task 6: Sign-in and verify-code screens

**Files:**

- Create: `app/client/src/api.ts`, `pages/SignIn.tsx`, `pages/VerifyCode.tsx`
- Modify: `App.tsx`, `locales/*.json`

**Interfaces:**

- Consumes: the Task 3 and 4 routes; `applyPreferences`.
- Produces:
  - `api<T>(path: string, init?: RequestInit): Promise<T>`: a same-origin JSON `fetch` that throws an `ApiError` with the `status`.
  - A route guard. On start it calls `GET /api/session`: 401 goes to `/sign-in`, and 503 shows a "sign-in is not configured" screen. On success, it applies the server preferences and goes to `/calendar`.
- Screens:
  - Sign in: an `IonInput type="email" autocomplete="email"`. Submitting calls `POST /api/auth/code` and goes to `/verify` with the `challengeId` in the router state.
  - Verify: an `IonInput inputmode="numeric" autocomplete="one-time-code" maxlength=6`. It accepts a pasted code and submits automatically at 6 digits. The screen explains that the code is valid for 10 minutes, and offers "Send a new code" (which requests a code again and replaces the `challengeId`) and a back link.
    - `invalid_code` shows an inline error.
    - 429 shows "Too many attempts, try again later."

- [ ] **Step 1:** Implement. Do not add unit tests; the server tests cover the rules.
- [ ] **Step 2:** `npx -y pnpm@12.29.0 check && npx -y pnpm@12.29.0 build` → PASS.
- [ ] **Step 3:** Check the flow manually in a browser with Playwright MCP against the local server. Use a fake mailer (the log transport via `KALEIDO_DEV_MAILER=log`, allowed only when `NODE_ENV !== 'production'`).
  - Sign in and verify the code.
  - Switch the theme, palette and language, then reload and confirm there is no flash.
  - Sign out, then sign out everywhere.
  - Repeat in both languages and both modes, at a 390 × 844 viewport.
- [ ] **Step 4:** Commit `feat: add the sign-in screens`.

### Task 7: Docs, decisions and release check

**Files:**

- Modify:
  - `docs/development-phases.md`: add the email-code and session parameters and `node:sqlite` to Confirmed decisions.
  - `docs/architecture.md`: the SQLite driver line.
  - `README.md`: local development (options file, data directory, dev mailer).
  - `kaleido/DOCS.md`
  - `kaleido/Dockerfile`: create the data directory if needed, and confirm in the CI smoke test that `node:sqlite` works on the image without flags.

- [ ] **Step 1:** Update the docs.
- [ ] **Step 2:** `npx -y pnpm@12.29.0 check && npx -y pnpm@12.29.0 build` → PASS.
- [ ] **Step 3:** Commit `docs: record Phase 1 sign-in decisions`. Run ponytail-review and requesting-code-review and fix the findings. Then open the PR and wait for CI; the Docker smoke test proves the image boots and that `/health` passes with SQLite.
