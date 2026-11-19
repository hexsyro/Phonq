import "server-only";

/**
 * ccMixter fallback provider.
 *
 * ccMixter is keyless and exposes explicit ccHost license metadata in its JSON
 * API. Only uploads with a verifiable Creative Commons license URL, a direct
 * MP3 URL and phonk-relevant tags are returned. Everything is normalized onto
 * the shared `Track` type so the rest of the app treats it like any other
 * direct-audio source.
 *
 * This provider is additive: it never changes Jamendo health/status semantics
 * and is only called to fill short or degraded pages.
 */

import type { Track } from "@/lib/jamendo";
import { classifyTrack, getSubgenre } from "@/lib/phonk-genres";

const API_URL = "https://ccmixter.org/api/query";
export const CCMIXTER_ID_PREFIX = "ccm:";
const CCMIXTER_HOST = "ccmixter.org";
const FETCH_TIMEOUT_MS = 8_000;
const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_LIMIT = 100;

/** Phonk-distinctive ccMixter tags used for generic fill. Broad terms such as
 * "lofi" or "drum" are deliberately excluded: uploads without a real phonk
 * signal are rejected by `normalizeCcMixterUpload`, so querying them only
 * wastes an API call. */
const PHONK_CCMIXTER_TAGS = ["phonk", "memphis", "drift", "cowbell", "trap", "drill", "brazilian", "g-funk"];

interface CcMixterFile {
  file_name?: unknown;
  file_nicname?: unknown;
  file_format_info?: {
    "media-type"?: unknown;
    "default-ext"?: unknown;
    mime_type?: unknown;
    ps?: unknown;
  };
  file_extra?: { type?: unknown; ccud?: unknown };
  download_url?: unknown;
  file_order?: unknown;
}

interface CcMixterUpload {
  upload_id?: unknown;
  upload_name?: unknown;
  upload_extra?: {
    usertags?: unknown;
    systags?: unknown;
    bpm?: unknown;
    nsfw?: unknown;
    featuring?: unknown;
  };
  upload_tags?: unknown;
  upload_num_scores?: unknown;
  file_page_url?: unknown;
  user_name?: unknown;
  user_real_name?: unknown;
  license_url?: unknown;
  license_name?: unknown;
  upload_date_format?: unknown;
  files?: unknown;
}

export interface CcMixterQuery {
  ids?: string[];
  search?: string;
  subgenre?: string;
  tags?: string[];
  limit?: number;
  offset?: number;
}

interface CacheEntry {
  at: number;
  tracks: Track[];
}

const globalForCcMixter = globalThis as unknown as {
  __phonqCcMixterCache?: Map<string, CacheEntry>;
};

function cache(): Map<string, CacheEntry> {
  if (!globalForCcMixter.__phonqCcMixterCache) {
    globalForCcMixter.__phonqCcMixterCache = new Map();
  }
  return globalForCcMixter.__phonqCcMixterCache;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asNumber(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function splitTags(value: unknown): string[] {
  return asString(value)
    .split(/[,\s]+/)
    .map((tag) => tag.replace(/^,+/, "").trim().toLowerCase())
    .filter(Boolean);
}

/** Accept only an https Creative Commons deed/deed-equivalent URL. */
function isCreativeCommonsUrl(value: unknown): value is string {
  const url = asString(value);
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (host !== "creativecommons.org" && host !== "www.creativecommons.org") return false;
    return parsed.pathname.startsWith("/licenses/") || parsed.pathname.startsWith("/publicdomain/");
  } catch {
    return false;
  }
}

function isCcMixterAudioUrl(value: unknown): value is string {
  const url = asString(value);
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname.toLowerCase() === CCMIXTER_HOST;
  } catch {
    return false;
  }
}

