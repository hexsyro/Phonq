# Design system

Phonq keeps its recognizable purple identity. This document records the refined visual system used after the UI upgrade; it is a guide for future changes, not a product fact sheet. See `PRODUCT.md` for product truth.

## Principles

- **Discovery first.** The next track, subgenre or radio should be obvious within a glance.
- **Quiet surfaces, loud music.** Chrome recedes so artwork, waveforms and track titles carry the energy.
- **Free and legal is proof, not decoration.** Use the existing claims exactly; never imply paid tiers, ads or previews.
- **One system everywhere.** Marketing pages, the app shell and the persistent player share tokens, radii, focus states and motion.
- **No invented proof.** Do not add testimonials, counts, status claims or partner logos that are not in product content.

## Tokens

All tokens live in `src/app/globals.css` and are exposed to Tailwind through `@theme inline`.

### Color

The palette remains OKLCH purple. Light and dark themes share the same semantic names:

- `background` / `foreground` — page canvas and primary text.
- `surface` / `surface-raised` — section bands, inputs, popovers and cards.
- `card` / `card-foreground` — primary content surfaces.
- `primary` / `primary-foreground` — actions, active navigation, focus and accent.
- `primary-soft` / `primary-soft-foreground` — low-emphasis purple panels such as active nav items, CTA bands and quick-pick chips.
- `secondary`, `muted`, `accent`, `destructive`, `success` — supporting semantics; each has a foreground where used.
- `border` / `border-strong` / `input` / `ring` — hairlines, emphasis borders and focus rings.

Do not use raw purple hex values in components. Use the semantic tokens so both themes stay coherent.

### Shape and elevation

- Base radius: `--radius` (`0.875rem`). Buttons and inputs use smaller radii; cards and panels use `rounded-xl` / `rounded-2xl`.
- Elevation is restrained: a 1px border plus a very soft shadow for cards; `shadow-md` on interactive hover; `shadow-lg` only for transient menus and dialogs.
- Prefer hairline separators and grouped panels over floating glass cards.

### Type

- `font-sans` (Inter) for UI and body copy.
- `font-display` (Space Grotesk) for headings, stat values and card titles.
- Headings use tight tracking (`-0.03em`) and balanced wrapping.
- Body copy uses `1.55` line height and pretty wrapping.
- Minimum visible UI text is 11px; avoid 7–10px labels.

### Motion

Use the existing utilities in `globals.css`: `animate-fade-up`, `animate-slide-up`, `animate-fade-up-out`, `animate-eq`, `animate-burst`. Motion is short, easing-based and respects `prefers-reduced-motion`.

Never add a persistent `transform` to the player bar: it would become the containing block for the fixed queue panel and dialogs.

## Components

- **Button** (`src/components/ui/button.tsx`): variants `default`, `secondary`, `outline`, `ghost`, `destructive`, `link`; sizes `sm`, `default`, `lg`, `icon`. `asChild` preserves child props and classes. Every button has a visible focus ring and an active press state.
- **Card**: `rounded-xl`, hairline border, soft shadow. Compose with existing header/title/description/content/footer parts.
- **Input**: `surface-raised` background, `input` border, stronger purple focus ring. Add `aria-label` when a visible label is absent.
- **Badge**: small, rounded-md semantic labels. Use `secondary` for neutral metadata, `accent` for purple-tinted metadata.
- **Dialog**: portaled to `document.body`; focus trap, Escape handling, body scroll lock and focus return are behavior-critical. Do not mount a dialog inside a transformed/blurred ancestor.
- **SectionHeading / PageHero**: context `eyebrow` is exposed to assistive technology inside the heading, not rendered as a visual kicker above it.
- **EmptyState / Skeleton**: restrained dashed/solid panels with token colors. Keep loading shapes close to final content shapes.

## Surface patterns

### Marketing

- Sticky nav and app header use solid `background`, not `backdrop-blur`.
- Hero: large centered display heading, single explanatory paragraph, two clear actions, then the free/legal/open-source proof line. Decorative waveform bars are `aria-hidden`.
- Stats: four equal cells separated by hairlines on a `surface` band.
- Value props: one composed lead panel plus stacked supporting rows; avoid generic grids of icon cards.
- Footer: solid `surface`, sentence-case column headings, product facts unchanged.

### App shell

- Sidebar is grouped into **Discover** and **Your library**. Active items use `primary-soft`, a single left indicator and `aria-current="page"`.
- Header search is a real `role="search"` form with `aria-label` and a 40px control height.
- Main content reserves space using `--player-offset`, measured from PlayerBar only when a track is active; no permanent empty gutter when idle.
- Browse grids use a single column at the narrowest widths to account for the collapsed 64px sidebar.

### Player

- Fixed bar: solid `background`, `border-t border-border-strong`, persistent waveform, controls, queue.
- Mobile shows compact track title and artist above the progress row.
- Overlay tooltips and badges are solid tokens, not blurred glass.
- The queue panel remains portaled to `document.body`.

### Track cards and strips

- Cards use hairline borders, soft shadows and a subtle hover lift; focus-within also reveals controls.
- Play/download/like overlays are solid dark circles with white icons and track-specific accessible names.
- Artist and album links have at least 24px tall targets.
- Strip headings carry context labels in screen-reader-only text.

## Accessibility baseline

- Lighthouse on `/` after the upgrade: Accessibility `1.00`, Best Practices `0.96`, SEO `1.00`. The remaining Best Practices deduction is the catalog's degraded-fallback console error when `JAMENDO_CLIENT_ID` is missing from the Vercel project environment.
- Global `:focus-visible` fallback covers links, buttons, inputs, summaries and tabindexed elements.
- Hover-only actions must also appear on `group-focus-within` or `group-focus-visible`.
- Icon-only controls require `aria-label`.
- Do not add always-present `aria-expanded="true"` or `[role="dialog"]` / `[role="menu"]`: global player shortcuts are intentionally suppressed while those are present.

## Do not change

- Product name, logo, copy, routes, CC licensing claims and free/no-ads/no-paywalls promise.
- Server auth boundary in `src/app/app/layout.tsx`.
- Player fixed positioning, `slide-up` keyframe, queue portal, slider keyboard seeking, volume wheel behavior, YouTube gating, localStorage volume persistence and global shortcut suppression.
- Dropdown portal positioning and focus routing; Dialog focus trap and scroll restore; ThemeToggle mounted guard.

## Change checklist

1. Use existing tokens; avoid new one-off colors and gradients.
2. Preserve keyboard and touch affordances.
3. Keep labels truthful and claims sourced from `PRODUCT.md`.
4. Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.
5. Run `.opencode/skills/impeccable/scripts/impeccable.cmd detect --json --changed` if UI files changed.
6. Re-audit the changed surface in a browser.
