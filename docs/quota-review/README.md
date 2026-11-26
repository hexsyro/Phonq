# Phonq — YouTube API quota review pack

Everything needed to apply for a **free** YouTube Data API quota increase:

- `FORM-ANSWERS.md` — field-by-field answers for the current audit form
- `JUSTIFICATIONS.md` — copy/paste text for the written fields
- `EVIDENCE-CHECKLIST.md` — screenshots and documents Google requires
- `architecture.mmd`, `user-flow.mmd` — diagrams to export as PNG/PDF for Section 6
- `MEASUREMENTS.md` — the numbers to collect before choosing a request size

Form: https://support.google.com/youtube/contact/yt_api_form
Project number: **628796796417** (Project ID `phonq-504811`; the form asks for the number).

## Rules for this application

1. Submit from the Google account that owns the GCP project. One submission, no duplicates.
2. Use **one** GCP project for Phonq. Extra projects/keys to multiply quota violate Developer Policies III.D.1.c.
3. Request only endpoints Phonq actually uses: `search.list`, `videos.list`, `playlistItems.list`. `channels.list` was removed from the runtime path, so do not request it. Do **not** request `videos.insert`.
4. Keep the requested general quota at **100 × the requested daily search calls**. YouTube exposes independent buckets, but Phonq deliberately keeps a conservative single-counter model: a search is charged as 100 internal units against `YOUTUBE_DAILY_QUOTA`, so after approval set it to the approved general number. Example: 50,000 general units + 500 `search.list` calls/day → `YOUTUBE_DAILY_QUOTA=50000`.
5. Quota increases are free. Never pay anyone for this, and never embed the API key in the public repo.

## Current state of the repo (fixed while preparing this pack)

- Legal pages now disclose YouTube API Services, link Google's Privacy Policy and YouTube ToS, state a 30-day metadata window, deletion rights, and revocation instructions.
- Legal pages render absolute URLs as real links (`linkify` in `src/app/(marketing)/legal/[slug]/page.tsx`).
- YouTube prune defaults to 30 days and removes any row not refreshed in 30 days. Vercel Cron runs it daily at 03:00 UTC (`/api/cron/prune-youtube`, secret `CRON_SECRET`).
- Channel scoring no longer derives metrics from subscriber/view statistics, and `channels.list` is no longer called at all.
- Shared Redis claims limit each genre/query to one live search per PT day across serverless instances; cached/DB lookups work even with no API key.
- Production now requires `YOUTUBE_DATABASE_URL`; YouTube metadata, logs and ledgers always go through `ytDb`.
- YouTube playback requires explicit disclosure acceptance; `/api/youtube/fill` and `/api/youtube/resolve` return 403 until the cookie is set.
- Cards, rows and the player bar show a visible `YouTube` source badge.
- Settings → Delete YouTube data removes YouTube-derived history and unshared cached metadata; account deletion runs the same cleanup.
- Quota status separates general units from the legacy internal 100:1 counter, and the 2% reserve that capped searches at 98/day was removed.
- Stale "100 units per search" comments and the obsolete 10-project pool note were corrected.

Remaining manual work is listed in `EVIDENCE-CHECKLIST.md`.
