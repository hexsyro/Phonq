# Measurements to collect before requesting a number

Google wants a number tied to real usage, not a guess. Collect **14–30 consecutive days** from the existing ledgers.

## Where the data lives

| Table / counter | What it gives you |
|---|---|
| `api_call_log` in the **dedicated YouTube DB** (`endpoint`, `unit_cost`, `called_at`) | Per-endpoint daily calls and units. Phonq logs a search as 100 internal units. |
| `redis_usage_log` in the same DB | Cache hit/miss and bandwidth — evidence that caching is already aggressive. |
| `quota:youtube:{search,playback}:{YYYY-MM-DD}` | Live Redis counters used by `reserveQuota()`, keyed by Pacific Time date. |
| `GET /api/youtube/quota` | Daily status: `generalUnitsUsed` (general pool), `internalUnitsUsed` / `unitsUsed` (legacy 100:1 total), `searches`, `searchesRemaining`, `budget`. |

Useful query (adjust the window as needed):

```sql
SELECT
  called_at::date AS day,
  endpoint,
  SUM(unit_cost) AS units,
  COUNT(*) AS calls
FROM api_call_log
WHERE called_at >= now() - interval '14 days'
GROUP BY 1, 2
ORDER BY 1 DESC, 2;
```

Run it against the dedicated catalog DB, not the main app DB:

```bash
psql "$YOUTUBE_DATABASE_URL" -c "
SELECT
  (called_at AT TIME ZONE 'America/Los_Angeles')::date AS pt_day,
  endpoint,
  SUM(unit_cost) AS units,
  COUNT(*) AS calls
FROM api_call_log
WHERE called_at >= now() - interval '14 days'
GROUP BY 1, 2
ORDER BY 1 DESC, 2;
"
```

`YOUTUBE_DATABASE_URL` is required in production; in local dev/test, where the
fallback main DB is allowed, substitute `$DATABASE_URL`.

## Fill this in

| Metric | Value |
|---|---|
| Peak general units/day (exclude internal search units) | ______ |
| Peak internal search units/day ÷ 100 = search calls/day | ______ |
| Days hitting `quota:youtube:search:*` cap or 403/429 | ______ / 14 |
| Failing genre-gap lookups (approx %) | ______ % |
| Monthly users of Phonq (from Vercel/analytics) | ______ |
| Requested general units/day | ______ |
| Requested `search.list` calls/day | ______ |
| Ratio check: general = 100 × search calls | ______ |

Choose the smallest number that removes the measured failures with ~2× headroom. For a niche gap-fill use case, a modest ask (e.g. 50,000 general + 500 searches) is more credible than a huge one.
