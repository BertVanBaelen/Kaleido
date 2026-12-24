# Architecture and technology

## Decision and alternatives

**Confirmed:** a dedicated public HTTPS subdomain on the owner's existing Cloudflare Tunnel routes to a configurable HAOS host port for the Kaleido add-on. No VPN is required. The database stays on HAOS; the tunnel does not need access to Home Assistant itself. The rest of this architecture is recommended, subject to the phase gates.

| Option                              | Fit and trade-off                                                                                                                                                                                                                            |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Ionic React + TypeScript + Vite** | Recommended. Mobile navigation, tabs, sheets, transitions and platform conventions are built in. The category calendar and score preview are small domain-specific exceptions. Review framework/router version compatibility before pinning. |
| React + Material UI                 | Good accessible component and theme coverage, including stronger desktop conventions. More app-shell and mobile route-transition work to match the mockup.                                                                                   |
| Capacitor from day one              | Native integrations are possible, but the PWA does not need an installer binary, store releases or a native wrapper for V1. Revisit only if measured PWA limitations or later health integrations justify the cost.                          |

Deploy the React build and a JSON API together from one **Node.js LTS + TypeScript + Fastify** process in one add-on. Use **SQLite** with migrations, foreign keys, transactions, and the built-in `node:sqlite` driver (no native dependency); no external database or cache service. Use **IndexedDB** directly for the device projection and outbox, a small hand-written **service worker** for a precached shell and explicit push/deep-link handlers, and standard **Web Push with VAPID**. Use a maintained WebAuthn library (e.g. SimpleWebAuthn), not a custom passkey verifier. SMTP submits email codes to the owner's transactional email provider (confirmed choice; the specific provider stays configurable). Vitest covers domain rules and backend integration; Playwright covers browser flows, with physical phones for installation, push and passkeys.

### Proposed stack at a glance

| Layer                | Choice                                                                         | Why                                                                                                              |
| -------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| UI components        | Ionic Framework (React)                                                        | Native-looking tabs, sheets, pickers, toasts and page transitions out of the box; minimal custom UI code         |
| Language and build   | TypeScript, Vite                                                               | One language across client and server; fast builds                                                               |
| PWA                  | Own service worker, filled in by `vite build`                                  | Precached shell, offline start, push and notification-click handlers                                             |
| Device storage       | IndexedDB, no library                                                          | Local projection and durable outbox for offline logging                                                          |
| Server               | Node.js LTS, Fastify                                                           | Serves the built PWA and the JSON API from one process                                                           |
| Database             | SQLite with migrations                                                         | Single file in `/data`, included in HAOS backups; no extra service                                               |
| Auth                 | Email code via SMTP, SimpleWebAuthn for passkeys                               | No passwords; maintained WebAuthn verification                                                                   |
| Notifications        | Web Push with VAPID (`web-push`)                                               | Works on Android and installed iOS 16.4+ PWAs                                                                    |
| Internationalization | i18next + react-i18next                                                        | Dutch and English in V1; all UI strings in translation files, no hard-coded text                                 |
| Theming              | Ionic CSS variables, plain CSS                                                 | One light look, Whimsy, without dark mode or palettes; this replaces the earlier light/dark and palette decision |
| Email                | Nodemailer over SMTP to a transactional provider (e.g. Brevo, Resend, Mailgun) | Provider stays configurable; requires a verified sender domain (SPF/DKIM)                                        |
| Tests                | Vitest, Playwright, physical phones                                            | Domain rules, API and UI flows; install, push and passkeys on real devices                                       |
| Packaging            | Home Assistant add-on, prebuilt `amd64` image                                  | Built by GitHub Actions and published to GHCR; HAOS pulls it, so installs and updates are fast                   |

### Add-on packaging (proposed repository layout)

```text
repository.yaml          # makes this Git repo installable as an HA add-on repository
kaleido/
  config.yaml            # name, version, arch: [amd64], image, ports, options schema
  Dockerfile             # multi-stage: build client and server, run on Node LTS
  DOCS.md                # install, port, Cloudflare Tunnel and backup instructions
  CHANGELOG.md
app/                     # client and server sources (later phases)
.github/workflows/       # test, build and publish the add-on image to GHCR on release
docs/                    # this analysis
```

