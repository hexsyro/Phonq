import "server-only";

import ytRedis from "@/lib/yt-redis";
import { hasPhonkSignal, normalizeSignalText } from "@/lib/phonk-genres";
import {
  UNIT_COST,
  dailyQuotaLimit,
  endpointFor,
  getQuotaStatus,
  hasYouTubeKey,
  markQuotaExhausted,
  recordUsage,
  reserveQuota,
  type OpType,
} from "@/lib/youtube-quota";
import {
  findGeneralSongs,
  generalUnitsUsedToday,
  findSongByVideoId,
  findSongsByGenre,
  findSongsByIds,
  findAllSongs,
  redisUsageToday,
  searchSongFuzzy,
  thumbnailFor,
  touchLastPlayed,
  today as youtubeToday,
  unitsUsedToday,
  upsertSong,
  type SongInput,
} from "@/lib/youtube-db";

/**
 * YouTube Data API v3 client for the hybrid catalog layer.
 *
 * Phonq's primary catalog is Jamendo (legal, direct audio, no quota). YouTube
 * fills genre gaps where Jamendo's CC catalog is thin (e.g. Brazilian funk) and
 * provides a "Play on YouTube" fallback for any track via the IFrame Player API.
 *
 * Stack:
 *
 *   Layer 1 — single-project quota tracker (`youtube-quota`). 1-unit reads draw
 *     from 10,000 units/day; `search.list` has its own 100-call/day bucket and is
 *     modelled internally as 100 units to keep one counter. Usage is metered in
 *     Redis (`quota:youtube:{op}:{date}`, 24h TTL); a key rejected by YouTube is
 *     charged to its limit so the app degrades instead of retrying.
 *
 *   Layer 2 — Redis accelerator (`yt-redis`). `search:{query} → videoId` cache
 *     (24h), a `song:{videoId}` metadata read-through (12h), and `neg:{query}`
 *     (2h "nothing good") skip both the DB and the API on hot lookups.
 *     Counters + the bandwidth meter are best-effort; Redis down ⇒ transparent
 *     fall-through to Postgres.
 *
 *   Layer 3 — the `songs` store (`youtube-db`). Lean catalog (no thumbnail URLs,
 *     no raw API dumps), in a dedicated Neon DB when `YOUTUBE_DATABASE_URL` is
 *     set. Lookup ladder: Redis hot cache ⇒ Postgres trigram match ⇒ live
 *     search ⇒ negative cache. The DB is the only source of truth.
 *
 * All upstream errors are caught and logged server-side; callers get `null` /
 * empty arrays so the app degrades to Jamendo-only instead of breaking.
 */

export const YOUTUBE_BASE_URL = "https://www.googleapis.com/youtube/v3";

/** Internal model of a search call (matches YouTube's separate 100/day bucket). */
export const SEARCH_UNITS = 100;
/** `videoCategoryId=10` is Music; strips non-music uploads at the query level. */
export const VIDEO_CATEGORY_MUSIC = "10";

/* ------------------------------------------------------------------ */
/* Redis cache TTLs (env-overridable)                                  */
/*                                                                     */
/* Upstash Free (250 MB + 10 GB/month egress, Eviction enabled) holds  */
/* the hot-lookup keys for the whole catalog, not a thin slice:        */
/*   search:{query} → video_id    TTL 24h (default)                    */
/*   song:{video_id} → JSON        TTL 12h (read-through)              */
/*   neg:{query}      → "1"        TTL 2h  (negative cache)            */
/*   quota:...        → counter    TTL 24h                             */
/* ------------------------------------------------------------------ */
function ttlFromEnv(name: string, fallbackSec: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallbackSec;
}
/** How long a resolved `search:{query} → video_id` mapping is trusted. */
export const SEARCH_CACHE_TTL = ttlFromEnv("YOUTUBE_REDIS_SEARCH_TTL", 24 * 3600);
/** How long a `song:{video_id}` read-through entry stays warm. */
export const SONG_CACHE_TTL = ttlFromEnv("YOUTUBE_REDIS_SONG_TTL", 12 * 3600);
/** How long a known-bad query is held in the negative cache. */
export const NEG_CACHE_TTL = ttlFromEnv("YOUTUBE_REDIS_NEG_TTL", 2 * 3600);

/** Payload stored under `song:{video_id}` — small JSON (no thumbnail URL,
 * reconstructed on read from the id), ~150-250 bytes per entry. */
interface SongCachePayload {
  videoId: string;
  title: string;
  artistName: string;
  duration: number;
  channelId: string | null;
  channelTitle: string | null;
  embeddable: boolean;
  subgenre: string | null;
  source: string;
}

function songCacheKey(videoId: string): string {
  return `song:${videoId}`;
}

/** Read a song's metadata from the `song:{videoId}` read-through cache. */
async function cacheGetSong(videoId: string): Promise<YouTubeVideo | null> {
  if (!videoId) return null;
  const payload = await ytRedis.cacheGet<SongCachePayload>(songCacheKey(videoId));
  if (!payload) return null;
  return {
    videoId: payload.videoId,
    title: payload.title,
    artistName: payload.artistName,
    duration: payload.duration,
    thumbnail: thumbnailFor(payload.videoId),
    channelId: payload.channelId,
    channelTitle: payload.channelTitle,
    embeddable: payload.embeddable,
    subgenre: payload.subgenre,
    source: payload.source,
  };
}

/** Warm the `song:{videoId}` read-through cache (best-effort, fire-and-forget). */
function cacheSetSong(video: YouTubeVideo): void {
  const payload: SongCachePayload = {
    videoId: video.videoId,
    title: video.title,
    artistName: video.artistName,
    duration: video.duration,
    channelId: video.channelId,
    channelTitle: video.channelTitle,
    embeddable: video.embeddable,
    subgenre: video.subgenre,
    source: video.source,
  };
  void ytRedis.cacheSet(songCacheKey(video.videoId), payload, SONG_CACHE_TTL);
}

