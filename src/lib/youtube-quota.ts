import "server-only";

import { recordApiCall, recordBandwidth, today } from "@/lib/youtube-db";
import ytRedis from "@/lib/yt-redis";

/**
 * Single-key YouTube Data API quota tracker.
 *
 * Phonq uses one Google Cloud API project/key from `YOUTUBE_API_KEY` — one client
 * must have exactly one project (Developer Policies III.D.1.c). YouTube grants
 * a 10,000-unit/day general pool (Phonq only spends it on `videos.list` and
 * `playlistItems.list`), plus separate buckets of 100 `search.list` calls and
 * 100 `videos.insert` calls per day.
 *
 * Internally a search is charged as 100 units against `YOUTUBE_DAILY_QUOTA`,
 * which reproduces the 100 searches/day default and keeps the existing
 * single-counter design. After a quota increase, set `YOUTUBE_DAILY_QUOTA` to
 * 100 x the approved daily search calls so both buckets stay in sync.
 * Counters live in Redis with a 24h TTL (`quota:youtube:{op}:{date}`) and are
 * mirrored to `api_call_log` for burn-rate visibility.
 *
 * There is no key pool or rotation. A key rejected with 403/429 is charged to
 * its daily limit so the app degrades cleanly instead of retrying a broken key
 * for the rest of the day.
 */

export type OpType = "search" | "playback";

/** Internal quota cost per operation. `search` is modelled as 100 "units" to
 * mirror YouTube's separate 100-call/day search bucket (see module doc). */
export const UNIT_COST: Record<OpType, number> = {
  search: 100,
  playback: 1,
};

const DEFAULT_DAILY_LIMIT = 10000;
const COUNTER_TTL_SECONDS = 24 * 60 * 60;

/** Human endpoint name (API path basename) for the monitoring log. */
export function endpointFor(path: string): string {
  return path.split("/").pop() ?? path;
}

/** The single configured YouTube Data API key, trimmed; null when unset. */
export function getYouTubeKey(): string | null {
  const key = process.env.YOUTUBE_API_KEY?.trim();
  return key || null;
}

/** True when a YouTube API key is configured. */
export function hasYouTubeKey(): boolean {
  return getYouTubeKey() !== null;
}

/** Daily unit limit for the configured key (env-overridable). */
export function dailyQuotaLimit(): number {
  const fromEnv = Number(process.env.YOUTUBE_DAILY_QUOTA);
  return Number.isFinite(fromEnv) && fromEnv > 0 ? Math.floor(fromEnv) : DEFAULT_DAILY_LIMIT;
}

function counterKey(op: OpType): string {
  return `quota:youtube:${op}:${today()}`;
}

/** Units already charged to `op` today (0 when absent or Redis is down). */
export async function usage(op: OpType): Promise<number> {
  return ytRedis.readCounter(counterKey(op));
}

/**
 * Reserve quota for one call and return the API key, or null when no key is
 * configured or today's budget is spent. Reserving up front stops concurrent
 * requests from all passing the same check before any of them records usage.
 */
export async function reserveQuota(op: OpType): Promise<string | null> {
  const key = getYouTubeKey();
  if (!key) return null;
  const cost = UNIT_COST[op];
  const limit = dailyQuotaLimit();
  // No safety margin: with the documented 100:1 ratio the internal limit is
  // already conservative. A 2% margin used to stop at 98 searches while the
  // status endpoint still advertised 100, which made the two disagree.
  const used = await usage(op);
  if (used + cost > limit) return null;
  await ytRedis.incrCounter(counterKey(op), cost, COUNTER_TTL_SECONDS);
  return key;
}

/**
 * Charge the remaining headroom after YouTube rejects the key with 403/429 so
 * the app stops calling it until tomorrow instead of retrying all day.
 */
export async function markQuotaExhausted(op: OpType): Promise<void> {
  const used = await usage(op);
  const remaining = Math.max(0, dailyQuotaLimit() - used);
  if (remaining > 0) {
    await ytRedis.incrCounter(counterKey(op), remaining, COUNTER_TTL_SECONDS);
  }
}

/** Ledger-only bookkeeping after a successful call (quota was reserved already). */
export async function recordUsage(op: OpType, units: number, endpoint: string): Promise<void> {
  await recordApiCall(null, endpoint, units);
  // Piggyback: hand the accumulated Redis bandwidth meter to the daily ledger
  // so a runaway cache job shows up before the monthly egress budget is spent.
  const bandwidth = ytRedis.flushUsage();
  if (bandwidth.ops > 0) void recordBandwidth(bandwidth);
}

export interface QuotaStatus {
  configured: boolean;
  /** Configured general-unit ceiling (also drives the legacy internal model). */
  dailyLimit: number;
  /** General (videos.list / playlistItems.list) units used today. */
  generalUnitsUsed: number;
  /** Search units used today in the legacy 100-units-per-search model. */
  searchUsed: number;
  /** General units used today, retained as an alias for existing dashboards. */
  playbackUsed: number;
  /** Sum of the two independent buckets; not comparable to dailyLimit. */
  internalUnitsUsed: number;
  searches: number;
  searchBudget: number;
  searchesRemaining: number;
}

/**
 * Today's single-key quota snapshot for GET /api/youtube/quota.
 *
 * YouTube exposes independent buckets. `generalUnitsUsed` reports only the
 * general pool; `internalUnitsUsed` is kept for legacy dashboards that sum the
 * two counters, but must not be compared with `dailyLimit`.
 */
export async function getQuotaStatus(): Promise<QuotaStatus> {
  const [searchUsed, playbackUsed] = await Promise.all([usage("search"), usage("playback")]);
  const limit = dailyQuotaLimit();
  const searchBudget = Math.floor(limit / UNIT_COST.search);
  const searches = Math.round(searchUsed / UNIT_COST.search);
  return {
    configured: hasYouTubeKey(),
    dailyLimit: limit,
    generalUnitsUsed: playbackUsed,
    searchUsed,
    playbackUsed,
    internalUnitsUsed: searchUsed + playbackUsed,
    searches,
    searchBudget,
    searchesRemaining: Math.max(0, searchBudget - searches),
  };
}