`config.yaml` declares the container port `8099/tcp` with default host port `8099` and a `ports_description`. The owner can change the host port in the add-on's Network tab, then points the Cloudflare Tunnel public hostname at `http://<haos-host>:<port>`. Add-on options hold the owner email, public base URL, SMTP settings, default time zone and backup retention; secrets are never committed. Generated VAPID keys, the database and Kaleido's own backups live in `/data`.

**Distribution:** `config.yaml` references a prebuilt image (`ghcr.io/bertvanbaelen/kaleido-amd64`), so HAOS pulls instead of building. A GitHub Actions workflow runs tests, builds the image and publishes it when the add-on version is bumped; the image is public so HAOS needs no registry credentials. Only `amd64` is built and supported, matching the owner's hardware; another architecture requires its own build and smoke test.

Keep modules small: journal rules, storage/sync, authentication, reminders, mobile UI. Do not depend on Home Assistant APIs or a cloud backend for journaling. No message broker, Kubernetes, or custom frontend component system.

## Questions about the journal

Optional, with the options `ai_host` and `ai_secret` ([design](superpowers/specs/2026-12-23-ask-page-design.md)). Kaleido sends a question to the Home AI add-on with a token for that one question. Home AI lets a model look things up through Kaleido's MCP server, a second Fastify instance on port 8098 that is not published by the add-on. The person is taken from the token only, the tools are read-only, and Kaleido does the counting. The link rules are the same code as on the Insights page.

## Deployment and trust boundary

Phone → HTTPS subdomain → Cloudflare edge → existing `cloudflared` connector → mapped HAOS host port → Kaleido → local SQLite under the add-on's persistent `/data`.

- The add-on listens on a fixed internal TCP port; Home Assistant maps it to a host port editable from the add-on's Network settings. The owner sets the tunnel's published application route to that host and selected port (for example, `http://haos.lan:8099`). The origin address must be reachable from the connector's network; use loopback only if the connector actually shares the host network namespace. A port change requires updating the tunnel target, not the public URL. Document defaults, port collisions and how to confirm connectivity from the connector.
- Do not forward the raw host port at the router or expose the HA UI, Supervisor or database through the Kaleido route. Restrict origin access to the connector where the network allows. HTTP between connector and add-on is appropriate only on a trusted private network; use verified upstream TLS if it crosses an untrusted segment. Kaleido enforces its own owner login even when reached directly on the LAN.
- Cloudflare terminates public TLS and can process traffic; tell the owner this includes journal requests. Configure Cloudflare to bypass caching for API and authentication routes and ensure private responses are `no-store`; only public static assets may be cached at the edge. Do not trust client-supplied proxy headers for identity. `CF-Connecting-IP` only separates visitors for the request limit, since the tunnel gives everyone one address; the limits per user do not depend on it. Do not require Cloudflare Access for V1; Kaleido's own login is the authorization boundary.
- Maintain one canonical origin for installation, session cookies, the WebAuthn relying party and service-worker scope. Treat hostname changes as migrations: passkeys, installs, local storage and push subscriptions may need re-enrollment, with pending device changes synchronized first.

Home Assistant Ingress is **not** the install URL or a second V1 app surface. It is designed for access inside HA and can use a session-bound path; it is unnecessary for this standalone PWA. HAOS provides lifecycle management, logging and backup/restore. Use least privilege: no Supervisor token, host networking or unrelated HA mounts; document the mapped port and supported HAOS release and CPU. Start with the owner's actual architecture; publish a second architecture only after a build and smoke test for it.

## Identity, device data and operations

