# Product and mobile UX

## Intent and release scope

The owner should be able to record a day quickly and distinguish difficult days from unrecorded days at a glance. Kaleido is a personal reflection tool, not a fitness scorecard or medical adviser.

**Version 1:** the owner and a few people they list in the add-on options, each with a journal of their own; an installable standalone PWA for both iPhone and Android; multiple devices; offline reading and logging after setup; editable categories, statuses and reminders; day and category notes; a category calendar; email-code sign-in plus passkeys (confirmed for V1, enabled per platform once verified on the owner's phones; email code always remains the fallback); Dutch and English UI; one light look, Whimsy; export and backup. The add-on runs on HAOS and is reachable remotely over public HTTPS. Sharing, public registration, numerical categories, multiple entries per category/day, health integrations, aggregate scoring and AI are out of scope.

Offline editing covers journal entries and notes. Changes to categories, statuses, reminders and account settings require a connection. The owner chose to rely on the device lock for offline access rather than adding a Kaleido PIN.

## Reference screens

| Screen             | Required interaction                                                                                                                                                                           |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Sign in         | Request a six-digit email code; show passkey sign-in when supported and enabled.                                                                                                               |
| 2. Verify code     | Accept pasted/autofilled codes, explain expiry, offer resend and a route back.                                                                                                                 |
| 3. Calendar        | Select category and date, browse months, distinguish missing data, and open the selected day for entry or editing. Details belong in the day card, not in calendar bubbles.                    |
| 4. Log             | Select one status; optionally write a category note and a separate day note. Save without connectivity once the device has been initialized, and make unsynced status clear.                   |
| 5. Categories      | List categories and their scales. Create or manage a category; retain access to archived history.                                                                                              |
| 6. Category editor | Edit name, prompt, ordered statuses, date attribution and reminder shortcut.                                                                                                                   |
| 7. Status editor   | Set label and position on a green-to-rose scale; show the resulting order with accessible alternatives to dragging.                                                                            |
| 8. Settings        | Manage account, language, reminders, passkeys, export, sign-out and erasing the journal.                                                                                                       |
| 9. Reminders       | Show enabled state, schedule and smart-reminder behavior for each category. If permission is denied, explain how to enable it without blocking logging.                                        |
| 10. Schedule       | Edit local time and weekdays; identify the time zone used.                                                                                                                                     |
| 11. Notification   | A tap opens a specific category and date, not an automatic edit or a notification action that writes data.                                                                                     |
| 12. Home Screen    | Install and launch Kaleido as a standalone app. Show platform-specific installation guidance when appropriate.                                                                                 |
| 13. Insights       | Opened from the month card in the calendar, per category: the last 12 weeks, the share of bad days per weekday, and links with other categories including the days behind them. Works offline. |

**Calendar layout:** consistent top header with account/settings access → month grid → bottom category and selected-day controls and month navigation → persistent Calendar / Log / Categories tabs. Preserve the Whimsy look and the one-handed layout. On small screens and with large text, allow scrolling; never clip the active control. Show the day note and category note distinctly when both exist. When the written analysis and HTML disagree, omit in-grid note bubbles and use the written behavior; mockup fixtures do not establish defaults or edge-case rules.

## First run, look and language

- **First run:** after the first sign-in, offer the mockup's example categories as editable templates (Sleep attributed to yesterday, Food and Exercise; no Water template) with their mockup statuses and proposed scores. The owner can accept, edit or skip each one before saving; nothing is created silently.
- **Look:** Whimsy is the only look: a light, warm design with no dark mode, colour palettes or appearance settings (this replaces the earlier decision for System / Light / Dark and four palettes; see [the redesign design](superpowers/specs/2026-12-22-whimsy-redesign-design.md)). The status scale runs from soft green to rose. It is deliberately pale, so a status is never told by colour alone. Text size follows the phone's system setting; there is no separate in-app font-size control in V1.
- **Language:** Dutch and English. The default follows the phone's language (Dutch when neither matches) and the owner can override it in Settings. Dates, weekdays and times are formatted for the selected language. Category and status names are owner content and are not translated; templates are created in the active language.
- Language is an owner preference stored on the server so every device matches; each device applies its cached value immediately at start-up to avoid a flash of the wrong language.

## Native-feeling interaction without a native wrapper

- Use Ionic tabs, route transitions, sheet modals, form controls, toasts and alerts; theme the library with the Whimsy tokens rather than rebuilding controls. Build the domain-specific calendar grid and ordered score preview; reuse the library's range control and form components where practical.
- Respect safe-area insets, the on-screen keyboard and platform back behavior. Returning from an editor should restore the selected category, date and scroll position. Respect reduced motion; use only subtle, interruptible motion for common transitions and no blocking animation on save.
- Prevent accidental text selection on tappable app chrome and calendar cells only. Keep notes, text inputs, codes and other useful content selectable and pasteable. Do not disable pinch zoom or browser accessibility globally. Use semantic controls, visible focus, and screen-reader names that include date and status; color alone never conveys a status. Aim for at least 44 × 44 CSS pixels for frequent touch targets, and keep smaller calendar cells well spaced or supply an accessible alternative on narrow screens.
- The calendar remains usable on slow or lost connectivity. Show distinct loading, missing, no-category, pending and conflict states. A pending save must not look like a synchronized save. Never reload a dirty form on app update.
- Verify with physical phones in standalone mode: a cold start, month navigation, back gestures, large text, screen readers, reduced motion, keyboard dismissal and long-press behavior. Measure a proposed budget of p95 at or below 100 ms from tap to visible feedback for cached day selection and status selection on the target phones; assess route-animation smoothness separately on the same devices.