/**
 * Near-disqualifying title signals (case-insensitive, word-boundary safe).
 * These are unambiguous junk: mixes, compilations, hour-long re-ups, lyric
 * slideshows, karaoke, reactions, type beats. A match hard-drops the candidate
 * in genre/search fills and costs -100 in the resolution pipeline.
 *
 * Deliberately NOT here: bare "remix" (for Brazilian funk the official remix is
 * often the primary release), and "live"/"ao vivo"/"cover" — those are official
 * artist publications (an "(Ao Vivo)" cut is frequently THE hit), so they get a
 * soft deprioritization instead of disqualification.
 */
const TITLE_JUNK_RE =
  /\b(mix(es)?|mixtape|compilation|full album|one hour|1 hour|playlist|top \d+|melhores|remix pack|non-?stop|karaoke|reaction|lyrics? video|type beat|instrumental only)\b/i;

/** Legitimate-but-less-desirable signals: official live/covers lose to the
 * studio original but must never be dropped outright. */
const TITLE_DEPRIORITIZE_RE = /\b(live|ao vivo|cover)\b/i;

/** Sane track-length window in seconds (2:00–7:00), tuned for full-length
 * official audio uploads. Kills Shorts (<1m), DJ sets, mixes and whole
 * albums uploaded as a single video. */
const DURATION_MAX = 7 * 60;
const DURATION_MIN = 120;
/** Brazilian funk often runs shorter (2:00–3:30); lower the floor to 1:30. */
const DURATION_MIN_FUNK = 90;

/** Duration bounds (seconds) for a track window, genre-aware. */
export function durationBounds(subgenre?: string | null): { min: number; max: number } {
  const min = /brazil/i.test(subgenre ?? "") ? DURATION_MIN_FUNK : DURATION_MIN;
  return { min, max: DURATION_MAX };
}

const globalForYouTube = globalThis as unknown as {
  __phonqYouTubeSearches?: Map<string, number>;
};

/** Cheap in-process per-request dedupe so a burst of lookups for the same song
 * (e.g. a queue that references it twice) doesn't double-spend quota. */
function markSearch(key: string): boolean {
  const map = globalForYouTube.__phonqYouTubeSearches ?? (globalForYouTube.__phonqYouTubeSearches = new Map());
  const now = Date.now();
  if (map.size >= 1024) {
    for (const [k, at] of map) {
      if (now - at >= 60 * 1000) map.delete(k);
    }
  }
  const last = map.get(key) ?? 0;
  if (now - last < 60 * 1000) return false;
  map.set(key, now);
  return true;
}

const LIVE_FILL_TTL_SECONDS = 24 * 60 * 60;
const SEARCH_DEDUPE_TTL_SECONDS = 60;
const sharedClaimFallback = new Map<string, number>();

/**
 * Claim a shared live-search slot. With Upstash configured, `SET NX EX` spans
 * every serverless instance — a process-local map alone lets 10 warm lambdas
 * spend the same search 10 times. When Redis is configured but offline we fail
 * closed (cached/DB results only) rather than degrade open and burn quota.
 * Local dev/test without Redis keeps the process-local fallback.
 */
async function claimSharedSlot(scope: "song" | "genre" | "query", key: string, ttlSec: number): Promise<boolean> {
  const normalized = key.trim().toLowerCase();
  if (!normalized) return false;
  const claimKey = `searchfill:${scope}:${youtubeToday()}:${normalized}`;

  if (ytRedis.configured) {
    if (!ytRedis.isOnline()) return false;
    return ytRedis.claimOnce(claimKey, ttlSec);
  }

  const now = Date.now();
  const last = sharedClaimFallback.get(claimKey) ?? 0;
  if (now - last < ttlSec * 1000) return false;
  if (sharedClaimFallback.size >= 1024) pruneOlderThan(sharedClaimFallback, ttlSec * 1000);
  sharedClaimFallback.set(claimKey, now);
  return true;
}

export interface YouTubeVideo {
  videoId: string;
  title: string;
  artistName: string;
  duration: number;
  thumbnail: string | null;
  channelId: string | null;
  channelTitle: string | null;
  embeddable: boolean;
  subgenre: string | null;
  /** How the video was discovered: "search" | "playlist" | "channel". */
  source: string;
  /** Wikipedia topic categories (e.g. "https://en.wikipedia.org/wiki/Music");
   * a secondary music-confidence signal, only populated on live fetches. */
  topicCategories?: string[];
}

export interface YouTubeQuotaStatus {
  /** Legacy alias for `internalUnitsUsed`; do not compare with `dailyLimit`. */
  unitsUsed: number;
  /** General-pool units spent today (videos.list / playlistItems.list). */
  generalUnitsUsed: number;
  /** Sum of the two independent buckets in the internal accounting model. */
  internalUnitsUsed: number;
  /** `search.list` calls made today. */
  searches: number;
  /** Remaining search budget for today (0 when exhausted). */
  searchesRemaining: number;
  /** Total `search.list` calls allowed per day by the key's unit limit. */
  budget: number;
  /** Daily unit limit for the configured key. */
  dailyLimit: number;
  /** True when a YouTube API key is configured. */
  configured: boolean;
  /** Redis accelerator capacity + bandwidth since the last flush. */
  redis?: {
    /** True when an Upstash REST endpoint is configured. */
    configured: boolean;
    /** True when the backing Redis answered a ping. */
    healthy: boolean;
    /** Number of keys stored (DBSIZE). */
    dbSize: number;
    /** In-process meter since the last flush (approx bytes). */
    ops: number;
    readBytes: number;
    writeBytes: number;
    hits: number;
    misses: number;
    /** Today's persisted ledger row (`redis_usage_log`), null when none. */
    today: {
      ops: number;
      readBytes: number;
      writeBytes: number;
      hits: number;
      misses: number;
    } | null;
  };
}

/* ------------------------------------------------------------------ */
/* Scoring helpers                                                     */
/* ------------------------------------------------------------------ */

/** Title → (songTitle, artistName). Handles "Artist - Song", "Song by Artist",
 * Topic-channel uploads ("Song" on "Artist - Topic"), "(Official Video)" etc. */
