# Development phases

This is a release roadmap, not an authorization to write code. Keep each phase deployable or demonstrable. Complete the exit criteria before depending on a phase in the next one.

| Phase | Depends on | Deliverable and exit criteria |
| --- | --- | --- |
| **0 — Deployment and device feasibility** | Analysis reviewed | Pick the subdomain, SMTP provider and test devices; the add-on uses host port 8099 by default on the owner's `amd64` HAOS. Publish a minimal prebuilt image to GHCR from GitHub Actions and install it from the add-on repository. Route the existing Cloudflare Tunnel to that port; change the host port once and prove that updating only the tunnel target restores the same origin. From cellular data, confirm that the public HTTPS subdomain exposes only Kaleido. Install the shell on iPhone and Android, reopen each from its icon, and deliver a test notification that opens the correct route. Record delivery limitations and platform versions. Check passkey enrollment and sign-in on both phones; failures do not block email-code sign-in. |
| **1 — Foundation and single-owner sign-in** | 0 | Create the themed Ionic shell (light/dark, palettes, Dutch and English translations from the start), same-origin add-on, CI pipeline and migration/health path. Implement owner provisioning, email code via the transactional provider, session handling and basic tab routing. No other address can create or access the account; rate limits, expiry, replay rejection and session revocation are exercised. Restart keeps data; do not expose real journal data to the public endpoint yet. |
| **2 — Daily journal and category calendar** | 1 | Deliver first-run templates, category/status editing, archiving, category and day notes, attributed dates, unlimited log editing/backfill, and calendar states. Demonstrate the full online flow on a phone and exercise the examples in [Business rules](business-rules.md), including historical score snapshots and note independence. |
| **3 — Offline and multi-device** | 2 | Offline shell, IndexedDB projection, outbox, revisions, change feed, conflict UI and session transitions. On two installations, go offline, edit the same day, reload, reconnect, compare values and resolve without duplicates or silent loss. Cover request replay, atomic two-record save, deletion, authentication expiry, restored-server epoch and a service-worker update while a form is dirty. |
| **4 — Scheduled reminders** | 3 | Per-category settings, per-install subscriptions, server-side smart suppression, daylight-saving rules and notification deep links. On installed iPhone and Android, verify opt-in, denied permissions, notification tap with an expired session, a suppressed reminder after sync, a restart near a due time, and multiple devices. Keep both platforms usable without push; the server dispatches on schedule but device delivery is best effort. |
| **5 — V1 release** | 4 | Finish portable export, account deletion, Kaleido's daily database backup with retention, operation and recovery instructions, and mobile polish. Confirm live data persistence after upgrade and recovery from backup; exercise deletion races and offline-device behavior; verify notes never appear in cache logs/notifications. Review public deployment security before using real data. Verify the launch, interaction and accessibility criteria in [Product and mobile UX](product-and-ux.md) on physical phones, in both languages and both theme modes. Enable passkeys on every platform where they were validated, with recovery via email. |
| **6 — V1.5 insights** | V1 and useful history | Add deterministic trends, reason labels and day markers. Define missing-data handling and minimum sample rules before ranking patterns; make contributing dates visible. |
| **7 — V2 AI, if approved** | 6 and explicit privacy decision | On-demand explanations only is the proposal. Prepare compact, date-linked findings server-side; include notes only as explicitly authorized. An answer cites contributing dates, distinguishes correlation from causation, declines on insufficient data and avoids medical advice. Do not ship until provider retention, training, consent and deletion are reviewed. |

Passkeys are in V1 scope but enabled per platform only after validation; the email fallback is mandatory. Automatic health data ingestion, multiple logs per day, numeric measurements, proactive summaries, widgets and native packaging are later decisions, not prerequisites.

## Confirmed decisions

| Topic | Decision |
| --- | --- |
| Remote access | Public HTTPS subdomain via the owner's existing Cloudflare Tunnel; no VPN |
| Port | Configurable host port in the add-on Network tab, default `8099` |
| Hardware | `amd64` HAOS only |
| Distribution | Prebuilt image built by GitHub Actions and published to GHCR |
| Offline protection | Phone lock only; no in-app PIN |
| Email | Transactional email provider over SMTP, provider configurable |
| Passkeys | In V1, gated per platform on validation; email code as fallback |
| Language | Dutch and English in V1 |
| Appearance | System/light/dark mode and colour palettes (Lavender default); text size follows the phone |
| First run | Mockup categories offered as editable templates |
| Backfill | Unlimited into the past, never into the future |
| Backups | HA backups plus Kaleido's own daily SQLite backup in `/data/backups` |

## Decisions to close before the dependent phase

| Timing | Decision | Current proposal or constraint |
| --- | --- | --- |
| Phase 0 | Which subdomain, test phones (models and OS versions) and transactional provider? | Use a stable subdomain. Verify the sender domain (SPF/DKIM) with the provider. iOS 16.4 is the minimum for iPhone Web Push, not a claim that all versions at or above it have been validated. Basic delivery and route opening on both test phones are release gates; ordinary delays and occasional non-delivery are expected. Log measured dispatch and arrival separately. |
| Phase 1 | Exact palette set beyond Lavender | Reuse the palettes explored during the mockup rounds; check status-scale contrast in light and dark mode. |
| Phase 2 | Template scores | Propose scores for the mockup statuses; the owner reviews them in the first-run screen. |
| Phase 5 | Backup retention and naming | Propose 14 days of local daily backups; check name and host availability before publishing beyond personal use. |
| Phase 7 | External AI provider or local model; when can notes be used? | No decision or external transmission in V1. |

The public HTTPS decision supersedes the original server-location question: journal storage runs on the owner's HAOS installation; any external transport or service is separately evaluated.
