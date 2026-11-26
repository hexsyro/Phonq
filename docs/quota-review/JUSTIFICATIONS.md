# Copy/paste text for the written fields

Replace `[brackets]` with real values from `MEASUREMENTS.md`.

## Short maintainer bio (use if a free-text "about you" field appears)

> Phonq grew out of my own listening habit — I wanted an easy way to play phonk and Brazilian funk tracks that have no legal direct stream, so I built a player and open-sourced it. It's outside my professional work: I'm a Python/ML engineer (hexsyro) with a dozen+ public, mostly MIT-licensed tools built with pytest and GitHub Actions. I maintain Phonq's catalog fallback ladder, Redis/quota ledgers and IFrame playback path myself. Repo: https://github.com/hexsyro/Phonq. 73 stars, active weekly commits. No ads, no charges, no API keys in the repository.

Note to self: followers, achievement badges and the rest of the GitHub profile do not help here. Links and commit history do.

## Section 3 — "Describe your organization's work as it relates to YouTube" (5,000 char limit)

> Phonq is a free, open-source music player I built as a personal listening project for phonk and Brazilian funk. These subgenres are often available only as YouTube videos, so the app uses the YouTube Data API to look up public video metadata and plays the tracks through YouTube's official IFrame player. The project is non-commercial, has no ads, and is maintained in public on GitHub at https://github.com/hexsyro/Phonq. Jamendo, a licensed direct-stream provider, remains the primary catalog; YouTube only fills genre gaps. We cache lookups, refresh metadata, and never download, copy, resell or reuse YouTube content.

## Section 5 — general quota justification

> Phonq's primary catalog is Jamendo (direct, licensed streams, no API quota). YouTube is used only for niche phonk subgenres such as Brazilian funk where no legal direct stream exists. We avoid per-user live searches: queries are cached 24h in Redis, song metadata 12h, and cold metadata is fetched in batches of up to 50 IDs with `videos.list` (1 unit). Over the last [14] days our ledger shows a peak of [X] general units/day and [N] days where the quota blocked catalog fills. We request [Z] general units/day (default 10,000) to keep those genre gaps populated for roughly [M] monthly listeners. All YouTube tracks play via the official IFrame player; no downloads, no ads on YouTube content, and stored metadata is refreshed or deleted within 30 days.

## Section 5 — `search.list` justification

> `search.list` is only called for a song title + artist that is not already in our Postgres/Redis cache, after the provider ladder has failed. A 24h query cache, a 2h negative cache for known misses, a 60s in-process dedupe guard, and manual playlist-based seeding keep this at [S] calls/day. The default 100 calls/day is exhausted on [N] of the last [14] days, leaving [Y]% of genre-gap lookups unresolved. We request [S'] calls/day (a [~5×] increase) so new phonk releases can be resolved without affecting playback for existing tracks.

## Optional supporting note (Section 6 "Other Supporting Materials")

> Phonq started as a hobby project and is maintained outside my professional work with the same engineering discipline as my ML tooling: public issues, CI (pytest equivalent: Vitest, ESLint, typecheck), a documented architecture, and a changelog. The repository is MIT licensed and the API key is supplied only through an environment variable, never committed.