function pickMp3(files: unknown): CcMixterFile | null {
  if (!Array.isArray(files)) return null;
  const candidates = files.filter((file): file is CcMixterFile => {
    if (!file || typeof file !== "object") return false;
    const info = (file as CcMixterFile).file_format_info ?? {};
    const mediaType = asString(info["media-type"]).toLowerCase();
    const extension = asString(info["default-ext"]).toLowerCase();
    const mime = asString(info.mime_type).toLowerCase();
    return (
      isCcMixterAudioUrl((file as CcMixterFile).download_url) &&
      (extension === "mp3" || mime === "audio/mpeg") &&
      (mediaType === "audio" || mediaType === "")
    );
  });
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => (asNumber(a.file_order) ?? 0) - (asNumber(b.file_order) ?? 0));
  return candidates[0];
}

function parseDuration(value: unknown): number {
  const match = asString(value).match(/^(\d+):(\d{1,2})$/);
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

function parseReleaseDate(value: unknown): string | null {
  const match = asString(value).match(/[A-Z][a-z]{2}\s+\d{1,2},\s+\d{4}/);
  if (!match) return null;
  const parsed = new Date(match[0]);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
}

/**
 * Normalize one ccMixter upload. Returns `null` for anything that cannot be
 * proven CC-licensed, cannot be streamed directly, or opts out via `nsfw`.
 */
export function normalizeCcMixterUpload(raw: unknown): Track | null {
  if (!raw || typeof raw !== "object") return null;
  const upload = raw as CcMixterUpload;
  const uploadId = asNumber(upload.upload_id);
  const name = asString(upload.upload_name);
  if (uploadId == null || !Number.isInteger(uploadId) || uploadId <= 0 || !name) return null;
  if ((upload.upload_extra?.nsfw ?? false) === true) return null;
  if (!isCreativeCommonsUrl(upload.license_url)) return null;

  const file = pickMp3(upload.files);
  if (!file || !isCcMixterAudioUrl(file.download_url)) return null;

  const userName = asString(upload.user_name) || `uploader-${uploadId}`;
  const artistName = asString(upload.user_real_name) || userName;
  const rawLicenseName = asString(upload.license_name) || "Creative Commons";
  const sourceUrl = isCcMixterAudioUrl(upload.file_page_url) ? upload.file_page_url : "";
  const bpm = asNumber(upload.upload_extra?.bpm);

  // Classify using only the uploader's own metadata. Injecting a synthetic
  // "phonk" tag here would force generic lofi / boom-bap uploads into the
  // phonk-only catalog — `classifyTrack` applies the same phonk gate used by
  // every other provider, so a null result means this upload is not phonk.
  const upstreamTags = [
    ...new Set([
      ...splitTags(upload.upload_extra?.usertags),
      ...splitTags(upload.upload_tags).filter((tag) => !/^(sample|media|preview|audio|mp3|preview)$/.test(tag)),
    ]),
  ];
  const subgenre = classifyTrack({ name, tags: upstreamTags, bpm });
  if (!subgenre) return null;

  // `ccmixter` is provenance metadata, not a genre signal; add it after the
  // classification decision so it can never make a non-phonk upload pass.
  const tags = [...new Set([...upstreamTags, "ccmixter"])].slice(0, 40);

  return {
    id: `${CCMIXTER_ID_PREFIX}${uploadId}`,
    name,
    duration: parseDuration(file.file_format_info?.ps),
    artistId: `ccm-artist:${userName}`,
    artistName,
    albumId: "",
    albumName: "",
    audioUrl: file.download_url,
    downloadUrl: file.download_url,
    image: null,
    imageSmall: null,
    // Keep the upstream license name verbatim and append attribution so the
    // track page always shows who uploaded it and where it came from.
    licenseName: `${rawLicenseName} · ${artistName} via ccMixter`,
    licenseUrl: upload.license_url,
    sourceUrl: sourceUrl || undefined,
    genre: "phonk",
    bpm,
    speed: null,
    vocalInstrumental: null,
    tags,
    popularityWeek: asNumber(upload.upload_num_scores) ?? 0,
    popularityTotal: asNumber(upload.upload_num_scores) ?? 0,
    listensTotal: 0,
    downloadsTotal: 0,
    releaseDate: parseReleaseDate(upload.upload_date_format),
    audioDownloadAllowed: true,
    subgenre: subgenre.slug,
    source: "ccmixter",
  };
}

function buildUrl(params: CcMixterQuery): string {
  const url = new URL(API_URL);
  // ccHost's `json` format mirrors the whole payload into an `X-JSON` response
  // header. On multi-track queries that header exceeds Node's 16 KB limit and
  // undici aborts with HeadersOverflowError. `js` returns the identical JSON
  // array in the body without duplicating it in a header.
  url.searchParams.set("f", "js");

  if (params.ids && params.ids.length > 0) {
    const ids = params.ids
      .map((id) => id.startsWith(CCMIXTER_ID_PREFIX) ? id.slice(CCMIXTER_ID_PREFIX.length) : id)
      .filter((id) => /^\d+$/.test(id))
      .slice(0, MAX_LIMIT);
    if (ids.length > 0) url.searchParams.set("ids", ids.join(","));
  } else if (params.search?.trim()) {
    url.searchParams.set("search", params.search.trim());
  } else {
    const tags = params.tags?.length
      ? params.tags
      : params.subgenre
        ? (getSubgenre(params.subgenre)?.jamendoTags ?? PHONK_CCMIXTER_TAGS)
        : PHONK_CCMIXTER_TAGS;
    url.searchParams.set("tags", tags.join("+"));
    url.searchParams.set("type", "any");
  }

  url.searchParams.set("limit", String(Math.max(1, Math.min(params.limit ?? 24, MAX_LIMIT))));
  url.searchParams.set("offset", String(Math.max(0, params.offset ?? 0)));
  return url.toString();
}

/** Fetch and normalize a ccMixter query. Callers own failure isolation. */
export async function fetchCcMixterTracks(params: CcMixterQuery = {}): Promise<Track[]> {
  const url = buildUrl(params);
  const store = cache();
  const cached = store.get(url);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.tracks;

  const response = await fetch(url, {
    headers: {
      accept: "application/json",
      "user-agent": "Phonq/1.0 (+https://phonq.example) ccMixter fallback",
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`ccMixter API ${response.status}`);

  const body: unknown = await response.json();
  if (!Array.isArray(body)) return [];
  const tracks = body
    .map(normalizeCcMixterUpload)
    .filter((track): track is Track => track != null);

  if (store.size >= 100) {
    for (const [key, value] of store) {
      if (Date.now() - value.at > CACHE_TTL_MS) store.delete(key);
    }
  }
  store.set(url, { at: Date.now(), tracks });
  return tracks;
}

/** Resolve one `ccm:<uploadId>` id from user libraries or a track page. */
export async function fetchCcMixterTrackById(id: string): Promise<Track | null> {
  const [track] = await fetchCcMixterTracksByIds([id]);
  return track ?? null;
}

/** Resolve several `ccm:<uploadId>` ids, preserving the requested order. */
export async function fetchCcMixterTracksByIds(ids: string[]): Promise<Track[]> {
  const requested = ids
    .map((id) => (id.startsWith(CCMIXTER_ID_PREFIX) ? id.slice(CCMIXTER_ID_PREFIX.length) : id))
    .filter((id) => /^\d+$/.test(id));
  if (requested.length === 0) return [];

  const byId = new Map<string, Track>();
  // `buildUrl` clips a single request to MAX_LIMIT. Chunk so large libraries
  // (favorites, history, playlists) don't silently drop ids past the 100th.
  for (let i = 0; i < requested.length; i += MAX_LIMIT) {
    const chunk = requested.slice(i, i + MAX_LIMIT);
    const tracks = await fetchCcMixterTracks({ ids: chunk, limit: chunk.length });
    for (const track of tracks) byId.set(track.id, track);
  }
  return requested
    .map((id) => byId.get(`${CCMIXTER_ID_PREFIX}${id}`))
    .filter((track): track is Track => track != null);
}