export function parseTitle(title: string, channelTitle: string | null): { songTitle: string; artistName: string } {
  let t = title.trim();
  t = t
    .replace(/\s*\(official\s*(music\s*)?video.*?\)\s*$/i, "")
    .replace(/\s*\(official\s*audio.*?\)\s*$/i, "")
    .replace(/\s*\(official\s*lyrics?.*?\)\s*$/i, "")
    .replace(/\s*\(lyrics?.*?\)\s*$/i, "")
    .replace(/\s*\(live\s*(session)?.*?\)\s*$/i, "")
    .replace(/\s*\(hd\)\s*$/i, "")
    .replace(/\s*\(4k\)\s*$/i, "")
    .trim();

  // Topic channel: channelTitle = "Artist - Topic", title is just the song.
  if (channelTitle) {
    const topicMatch = channelTitle.match(/^(.*?)\s*-\s*Topic$/i);
    if (topicMatch) {
      const artist = topicMatch[1]?.trim() ?? "";
      if (artist && t) return { songTitle: t, artistName: artist };
    }
  }

  // "Artist - Song" / "Artist – Song" / "Artist | Song"
  const sep = t.match(/^(.*?)\s*(?:-|–|—|:|~)\s+(.*)$/);
  if (sep && sep[1] && sep[2]) {
    return { songTitle: sep[2].trim(), artistName: sep[1].trim() };
  }

  // "Song · Artist" or "Song by Artist"
  const by = t.match(/^(.*?)\s*(?:·|by)\s+(.*)$/i);
  if (by && by[1] && by[2]) {
    return { songTitle: by[1].trim(), artistName: by[2].trim() };
  }

  return { songTitle: t, artistName: "" };
}

/** Normalize a name for keying/matching: lowercase, strip accents+punctuation. */
export function normalizeKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** True when a title carries a near-disqualifying signal (unambiguous junk:
 * mixes, compilations, hour-long re-ups, lyric slideshows, karaoke…). */
export function isBlacklistedTitle(title: string): boolean {
  return TITLE_JUNK_RE.test(title);
}

/** True when a title is a legitimate-but-deprioritized official release:
 * "(Ao Vivo)"/"(Live)" cuts and covers lose to studio originals but are never
 * dropped — for Brazilian funk the live version is often the primary release. */
export function isDeprioritizedTitle(title: string): boolean {
  return TITLE_DEPRIORITIZE_RE.test(title);
}

/** Whether `duration` (seconds) sits inside the sane track-length window. */
function durationInRange(duration: number, subgenre?: string | null): boolean {
  if (duration <= 0) return false; // unknown duration (no videos.list hit) → no bonus
  const { min, max } = durationBounds(subgenre);
  return duration > min && duration < max;
}

/** Topic-channel check — the highest-signal filter. Auto-generated "{Artist} -
 * Topic" channels contain only official audio (one video per track). */
export function isTopicChannel(channelTitle: string | null | undefined): boolean {
  return /- topic$/i.test(channelTitle ?? "");
}

/** Music-indicating Wikipedia topic category → weak positive confidence. */
function hasMusicTopic(topicCategories?: string[]): boolean {
  return (topicCategories ?? []).some((c) => /\bmusic\b/i.test(c));
}

/** Quality score for a cataloged song based on uploader signals, used later by
 * the monthly prune. Topic channels (ground truth) and official/VEVO uploads are
 * kept longest; generic uploads are pruned first if never played. */
export function channelQuality(channelTitle: string | null | undefined): number {
  if (isTopicChannel(channelTitle)) return 50;
  if (/vevo/i.test(channelTitle ?? "")) return 45;
  if (/official/i.test(channelTitle ?? "")) return 42;
  return 25;
}

/** Score for a `search.list` winner from the layered pipeline. */
function winnerQuality(score: number): number {
  return Math.max(30, Math.min(100, Math.round(score)));
}

/* ------------------------------------------------------------------ */
/* Candidate scoring                                                   */
/* ------------------------------------------------------------------ */

interface SearchItem {
  id?: { videoId?: string };
  snippet?: {
    title?: string;
    channelId?: string;
    channelTitle?: string;
    description?: string;
    thumbnails?: { medium?: { url?: string } };
  };
}

interface SearchResponse {
  items?: SearchItem[];
}

/** A search candidate with its layered-pipeline score attached. */
interface RankedVideo extends YouTubeVideo {
  score: number;
}

/** Rank every search candidate through the layered scoring pipeline:
 *
 *    Channel is "- Topic"                  +50   (ground-truth signal)
 *    Title matches junk blacklist          -100  (near-disqualifying)
 *    Title is live/cover ("ao vivo")        -5   (deprioritize, never drop)
 *    Title contains the artist name        +15
 *    Duration inside the sane range        +20
 *    Has music topicCategories             +10
 *
 * No `channels.list` call is made: the branded-channel tiebreaker it used to
 * provide was worth at most 2 points and cost a separate API request every
 * search. Candidates that can't plausibly be the requested song (no
 * title/channel match for the artist or song) are dropped first; winners are
 * ranked by score, ties broken by VEVO/official branding and a thumbnail.
 */
function rankCandidates(
  items: SearchItem[],
  metas: YouTubeVideo[],
  songTitle: string,
  artistName: string,
  subgenre?: string,
): RankedVideo[] {
  const song = normalizeKey(songTitle);
  const artist = normalizeKey(artistName);
  const metaByVideoId = new Map(metas.map((m) => [m.videoId, m]));
  const ranked: RankedVideo[] = [];

  for (const item of items) {
    const videoId = item.id?.videoId;
    if (!videoId) continue;
    const meta = metaByVideoId.get(videoId);
    if (!meta || !meta.embeddable) continue;

    const title = meta.title || item.snippet?.title || "";
    const channelTitle = meta.channelTitle || item.snippet?.channelTitle || "";
    const nTitle = normalizeKey(title);
    const nChannel = normalizeKey(channelTitle);

    // Relevance floor: must plausibly reference the requested song or artist.
    if (!(song && nTitle.includes(song)) && !(artist && (nTitle.includes(artist) || nChannel.includes(artist)))) {
      continue;
    }

    let score = 0;
    if (isTopicChannel(channelTitle)) score += 50;
    if (isBlacklistedTitle(title)) score -= 100;
    if (isDeprioritizedTitle(title)) score -= 5;
    if (artist && nTitle.includes(artist)) score += 15;
    if (durationInRange(meta.duration, subgenre)) score += 20;
    if (hasMusicTopic(meta.topicCategories)) score += 10;

    // Stability tiebreakers.
    if (/vevo/i.test(channelTitle)) score += 2;
    if (/official/i.test(channelTitle)) score += 1;
    if (item.snippet?.thumbnails?.medium?.url) score += 1;

    ranked.push({ ...meta, score });
  }

  ranked.sort((a, b) => b.score - a.score);
  return ranked;
}

