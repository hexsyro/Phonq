# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary users are phonk discovery fans: people exploring subgenres, radios and fresh drops whose main job is finding the next track fast. Returning listeners also use the player, queue, playlists and listening history. First-time visitors evaluate the service before signing in.

## Product Purpose

Phonq is a free, open-source phonk music streaming platform. It makes hundreds of thousands of Creative Commons tracks available to stream in full without ads, paywalls or previews, and helps listeners discover phonk through subgenres, radios and personalized picks. Success means a listener can find something they love and play it immediately, on any device.

## Positioning

The entire catalog is Creative Commons licensed, streamed legally in full, forever free — with no ads and no paywalls. Discovery is phonk-only: every track is classified into a phonk subgenre.

## Operating Context

Listeners move between a public marketing site and an authenticated app. Core workflows are browsing fresh drops and subgenre strips, tuning into radios, searching tracks/artists/albums/tags/BPM, building playlists and favorites, and controlling a persistent player with a live waveform, queue, shuffle, repeat and volume. Library data syncs across devices after Google OAuth sign-in. Legal downloads are offered where the artist allows.

## Capabilities and Constraints

- Next.js 16 App Router, React 19, TypeScript 5.9, Tailwind CSS 4 with OKLCH purple tokens.
- Existing routes and features stay working except host-binary YouTube downloads, which are removed for Vercel-only operation.
- Phonq name, logo, product facts and CC licensing claims stay intact and truthful.
- Catalog comes from Jamendo with Postgres cache and static fallback; YouTube can fill genre gaps.
- Environment: Neon Postgres via Prisma 7, Upstash Redis, Auth.js v5, Vercel serverless only.
- No paid tiers, ads, or preview-only streams may be introduced.

## Brand Commitments

Name: Phonq. Tagline used in the app: "The free home of phonk." Free, legal, open source (MIT). No ads, no paywalls. The existing logo and recognizable purple identity are the incumbent brand and are not replaced by this UI upgrade.

## Evidence on Hand

- `README.md`: product description, feature list, stack, setup and licensing.
- `src/content/site.ts`, `src/content/features.ts`, `src/content/genres.ts`: public product copy.
- `docs/screenshots/app.png` and `docs/screenshots/landing.png`: existing captures, if present.
- Live catalog via `src/lib/catalog.ts` with cached/static fallback.
- No customer testimonials, subscriber counts, or benchmark claims are available; do not fabricate them.

## Product Principles

- Make the free/legal/full-track promise visible wherever a listener decides to play or sign up.
- Optimize for finding the next track with the fewest steps.
- Keep the player and library persistent across the whole app.
- Treat phonk subgenres as the primary discovery language.
- Preserve openness: no ads, no paywalls, no invented proof.
