# Mobile UI Rework Design

## Intent

The current Ionic defaults feel dated compared with the clean, mobile-first Kaleido mockup. Restyle the Phase 1 screens to match its light, friendly visual language while keeping the existing Ionic React architecture and native-feeling interactions.

## Goals

- Use Nunito, a soft lavender-tinted page background, white rounded cards, subtle shadows, rounded controls, and the mockup's Lavender primary (`#4F46B5`).
- Give sign-in a branded hero and a compact email form; show the verification code as six distinct digit cells while retaining paste and one-time-code autofill.
- Add a compact app header with Kaleido branding and an avatar that opens Settings, plus a floating pill-style tab bar for Calendar, Log, and Categories.
- Present current empty-tab states and Settings in the same visual language, including the owner's email in a profile card.
- Use the mockup's app icon (`app/client/public/icon.svg`: a Lavender rounded square with a 3×3 tile grid whose last tile is an outlined "today" square) as the single source for the in-app brand mark, favicon, PWA icons (including a maskable variant with the grid scaled into the safe zone), the Apple touch icon, and the add-on's `icon.png`, `logo.png` and `dark_logo.png`. The avatar uses the solid palette primary with its contrast colour, as in the mockup.
- Preserve existing preferences, translations, authentication flow, accessibility, and selectable/pasteable text.

## Non-goals

- No desktop-specific sidebar or desktop layout redesign in this change.
- No functional calendar, logging, category, passkey, or public-signup features.
- Do not copy mockup sample personal notes or use them as product defaults.

## Constraints

- Keep Ionic React and reuse its components; do not replace the component framework.
- Self-host the mockup's licensed Nunito font and include its SIL Open Font License.
- Keep all UI text in English and Dutch translation files.
- Keep the four existing palettes and light/dark theme choices working.
- Target the latest iOS and Android versions, with responsive scrolling and usable controls around the on-screen keyboard.
- The mockup is a visual reference only; product behavior continues to follow the repository documentation.

## Approaches

1. **Restyle existing Ionic screens (chosen):** use Ionic components, CSS variables, and small page-level layout changes. This best matches the architecture, preserves existing flows, and avoids a new design system.
2. **Build a custom component system:** offers pixel-level control but duplicates Ionic and increases maintenance without improving this phase's scope.
3. **Replace Ionic:** conflicts with the documented architecture and would require rebuilding navigation and platform interactions.

## Design calls

- Keep the current mobile navigation model: a floating bottom tab bar, with Settings reached from the avatar rather than a new tab.
- Use a narrow, scrollable mobile content column; desktop-specific navigation is deferred.
- Align the Settings groups with the profile card using the same rounded surface and spacing. Show the selected theme as a tinted pill without changing the preference controls or adding mockup-only features.
- Since Phase 1 has no owner display name, derive the avatar's two initials from the local part of the authenticated email; show the full email in Settings without inventing a name.
- Keep a single accessible one-time-code input for keyboard, paste, and autofill behavior, styled to appear as six separate cells.
- Preserve the email-code flow and current page destinations. The only auth behavior changes are the two review fixes: encoded API routes must still receive Origin validation and `no-store`; a 401 from “sign out everywhere” must not be reported as success and instead sends the owner to sign in with an explanatory message.
