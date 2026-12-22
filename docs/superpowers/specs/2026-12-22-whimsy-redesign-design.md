# Whimsy redesign

Status: proposed, 2026-12-22. First of two pieces; reminders get their own design after this one.

## Intent

The owner designed a "Whimsy" look for Kaleido on a Claude Design canvas and wants the app to look and
feel like it, on the phone first. A bug comes with it: a long status name makes the Add status sheet
wider than the screen, so the phone has to be rotated to use it.

Visual source: [Kaleido canvas](https://claude.ai/artifact/QRBK9JixEoNpoAmdt28h9U), pages **Whimsy**
(`project/WhimsyApp.dc.html`, `project/WhimsyAnimaties.dc.html`) and **Speels** (`project/Speels*.dc.html`,
for extra animation ideas only; its purple tile style is not used). This document wins where the two
differ.

## Scope

**Goals**

- Every screen that exists today looks like Whimsy, including loading, error, empty and archived states,
  alerts, toasts and sheets.
- Whimsy is the only look. The palette and light/dark settings go.
- Portrait phones from 320 to 430 px wide work first, on iOS and Android: with the keyboard open, with
  large system text, with no horizontal scrolling anywhere.
- The animations listed below.
- The wide-sheet bug is fixed at its cause.

**Not in this change**

- Reminders and push notifications (chosen by the owner, designed next). No Meldingen row or
  Herinnering row until they work.
- Passkeys, account creation, data export, display name. The canvas shows them; the app does not have
  them.
- New navigation, new screens, desktop layout, offline support.

**Would make this a failure**

- An animation that delays typing, tapping or saving.
- A decoration that covers a control, takes a tap or pushes the main button off a small screen.
- Status told by colour alone.

## Approaches

1. **Restyle the Ionic screens (chosen).** Keep Ionic React, routing, sheets and form controls; replace
   the theme, add decoration components and CSS animations. Keeps behaviour, accessibility and tests.
2. **Hand-built components instead of Ionic.** Closer pixels, but navigation, sheets, focus handling and
   the keyboard behaviour would have to be rebuilt. Much more risk on phones.
3. **Port the canvas markup into React.** Fast visual match, but it is inline-styled mockup code with
   sample data and no states, and it would throw away what Ionic does.

## Look

**Colours** (only these; no dark variant, `color-scheme: light`):

| Use                                                | Value                                             |
| -------------------------------------------------- | ------------------------------------------------- |
| Page background                                    | `#FBF4EA`                                         |
| Surface (cards, sheets, tab bar)                   | `#FFFCF6`                                         |
| Input background                                   | `#FFF9F0`                                         |
| Primary                                            | `#9A4F68`, white text on it                       |
| Text / muted text                                  | `#46343A` / `#6F5F64`                             |
| Divider / card edge / strong edge                  | `#EBDDCB` / `#E8D8C4` / `#DCC8AE`                 |
| Status scale, good to bad                          | `#A9D0B2` `#D2E0A6` `#F6E0A0` `#F4BC98` `#E899A8` |
| Errors and destructive actions (not on the canvas) | `#A3263A`                                         |

The table is the interface's colours; illustrations and the avatar's gold ring keep their canvas colours.

A status colour is a mix in sRGB of the two nearest scale stops for its score (stops at 0, 25, 50, 75,
100). Score words are unchanged.

**Type:** Fraunces 600 for headings (page titles about 34 px, card titles 17 px), Fraunces italic for the
log question, Nunito for everything else. Both self-hosted, OFL. Sizes in `rem` so phone text size works.

**Shapes:** cards radius 26 px, 1.5 px edge, soft warm shadow; inputs radius 16 px; buttons and chips
pill-shaped (22 px). Touch targets at least 44 px.

**Beads:** status swatches, score-track markers, calendar days and summary dots are glass beads (colour
plus a white highlight and a soft inner shadow). Unlogged and future days are dashed circles. Today has a
primary ring; the selected day a primary outline.

**Icon:** the tulip replaces the tile icon: in-app mark, favicon, PWA icons including maskable,
apple-touch icon, and the add-on's `icon.png`, `logo.png`, `dark_logo.png`. Manifest and `theme-color`
follow the new background.

## Screens

| Screen          | Change                                                                                                                                                                                                                                                                           |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Header          | Tulip mark and "Kaleido" in Fraunces; avatar with a gold ring. The category editor shows the mark and name without the avatar, so a half-filled form is not left by accident.                                                                                                    |
| Tab bar         | Full-width surface with a scalloped top edge; the active tab has a tinted pill.                                                                                                                                                                                                  |
| Sign in         | Garland with hanging stars, large tulip, italic tagline, row of beads, flower field, email card. No passkey or sign-up.                                                                                                                                                          |
| Code            | Tulip, "Check je mail", six cells, resend link, Back and Sign in at the bottom, sparkles and flowers.                                                                                                                                                                            |
| Calendar        | Category title, month and days logged, streak line; month card with round beads; summary card with bar and the existing legend (the canvas omits it; kept so colour is not the only cue); bottom card with category pills, selected day and month arrows. Season weather behind. |
| Log             | Title and date, hanging crystal, italic question, option cards with beads (chosen one gets a primary edge, tint and a tick in the bead), notes, bottom card with category pills and Save.                                                                                        |
| Categories      | Flower meadow, cards with serif name, prompt, count and bead track, "+ New category", order mode and archive restyled.                                                                                                                                                           |
| Category editor | Serif title, fields, the Today/Yesterday choice (not on the canvas, kept), statuses card with bead track and ranked rows, footer Cancel / Save.                                                                                                                                  |
| Status sheet    | Rounded sheet with handle, name, score chip, gradient slider with a bead thumb and dots for the other statuses, ranked comparison with the new one marked, Cancel / Add.                                                                                                         |
| First run       | Template cards in the category card style.                                                                                                                                                                                                                                       |
| Settings        | As on the canvas: the normal header (avatar ringed in primary), the tab bar with no tab selected, no back button. Profile card (initials and email), Language row (not on the canvas, kept), sign out and sign out everywhere. Appearance is removed.                            |

All text stays translated in Dutch and English. The canvas is the reference for layout and decoration,
not for sample data or wording; existing wording stays unless a new element needs text.

## Animations

CSS and inline SVG only, no animation library. With reduced motion on, everything stands still in its
final state and the weather particles are hidden.

| Name              | When                          | What happens                                                                                                                                                                                                                                   |
| ----------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rise in           | A screen is entered           | Its blocks fade up 14 px, slightly staggered.                                                                                                                                                                                                  |
| Calendar bloom    | Month data arrives            | Day beads open from the middle of the grid outwards.                                                                                                                                                                                           |
| Glass glint       | Right after the bloom         | A light streak crosses the beads, top left to bottom right.                                                                                                                                                                                    |
| Kaleidoscope turn | Previous or next month        | The old grid turns away, the new one turns in.                                                                                                                                                                                                 |
| Season weather    | Calendar, by the month shown  | Dec to Feb snow, Mar to May blossom, Jun to Aug fireflies, Sep to Nov leaves, plus a matching corner glow. Behind the content.                                                                                                                 |
| Tulip bloom       | A status is chosen and saved  | Full screen: the tulip opens with its middle petal in the status colour, closes (the side petals are lilac and blue, never a status colour), and that petal draws together into a pearl that flies to the day on the calendar. A tap skips it. |
| Jelly press       | Any button or bead is pressed | Squash and spring back.                                                                                                                                                                                                                        |
| Sliding tab       | Tab change                    | The pill slides to the new tab with a small overshoot.                                                                                                                                                                                         |
| Status ripple     | A status is picked            | A ring ripples from its bead and a wash of its colour crosses the card.                                                                                                                                                                        |
| Streak fireflies  | Calendar, streak of 2 or more | "5 days in a row" with fireflies around it, one per day up to 14.                                                                                                                                                                              |
| Idle life         | Always                        | Stars twinkle, crystal and flowers sway, today's ring pulses.                                                                                                                                                                                  |

**Streak:** for one category, the number of consecutive calendar days with a log, counting back from the
date a new log defaults to (today or yesterday). If that date has no log yet, count back from the day
before, so the streak is not lost until the day is over. The server computes it and returns it per
category with the journal.

## Behaviour details

- **When animations replay:** bloom and glint play on the first load, a month change and a category
  change, not when a month is quietly reloaded after returning to the tab or saving. Rise in plays once
  each time a screen is built, not on every tab switch. A new month turns in as empty circles and blooms
  when its data arrives; quick repeated taps jump to the latest month.
- **Short screens and large text:** the bottom card on Calendar and Log stays fixed. When the screen is
  too short for it (small phone, keyboard open, large text), it scrolls with the page instead. Save is
  always reachable.
- **Note:** a calendar day has no note marker. The screen-reader label says a day has a note.
- **After saving:** choosing a status and pressing Save ends on the Calendar, at that category and
  month, with the day selected. A save of only a note, or one asked for by the "unsaved changes"
  question, stays put with the small tulip message. With reduced motion the Calendar opens without the
  animation and shows that message.
- **Colour and status:** as today and on the canvas, a calendar day shows its status by colour. The name
  is in the selected-day card, the legend and the screen-reader label. The Whimsy scale is pale
  (about 1.3 to 2.1:1 on the card surface) and is kept as designed.

## The bug

Cause: the sheet and log layouts are CSS grids whose single column grows to the longest unwrapped status
name (measured 517 px on a 375 px screen). Fix: grid columns may shrink (`minmax(0, 1fr)`) wherever this
pattern occurs, and long status names wrap. Done when no screen scrolls sideways at 320 px with 60
character category and status names.

## Other changes

- Settings preferences shrink to language. `PUT /api/preferences` takes only `language`; the session no
  longer returns `theme` or `palette`. The database columns stay, unused, so there is no migration.
- `README.md`, `product-and-ux.md`, `development-phases.md`, `business-rules.md` and `architecture.md`
  record that Whimsy is the only look (it replaces the confirmed palette and dark-mode decision).
- `theme.css` is rewritten and split by concern. The unused old status scale (`theme.ts`) is removed.
- Code outside what the redesign touches is left alone.

## Checking it

- Tests, typecheck, lint and formatting pass. New logic (streak, season, colour mix) has tests.
- Every screen is looked at in a browser at 320 x 568, 375 x 812 and 430 x 932, in both Ionic modes
  (iOS and Android), at normal and 200% text, with reduced motion on and off, and compared with the
  canvas.
- A real phone check is the owner's: keyboard, safe areas, installed icon and animation smoothness can't
  be proven in a desktop browser.

## Left to the builder

File and component layout, the exact SVG drawings, animation timing curves, and spacing details not
visible on the canvas.