/* ------------------------------------------------------------------ */
/* Low-level fetch helpers                                             */
/* ------------------------------------------------------------------ */

interface GoogleApiError extends Error {
  status?: number;
  reason?: string;
}

/**
 * Fetch a YouTube Data API page with the single configured key, reserving quota
 * for `op` first. Records usage + an `api_call_log` row on a successful call.
 * Returns null when the key is missing or spent, the request errors, or YouTube
 * answers a quota/rate rejection (403 / 429).
 */
async function ytGet<T>(path: string, params: Record<string, string>, op: OpType): Promise<T | null> {
  const apiKey = await reserveQuota(op);
  if (!apiKey) {
    if (op === "search") {
      console.warn(`[youtube] daily quota exhausted for ${op} — skipping ${path}`);
    }
    return null;
  }

  const url = new URL(`${YOUTUBE_BASE_URL}/${path}`);
  url.searchParams.set("key", apiKey);
  for (const [k, v] of Object.entries(params)) {
    if (v) url.searchParams.set(k, v);
  }

  let res: Response;
  try {
    res = await fetch(url.toString(), { cache: "no-store" });
  } catch (err) {
    console.error(`[youtube] network error for ${path}: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
  if (!res.ok) {
    const err: GoogleApiError = new Error(`YouTube API returned ${res.status} for ${path}`);
    err.status = res.status;
    try {
      const body = (await res.json()) as { error?: { message?: string; reason?: string } };
      err.reason = body.error?.reason;
      err.message = body.error?.message ?? err.message;
    } catch {
      /* non-JSON error body */
    }
    if (res.status === 403 || res.status === 429) {
      // Key suspended or quota/rate-exceeded. Charge the remaining headroom so
      // the app stops calling it today instead of retrying a spent key all day.
      await markQuotaExhausted(op);
      console.warn(
        `[youtube] API key rejected (${err.reason ?? `HTTP ${res.status}`}) — marked exhausted for today: ${err.message}`,
      );
    } else {
      console.error(`[youtube] ${err.message} (${err.reason ?? "unknown reason"})`);
    }
    return null;
  }

  const data = (await res.json()) as T;
  await recordUsage(op, UNIT_COST[op], endpointFor(path));
  return data;
}

/* ------------------------------------------------------------------ */
/* videos.list (batched, 1 unit per 50 ids)                            */
/* ------------------------------------------------------------------ */

interface VideoItem {
  id?: string;
  contentDetails?: { duration?: string };
  status?: { embeddable?: boolean; uploadStatus?: string };
  topicDetails?: { topicCategories?: string[] };
  snippet?: {
    title?: string;
    channelId?: string;
    channelTitle?: string;
    thumbnails?: { medium?: { url?: string }; default?: { url?: string } };
  };
}

interface VideosResponse {
  items?: VideoItem[];
}

/** ISO-8601 duration (PT1M30S) → seconds. */
export function isoDurationToSeconds(iso: string | undefined): number {
  if (!iso) return 0;
  const m = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return 0;
  return (Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)) || 0;
}

function videoItemToVideo(item: VideoItem): YouTubeVideo | null {
  if (!item.id) return null;
  return {
    videoId: item.id,
    title: item.snippet?.title ?? "",
    artistName: item.snippet?.channelTitle ?? "",
    duration: isoDurationToSeconds(item.contentDetails?.duration),
    thumbnail: item.snippet?.thumbnails?.medium?.url ?? item.snippet?.thumbnails?.default?.url ?? null,
    channelId: item.snippet?.channelId ?? null,
    channelTitle: item.snippet?.channelTitle ?? null,
    embeddable: item.status?.embeddable ?? true,
    subgenre: null,
    source: "search",
    topicCategories: item.topicDetails?.topicCategories,
  };
}

/** Fetch fresh metadata for up to 50 videos (1 unit per call, batched). */
async function videosList(ids: string[]): Promise<YouTubeVideo[]> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return [];
  const out: YouTubeVideo[] = [];
  for (let i = 0; i < unique.length; i += 50) {
    const chunk = unique.slice(i, i + 50);
    const data = await ytGet<VideosResponse>("videos", { part: "snippet,contentDetails,status,topicDetails", id: chunk.join(",") }, "playback");
    if (!data?.items) continue;
    for (const item of data.items) {
      const video = videoItemToVideo(item);
      if (video) out.push(video);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Persistence (Layer 3: the `songs` catalog store)                    */
/* ------------------------------------------------------------------ */

function toSongInput(video: YouTubeVideo, qualityScore: number): SongInput {
  return {
    videoId: video.videoId,
    title: video.title,
    artist: video.artistName,
    channelId: video.channelId,
    channelTitle: video.channelTitle,
    durationSec: video.duration,
    genreTag: video.subgenre,
    qualityScore,
    embedStatus: video.embeddable,
    source: video.source,
  };
}

/** Persist a resolved/seeded video into the `songs` catalog (best-effort) and
 * warm the `song:{videoId}` read-through cache so later resolves skip Postgres. */
async function persistSong(video: YouTubeVideo, qualityScore: number): Promise<void> {
  await upsertSong(toSongInput(video, qualityScore));
  cacheSetSong(video);
}

/* ------------------------------------------------------------------ */
/* search.list + ranking                                               */
/* ------------------------------------------------------------------ */

/** Outcome of a live search, so callers can distinguish "searched, nothing
 * good found" (negative-cache it) from "the API failed" (retry later). */
export type SongSearchOutcome =
  | { kind: "hit"; video: YouTubeVideo }
  | { kind: "miss" }
  | { kind: "error" };

/**
 * Run a real `search.list` call (one of 100/day) for a song, rank the candidates
 * via the layered scoring pipeline (videoCategoryId=10 already applied at the
 * query), and cache the winner. The caller claims a shared 60s slot first, so
 * a burst across serverless instances doesn't double-spend.
 */
async function searchAndCache(
  songTitle: string,
  artistName: string,
  subgenre?: string,
): Promise<SongSearchOutcome> {
  const artist = normalizeKey(artistName);
  const queries = [
    artistName && songTitle ? `${artistName} ${songTitle}` : songTitle,
    songTitle,
  ].filter(Boolean);
  const query = queries[0] ?? "";

  const data = await ytGet<SearchResponse>(
    "search",
    {
      part: "snippet",
      type: "video",
      q: query,
      maxResults: "25",
      safeSearch: "none",
      relevanceLanguage: "en",
      videoCategoryId: VIDEO_CATEGORY_MUSIC,
    },
    "search",
  );
  if (!data?.items) return { kind: "error" };

  // Fetch fresh metadata (duration, embed status, topic categories) for every
  // candidate in one 1-unit batched videos.list call, then score them all.
  const items = data.items;
  const ids = items.map((i) => i.id?.videoId).filter((x): x is string => Boolean(x));
  const metas = await videosList(ids);

  // Degrade gracefully: if videos.list failed for some/all candidates, synthesize
  // snippet-only metadata so ranking still runs (fewer signals, same winner logic).
  const metaByVideoId = new Map(metas.map((m) => [m.videoId, m]));
  const allMetas: YouTubeVideo[] = items.flatMap((item) => {
    const videoId = item.id?.videoId;
    if (!videoId) return [];
    const fresh = metaByVideoId.get(videoId);
    if (fresh) return [fresh];
    return [{
      videoId,
      title: item.snippet?.title ?? "",
      artistName: item.snippet?.channelTitle ?? "",
      duration: 0,
      thumbnail: item.snippet?.thumbnails?.medium?.url ?? null,
      channelId: item.snippet?.channelId ?? null,
      channelTitle: item.snippet?.channelTitle ?? null,
      embeddable: true,
      subgenre: null,
      source: "search",
    }];
  });
  if (allMetas.length === 0) return { kind: "miss" };

  const ranked = rankCandidates(items, allMetas, songTitle, artistName, subgenre);
  const best = ranked[0];
  if (!best) return { kind: "miss" };

  const video: YouTubeVideo = {
    ...best,
    // videos.list reports the raw channel title as artist (e.g. "Artist -
    // Topic"); prefer the parsed artist from the real video title.
    artistName: parseTitle(best.title, best.channelTitle).artistName || artistName,
    // The caller's subgenre is display-only for this resolved song. It is not
    // evidence that the video is phonk: persisting it would promote an
    // arbitrary lookup into a curated genre fill pool.
    subgenre: subgenre ?? null,
    source: "playback",
  };

  // Always persist lookups as playback rows with no genre tag. The returned
  // `video` keeps the requested subgenre for the current song's UI only.
  await persistSong({ ...video, subgenre: null }, winnerQuality(best.score));
  video.thumbnail = thumbnailFor(video.videoId);
  return { kind: "hit", video };
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

/**
 * Resolve a song (title + artist) to a YouTube video.
 *
 * Lookup ladder (Redis → Postgres trigram → live search):
 *   1. Redis `search:{query}` hot cache (24h) → video id, then the
 *      `song:{videoId}` read-through cache (12h) → metadata without touching
 *      Postgres. Cold song entries fall back to the `songs` row and re-warm.
 *   2. Postgres trigram match on `songs` (artist/title `gin_trgm`).
 *   3. `search.list` via `reserveQuota('search')` — one of 100 calls/day, budget
 *      gated, winner persisted + cached so the next lookup is a free read.
 *
 * A negative cache (`neg:`) holds known-bad queries for 2h so a missing song is
 * never re-searched. The cache/DB ladder works even with no API key or after
 * quota exhaustion — only step 3 needs a key. The function never throws.
 */
export async function resolveSongVideo(
  songTitle: string,
  artistName: string,
  subgenre?: string,
): Promise<YouTubeVideo | null> {
  if (!songTitle.trim()) return null;

  const songKey = normalizeKey(songTitle);
  const artistKey = normalizeKey(artistName);
  const cacheKey = `search:${artistKey ? `${artistKey}|${songKey}` : songKey}`;

  // 0. Negative cache — avoid re-searching known-bad queries for 2h.
  if (await ytRedis.cacheGet(`neg:${cacheKey}`)) return null;

  // 1. Redis hot cache (24h) → video id → song metadata via the `song:{videoId}`
  //    read-through cache; Postgres only on a cold entry.
  const cachedId = await ytRedis.cacheGet<string>(cacheKey);
  if (cachedId) {
    const cachedSong = await cacheGetSong(cachedId);
    if (cachedSong?.embeddable) {
      void touchLastPlayed(cachedSong.videoId);
      return cachedSong;
    }
    const song = await findSongByVideoId(cachedId);
    if (song?.embeddable) {
      cacheSetSong(song);
      void touchLastPlayed(song.videoId);
      return song;
    }
    // Cached id no longer in the catalog — fall through to fuzzy + live.
  }

  // 2. Postgres trigram fuzzy match (0 quota cost).
  const fuzzy = await searchSongFuzzy(songKey, artistKey, 1);
  if (fuzzy && fuzzy.length && fuzzy[0].embeddable) {
    const song = fuzzy[0];
    void ytRedis.cacheSet(cacheKey, song.videoId, SEARCH_CACHE_TTL);
    cacheSetSong(song);
    void touchLastPlayed(song.videoId);
    return song;
  }

  // 3. Live search — the only step that needs an API key. Shared Redis claim
  //    (60s) plus the in-process guard stop warm instances double-spending.
  if (!hasYouTubeKey() || !runtimeFillEnabled()) return null;
  const dedupeKey = `${songKey}|${artistKey}`;
  if (!(await claimSharedSlot("song", dedupeKey, SEARCH_DEDUPE_TTL_SECONDS))) return null;
  if (!markSearch(dedupeKey)) return null;

  const outcome = await searchAndCache(songTitle, artistName, subgenre);
  if (outcome.kind === "hit") {
    void ytRedis.cacheSet(cacheKey, outcome.video.videoId, SEARCH_CACHE_TTL);
    void touchLastPlayed(outcome.video.videoId);
    return outcome.video;
  }

  // 4. Negative-cache ONLY when the search executed and found nothing usable.
  // Pool exhaustion / upstream errors must not poison the query for 2h — the
  // song may resolve fine on the next attempt once the API recovers.
  if (outcome.kind === "miss") {
    void ytRedis.cacheSet(`neg:${cacheKey}`, "1", NEG_CACHE_TTL);
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Runtime genre-gap fill (on-demand, budget-gated)                    */
/* ------------------------------------------------------------------ */

/** Opt out of live searches with `YOUTUBE_RUNTIME_FILL=0`; on by default. */
export function runtimeFillEnabled(): boolean {
  const value = (process.env.YOUTUBE_RUNTIME_FILL ?? "1").toLowerCase();
  return !["0", "false", "off", "no"].includes(value);
}

/** Drop entries older than `maxAgeMs` once the map is large, so the local
 * fallback throttles used in dev/test don't grow without bound. */
function pruneOlderThan(map: Map<string, number>, maxAgeMs: number): void {
  if (map.size < 1024) return;
  const now = Date.now();
  for (const [key, at] of map) {
    if (now - at >= maxAgeMs) map.delete(key);
  }
}

/** Skip low-quality "lyrics" results (no audio of their own). */
function isLyricResult(title: string | undefined, channelTitle: string | null | undefined): boolean {
  return /lyric(s)?/i.test(`${title ?? ""} ${channelTitle ?? ""}`);
}

/**
 * Known phonk artist names that legitimately surface without the word "phonk"
 * in their query/title (e.g. the Russian phonk artist Brodyaga). Used only to
 * decide whether an arbitrary user query may trigger a YouTube fill — not to
 * classify tracks, where a tighter signal set is required.
 */
const PHONK_QUERY_ARTIST_HINTS = ["brodyaga", "suicideboys"];

function isPhonkDiscoveryQuery(query: string): boolean {
  const normalized = normalizeSignalText(query);
  return (
    hasPhonkSignal(normalized) ||
    PHONK_QUERY_ARTIST_HINTS.some((hint) => new RegExp(`\\b${hint}\\b`).test(normalized))
  );
}

/**
 * Video-level phonk check for every YouTube discovery path. `videoCategoryId=10`
 * only means "music", and a phonk-scoped query still returns unrelated official
 * uploads. Topic/VEVO status is NOT a phonk signal by itself — it was the main
 * way full pop songs leaked into Brazilian/rare phonk feeds. A candidate must
 * carry a phonk-distinctive word in its own metadata; explicit song lookups
 * (favorites/history) use a separate library path instead of this gate.
 */
export function isPhonkVideoCandidate(video: Pick<YouTubeVideo, "title" | "artistName" | "channelTitle">): boolean {
  const text = `${video.title ?? ""} ${video.artistName ?? ""} ${video.channelTitle ?? ""}`;
  return hasPhonkSignal(text);
}

/** Rank candidates for a genre (not a specific song): prefer auto-generated
 * Topic audio and official/VEVO uploads that carry a thumbnail. Official
 * "(Ao Vivo)"/"(Live)" cuts rank slightly below studio versions (never dropped). */
function genreCandidateScore(item: SearchItem): number {
  const title = item.snippet?.title ?? "";
  const channel = item.snippet?.channelTitle ?? "";
  let score = 0;
  if (title) score += 2;
  if (isDeprioritizedTitle(title)) score -= 1;
  if (channel.endsWith("- topic")) score += 4;
  if (channel.includes("vevo")) score += 2;
  if (channel.includes("official")) score += 1;
  if (item.snippet?.thumbnails?.medium?.url) score += 1;
  return score;
}

/**
 * Search YouTube live for a subgenre's tracks (e.g. "Brazilian Funk phonk") to
 * top up a genre that Jamendo's CC catalog can't fill — no manual seeding
 * required. Each genre is claimed at most once per PT day across all serverless
 * instances; winners are persisted to the YouTube DB so later page loads are
 * free reads. Lyrics videos and non-embeddable/short/long items are dropped;
 * the best candidates return as `YouTubeVideo`s tagged with the subgenre.
 */
export async function fetchGenreVideos(
  subgenre: string,
  queries: string[],
  limit = 12,
): Promise<YouTubeVideo[]> {
  if (!hasYouTubeKey() || !runtimeFillEnabled() || limit <= 0) return [];
  if (queries.length === 0 || !(await claimSharedSlot("genre", subgenre, LIVE_FILL_TTL_SECONDS))) return [];

  const found: YouTubeVideo[] = [];
  const seenIds = new Set<string>();

  for (const query of queries.slice(0, 3)) {
    if (found.length >= limit) break;
    const data = await ytGet<SearchResponse>(
      "search",
      {
        part: "snippet",
        type: "video",
        q: query,
        maxResults: "25",
        safeSearch: "none",
        relevanceLanguage: "en",
        videoCategoryId: VIDEO_CATEGORY_MUSIC,
      },
      "search",
    );
    if (!data?.items) continue;

    const candidates = data.items
      .filter((item) => {
        if (!item.id?.videoId || seenIds.has(item.id.videoId)) return false;
        const title = item.snippet?.title?.trim() ?? "";
        if (!title) return false;
        if (isLyricResult(title, item.snippet?.channelTitle)) return false;
        if (isBlacklistedTitle(title)) return false; // junk: mixes, compilations, 1-hour re-ups…
        if (!isPhonkVideoCandidate({ title, artistName: "", channelTitle: item.snippet?.channelTitle ?? null })) return false;
        return true;
      })
      .sort((a, b) => genreCandidateScore(b) - genreCandidateScore(a))
      .slice(0, Math.max(limit * 2, 12));

    const buckets = durationBounds(subgenre);
    const metas = await videosList(candidates.map((item) => item.id!.videoId!));
    for (const meta of metas) {
      if (!meta.embeddable) continue;
      if (meta.duration <= buckets.min || meta.duration >= buckets.max) continue;
      if (!isPhonkVideoCandidate(meta)) continue;
      if (seenIds.has(meta.videoId)) continue;
      seenIds.add(meta.videoId);
      const track: YouTubeVideo = {
        ...meta,
        thumbnail: thumbnailFor(meta.videoId),
        // videos.list reports the raw channel title as artist; prefer a parsed
        // "Artist" from the actual video title (handles "- Topic" channels).
        artistName: parseTitle(meta.title, meta.channelTitle).artistName || meta.artistName,
        subgenre,
        source: "search",
      };
      found.push(track);
      if (found.length >= limit) break;
    }
  }

  // Persist all winners in parallel: each upsert is independent and
  // best-effort, and the first claimant of a genre's once-a-day live fill
  // shouldn't pay N sequential DB round trips.
  await Promise.all(found.map((t) => persistSong(t, channelQuality(t.channelTitle))));

  return found.slice(0, limit);
}

/**
 * Search YouTube live for an arbitrary user-provided query (e.g. "Brodyaga
 * Funk") that Jamendo's CC catalog can't match. Budget-gated like the genre
 * fill: claimed at most once per PT day per query across all serverless
 * instances, capped by the daily key quota, winners persisted to the YouTube DB
 * so later lookups are free reads. Results are ranked by the same quality
 * heuristic as genre fill (Topic/official uploads first), with lyrics and
 * non-embeddable/short/long items dropped.
 */
export async function fetchQueryVideos(query: string, limit = 12, subgenre?: string): Promise<YouTubeVideo[]> {
  const q = query.trim();
  if (!hasYouTubeKey() || !runtimeFillEnabled() || limit <= 0 || !q) return [];
  // Arbitrary user text is not a catalog query. Without a phonk signal (or a
  // known phonk artist hint) we don't even spend a search call: otherwise any
  // "pop songs" search would seed the general YouTube fill pool via cached rows.
  if (!isPhonkDiscoveryQuery(q)) return [];
  if (!(await claimSharedSlot("query", q, LIVE_FILL_TTL_SECONDS))) return [];

  const data = await ytGet<SearchResponse>(
    "search",
    {
      part: "snippet",
      type: "video",
      q,
      maxResults: "25",
      safeSearch: "none",
      videoCategoryId: VIDEO_CATEGORY_MUSIC,
    },
    "search",
  );
  if (!data?.items) return [];

  const seenIds = new Set<string>();
  const candidates = data.items
    .filter((item) => {
      if (!item.id?.videoId || seenIds.has(item.id.videoId)) return false;
      const title = item.snippet?.title?.trim() ?? "";
      if (!title) return false;
      if (isLyricResult(title, item.snippet?.channelTitle)) return false;
      if (isBlacklistedTitle(title)) return false; // junk: mixes, compilations, 1-hour re-ups…
      if (!isPhonkVideoCandidate({ title, artistName: "", channelTitle: item.snippet?.channelTitle ?? null })) return false;
      return true;
    })
    .sort((a, b) => genreCandidateScore(b) - genreCandidateScore(a))
    .slice(0, Math.max(limit * 2, 12));

  const buckets = durationBounds(subgenre);
  const metas = await videosList(candidates.map((item) => item.id!.videoId!));

  const found: YouTubeVideo[] = [];
  for (const meta of metas) {
    if (!meta.embeddable) continue;
    if (meta.duration <= buckets.min || meta.duration >= buckets.max) continue;
    if (!isPhonkVideoCandidate(meta)) continue;
    if (seenIds.has(meta.videoId)) continue;
    seenIds.add(meta.videoId);
    const track: YouTubeVideo = {
      ...meta,
      thumbnail: thumbnailFor(meta.videoId),
      artistName: parseTitle(meta.title, meta.channelTitle).artistName || meta.artistName,
      subgenre: subgenre ?? null,
      source: "search",
    };
    found.push(track);
    if (found.length >= limit) break;
   }

  // Persist all winners in parallel (see `fetchGenreVideos`): the first
  // claimant of a query's once-a-day live fill pays one round trip, not N.
  await Promise.all(found.map((t) => persistSong(t, channelQuality(t.channelTitle))));

  return found;
}

/**
 * Backfill a genre by paging an uploads/curated playlist with `playlistItems.list`
 * (1 unit per 50 items) instead of `search.list` (100 calls/day). Bulk-seeds
 * the `songs` catalog for a genre without burning the search budget — the cheap
 * ops draw from the same single-key daily quota.
 */
export async function seedFromPlaylist(
  playlistId: string,
  subgenre: string,
  maxItems = 200,
): Promise<YouTubeVideo[]> {
  if (!hasYouTubeKey()) return [];
  const found: YouTubeVideo[] = [];
  let pageToken: string | undefined;
  let count = 0;

  interface PlaylistResponse {
    nextPageToken?: string;
    items?: Array<{ id?: { videoId?: string }; snippet?: { title?: string } }>;
  }

  do {
    if (count >= maxItems) break;
    const data = await ytGet<PlaylistResponse>(
      "playlistItems",
      { part: "snippet", playlistId, maxResults: "50", ...(pageToken ? { pageToken } : {}) },
      "playback",
    );
    if (!data) break;
    pageToken = data.nextPageToken;
    const ids: string[] = [];
    for (const item of data.items ?? []) {
      const videoId = item.id?.videoId;
      if (videoId) ids.push(videoId);
    }
    count += ids.length;
    // Fetch fresh metadata in batches of 50 (1 unit each).
    for (let i = 0; i < ids.length; i += 50) {
      const chunk = ids.slice(i, i + 50);
      const metas = await videosList(chunk);
      for (const video of metas) {
        // A playlist is a discovery source too: never tag an unrelated upload
        // as a curated subgenre just because it is in the same playlist.
        if (!isPhonkVideoCandidate(video)) continue;
        if (isBlacklistedTitle(video.title) || isLyricResult(video.title, video.channelTitle)) continue;
        const track: YouTubeVideo = {
          ...video,
          thumbnail: thumbnailFor(video.videoId),
          artistName: parseTitle(video.title, video.channelTitle).artistName || video.artistName,
          subgenre,
          source: "playlist",
        };
        found.push(track);
        await persistSong(track, channelQuality(track.channelTitle));
      }
    }
  } while (pageToken);

  return found;
}

/* ------------------------------------------------------------------ */
/* Catalog reads (Layer 3, Postgres — 0 quota)                        */
/* ------------------------------------------------------------------ */

/** Cached YouTube songs for a subgenre (from playlist seeding / live fill). */
export async function fetchCachedSubgenreVideos(subgenre: string, limit = 24): Promise<YouTubeVideo[]> {
  return findSongsByGenre(subgenre, limit);
}

/** Cached YouTube songs not tied to a subgenre — query-discovered during search
 * fill and generic rescues. Used to top up generic pages with free DB reads. */
export async function fetchCachedGeneralVideos(limit = 12): Promise<YouTubeVideo[]> {
  return findGeneralSongs(limit);
}

/** All cached YouTube songs, used by the admin/seeding UI and quota page. */
export async function fetchAllCachedVideos(limit = 100): Promise<YouTubeVideo[]> {
  return findAllSongs(limit);
}

/** Cached YouTube songs by their raw video ids. Primary source is the `songs`
 * store; videos that were resolved recently but pruned from or never written to
 * Postgres are recovered from the `song:{videoId}` read-through cache, so saved
 * history/favorites/playlists keep resolving. Videos missing from both the DB
 * and the read-through cache are fetched live via `videos.list` (1 unit per 50
 * ids, budget-gated) so a saved track never silently vanishes. */
export async function fetchVideosByIds(videoIds: string[]): Promise<YouTubeVideo[]> {
  const songs = await findSongsByIds(videoIds);
  for (const song of songs) cacheSetSong(song);

  const found = new Set(songs.map((s) => s.videoId));
  let missing = [...new Set(videoIds.filter((id) => !found.has(id)))];
  if (missing.length === 0) return songs;

  const cached = (
    await Promise.all(missing.map((id) => cacheGetSong(id).catch(() => null)))
  ).filter((v): v is YouTubeVideo => v != null);
  const cachedIds = new Set(cached.map((v) => v.videoId));
  missing = missing.filter((id) => !cachedIds.has(id));
  if (missing.length === 0) return [...songs, ...cached];

  // Still missing: fetch live metadata via the 1-unit-per-50-ids videos.list
  // endpoint and persist the winners so later lookups are free reads. These are
  // library-restoration lookups, not discoveries: mark them `playback` so they
  // never enter the general fill pool for unrelated feed tracks.
  const live = (await videosList(missing)).map((video) => ({ ...video, source: "playback" }));
  for (const video of live) {
    await persistSong(video, channelQuality(video.channelTitle));
  }
  return [...songs, ...cached, ...live];
}

/* ------------------------------------------------------------------ */
/* Quota status (single key)                                           */
/* ------------------------------------------------------------------ */

/**
 * Daily quota status for the configured YouTube key. Uses the Redis counters
 * when available, and falls back to summing today's `api_call_log` rows from
 * Postgres when Redis is down — so the health surface never blanks out just
 * because the cache layer is unavailable. Also reports Redis capacity (DBSIZE)
 * and the bandwidth ledger so a runaway cache job shows up before the monthly
 * egress budget is silently spent.
 */
export async function getYouTubeQuotaStatus(): Promise<YouTubeQuotaStatus> {
  const [healthy, dbSize, meter, persistedToday] = await Promise.all([
    ytRedis.healthy(),
    ytRedis.dbSize(),
    ytRedis.usage(),
    redisUsageToday().catch(() => null),
  ]);

  try {
    const quota = await getQuotaStatus();
    return {
      unitsUsed: quota.internalUnitsUsed,
      generalUnitsUsed: quota.generalUnitsUsed,
      internalUnitsUsed: quota.internalUnitsUsed,
      searches: quota.searches,
      searchesRemaining: quota.searchesRemaining,
      budget: quota.searchBudget,
      dailyLimit: quota.dailyLimit,
      configured: quota.configured,
      redis: {
        configured: ytRedis.configured,
        healthy,
        dbSize,
        ops: meter.ops,
        readBytes: meter.readBytes,
        writeBytes: meter.writeBytes,
        hits: meter.hits,
        misses: meter.misses,
        today: persistedToday,
      },
    };
  } catch {
    // Redis unavailable — fall back to the Postgres call log.
    const [internalUnitsUsed, generalUnitsUsed] = await Promise.all([
      unitsUsedToday(),
      generalUnitsUsedToday(),
    ]);
    const searches = Math.round((internalUnitsUsed - generalUnitsUsed) / UNIT_COST.search);
    const limit = dailyQuotaLimit();
    const budget = Math.floor(limit / UNIT_COST.search);
    return {
      unitsUsed: internalUnitsUsed,
      generalUnitsUsed,
      internalUnitsUsed,
      searches,
      searchesRemaining: Math.max(0, budget - searches),
      budget,
      dailyLimit: limit,
      configured: hasYouTubeKey(),
      redis: {
        configured: ytRedis.configured,
        healthy,
        dbSize,
        ops: meter.ops,
        readBytes: meter.readBytes,
        writeBytes: meter.writeBytes,
        hits: meter.hits,
        misses: meter.misses,
        today: persistedToday,
      },
    };
  }
}