- Keep accounts in a `users` table and provision them from the add-on configuration: user 1 is the owner, the others come from a list ([design](superpowers/specs/2026-12-23-users-design.md)); no public signup. Sessions carry their user, every journal table carries `user_id`, and every query filters on the session's user, so each user reaches only their own records and another user's IDs behave as not found. Normalize the email and accept only users who are allowed now. Use generic challenge requests/responses for known and unknown addresses, rate-limit both request and verification, and enforce short expiry, single use, bounded attempts and cryptographic generation. Store only a protected verifier; never log a code, session token, note or Web Push secret.
- Use same-origin, secure, HTTP-only cookies, explicit CSRF defenses for writes, server-side session expiry and revocation, and a recent-authentication requirement for deletion. Bind passkey operations to the canonical relying party/origin and single-use challenges; prove registration, login and recovery from an installed PWA before exposing the feature. Email-code recovery remains available.
- Offline access is available to a previously authenticated installation until sign-out or confirmed revocation; it is not fresh server authentication and relies on the phone's lock. First sign-in, account changes and export require a connection. On ordinary session expiry, pause synchronization and preserve pending work for reauthentication. On explicit sign-out, require the owner to sync or affirmatively discard unsynced changes before purging, and disable push for that device server-side when online. To avoid leaving a remotely active session or push subscription, propose requiring connectivity for global revocation and remote sign-out, and plainly distinguish any local-only removal. Credentials and API responses never go in the application shell cache.
- **Backups:** Home Assistant's own, with `backup: cold` so the add-on is stopped while `/data` is copied. Kaleido also writes one consistent copy a day (`VACUUM INTO`, the last 14) to its own `addon_config` folder, the only extra mount, which the owner can reach over Samba and which Home Assistant includes in its backups. A copy named `restore.db` in that folder replaces the database at the next start, after a check, with the previous database kept and all sessions expired. These copies are on the same disk, so the add-on documentation tells the owner to add an external location.
- Keep the database, VAPID keys and recovery-critical state persistent, with credentials supplied outside Git. Protect and document HA backups and their retention. Take a consistent SQLite backup rather than copying a live database file without its journal; verify restart, an add-on upgrade, and restoration on a separate installation. Keep a minimal deletion receipt outside the restorable state, with no journal content. Restore with the public route and reminders disabled and invalidate restored sessions; devices notice a restored database by themselves (see below). If the receipt indicates deletion after the backup, discard the restored journal; if deletion status cannot be established, keep the restore private and do not resume service with that data.
- Treat the installation as holding sensitive health-related data, even without medical claims. A reminder shows the category's name and question, as in the owner's design; the push service only sees encrypted bytes, and notes and statuses are never sent. Avoid telemetry by default, and collect only operational diagnostics without journal content. External services are limited to the chosen transport/proxy, email and browser push infrastructure. No model receives data in V1.

## Offline synchronization contract

1. After online setup, persist a device projection plus a durable outbox. Offline mutations are limited to logs and notes; category, status and reminder configuration changes go directly to the server while online. Commit optimistic journal changes and an operation with a unique mutation ID and the version it was made on together in IndexedDB. A record's version is the ID of the mutation that last wrote it. Do not depend on browser background sync: flush on startup, foreground, reconnect and manual retry; treat background execution as optional. Explain that unsynced data can be lost if a device clears storage or is lost.
2. Server mutations check authoritative ownership, logical keys and record versions inside a transaction, and make repeat submission of the same mutation ID idempotent. The server numbers mutations as they arrive, which orders the pull feed independently of device clocks; the cursor is the ID of the last one. Include deletion markers; apply a delta and its cursor atomically. Keep tombstones and deduplication records for V1 until a retention/resnapshot policy is designed.
3. A fresh install bootstraps from one consistent snapshot with a cursor. On sync, apply deltas without overwriting a pending edit; rebase only when safe, such as sequential operations the device authored and the server has acknowledged. On incompatible updates, including edit-vs-delete, return the current server value and a typed conflict. Preserve the local draft; let the owner keep the server value or explicitly resubmit the draft against the current version, subject to current validation. A rejected archived-category or retired-status selection offers a correction instead of an automatic substitution.
4. Retry transient transport failures with backoff; stop on permanent validation failures, expired authorization, or a conflict for the affected record(s), with a visible recovery action. A restored server does not know the device's cursor, because mutation IDs never repeat; it then sends a full snapshot, and pending operations are checked against the restored records. Preserve drafts until reconciled or explicitly discarded.

## Primary references

- [Home Assistant: app configuration](https://contributors.home-assistant.io/apps/reference/configuration/) and [Ingress](https://contributors.home-assistant.io/apps/guides/ingress/)
- [Cloudflare Tunnel: routing](https://developers.cloudflare.com/tunnel/concepts/routing/)
- [Ionic React overview and component documentation](https://ionicframework.com/docs/react/overview)
- [Offline, sync and reminders: the design as built](superpowers/specs/2026-12-23-offline-and-reminders-design.md)
- [WebKit: Web Push for Home Screen apps on iOS/iPadOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)
- [MDN: Web Authentication API and secure contexts](https://developer.mozilla.org/en-US/docs/Web/API/Web_Authentication_API)
