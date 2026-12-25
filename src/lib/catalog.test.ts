import { beforeEach, describe, expect, it, vi } from "vitest";

import { FEATURED_TRACKS } from "@/content/featured-tracks";
import { classifyTrack, PHONK_SUBGENRES } from "@/lib/phonk-genres";

const mocks = vi.hoisted(() => ({
  jamendo: {
    fetchTracks: vi.fn(),
    fetchTrack: vi.fn(),
    fetchTracksByIds: vi.fn(),
    fetchArtist: vi.fn(),
    fetchTracksByArtist: vi.fn(),
    fetchAlbum: vi.fn(),
    fetchTracksByAlbum: vi.fn(),
    fetchRadios: vi.fn(),
    fetchTrendingPhonk: vi.fn(),
    fetchFreshDrops: vi.fn(),
    searchTracks: vi.fn(),
  },
  youtube: {
    isTopicChannel: (channelTitle: string | null | undefined) => /- topic$/i.test(channelTitle ?? ""),
    fetchVideosByIds: vi.fn(),
    fetchCachedSubgenreVideos: vi.fn().mockResolvedValue([]),
    fetchCachedGeneralVideos: vi.fn().mockResolvedValue([]),
    fetchGenreVideos: vi.fn().mockResolvedValue([]),
    fetchQueryVideos: vi.fn().mockResolvedValue([]),
    resolveSongVideo: vi.fn().mockResolvedValue(null),
  },
  ccmixter: {
    fetchCcMixterTracks: vi.fn().mockResolvedValue([]),
    fetchCcMixterTrackById: vi.fn().mockResolvedValue(null),
    fetchCcMixterTracksByIds: vi.fn().mockResolvedValue([]),
  },
  prisma: {
    catalogStatus: {
      upsert: vi.fn().mockResolvedValue(undefined),
      findUnique: vi.fn().mockResolvedValue(null),
    },
    cachedTrack: {
      count: vi.fn().mockResolvedValue(0),
      upsert: vi.fn().mockResolvedValue({}),
      findMany: vi.fn().mockResolvedValue([]),
    },
    youTubeVideo: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    youTubeQuota: {
      findUnique: vi.fn().mockResolvedValue(null),
      upsert: vi.fn().mockResolvedValue({}),
    },
    youTubeVideoMapping: {
      findUnique: vi.fn().mockResolvedValue(null),
      upsert: vi.fn().mockResolvedValue({}),
    },
    $transaction: vi.fn(async (ops: unknown[]) => {
      await Promise.all((ops as (() => Promise<unknown>)[]).map((op) => op()));
      return [];
    }),
    // cacheTracks writes one bulk `INSERT ... ON CONFLICT` round trip.
    $executeRaw: vi.fn().mockResolvedValue(0),
  },
}));

vi.mock("@/lib/jamendo", () => mocks.jamendo);
vi.mock("@/lib/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/lib/youtube", () => ({
  ...mocks.youtube,
  __esModule: true,
}));
vi.mock("@/lib/ccmixter", () => ({
  ...mocks.ccmixter,
  __esModule: true,
}));

import * as jamendo from "@/lib/jamendo";
import * as youtube from "@/lib/youtube";
import type { Track, Artist, Album } from "@/lib/jamendo";
import { fetchTracksByIds, fetchTrack, fetchFreshDrops, fetchRadios, fetchSubgenreTracks, fetchTracks, fetchTrendingPhonk, getCatalogStatus, searchTracks, fetchArtist, fetchArtistTracks, fetchSimilarArtists, fetchAlbum, fetchAlbumTracks, groupTracksByAlbum, fetchBrowseArtists, fetchBrowseAlbums, aggregateArtistsFromTracks, aggregateAlbumsFromTracks, fetchYouTubeQueryFill } from "@/lib/catalog";

// Optional provider defaults: every describe starts with ccMixter unavailable
// so existing Jamendo/YouTube tests only change when a test opts in.
beforeEach(() => {
  mocks.ccmixter.fetchCcMixterTracks.mockResolvedValue([]);
  mocks.ccmixter.fetchCcMixterTrackById.mockResolvedValue(null);
  mocks.ccmixter.fetchCcMixterTracksByIds.mockResolvedValue([]);
  // catalogFresh() memoizes its status-row read across CATALOG_FRESH_TTL_MS —
  // clear it so each test controls the catalogStatus mock it sets up.
  (globalThis as unknown as { __phonqFreshMemo?: unknown }).__phonqFreshMemo = undefined;
  // fetchFreshDrops() coalesces in-flight calls by limit — clear it so each
  // test starts a fresh chain instead of reusing the previous one.
  (globalThis as unknown as { __phonqFreshDropsInFlight?: unknown }).__phonqFreshDropsInFlight = undefined;
  // Settled-result cache (fresh/trending/subgenre) must not leak across tests:
  // a prior test's cached tracks would shadow this test's fresh mocks.
  (globalThis as unknown as { __phonqResultCache?: unknown }).__phonqResultCache = undefined;
});

/** Flatten a recorded `$executeRaw` call (a Prisma `Sql` value) to text + bindings. */
function rawCalls(): Array<{ text: string; values: unknown[] }> {
  return (mocks.prisma.$executeRaw.mock.calls as unknown as Array<[unknown]>).map((call) => {
    const sql = call[0] as { sql?: string; values?: unknown[] } | undefined;
    return { text: sql?.sql ?? String(call[0]), values: sql?.values ?? [] };
  });
}

const liveTracks = [
  {
    id: "100",
    name: "Live Track",
    duration: 120,
    artistId: "1",
    artistName: "Artist One",
    albumId: "1",
    albumName: "Album One",
    audioUrl: "https://cdn.example/100.mp3",
    downloadUrl: "https://cdn.example/100.mp3",
    image: null,
    imageSmall: null,
    licenseName: "CC BY",
    genre: "phonk",
    bpm: 120,
    speed: "medium",
    vocalInstrumental: "instrumental",
    tags: ["phonk"],
    popularityWeek: 100,
    popularityTotal: 1000,
    listensTotal: 5000,
    downloadsTotal: 100,
    releaseDate: "2024-01-01",
    audioDownloadAllowed: true,
  },
];

/** The static snapshot deliberately contains old unclassified rows; pick a
 * track that actually survives the phonk gate for fallback assertions. */
function firstClassifiedFeatured() {
  const featured = FEATURED_TRACKS.find((t) =>
    classifyTrack({ name: t.name, artistName: t.artistName, genre: t.genre, bpm: t.bpm, tags: t.tags }),
  );
  if (!featured) throw new Error("test fixture has no phonk-classified featured track");
  return featured;
}

describe("catalog fallback ladder", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.prisma.catalogStatus.upsert.mockResolvedValue(undefined);
    mocks.prisma.catalogStatus.findUnique.mockResolvedValue(null);
    mocks.prisma.cachedTrack.findMany.mockResolvedValue([]);
    mocks.prisma.cachedTrack.count.mockResolvedValue(0);
  });

  it("serves live tracks when the upstream API works", async () => {
    vi.mocked(jamendo.fetchFreshDrops).mockResolvedValue(liveTracks);
    const result = await fetchFreshDrops(1);
    expect(result).toEqual(liveTracks);
    expect(mocks.prisma.$executeRaw).toHaveBeenCalled();
  });

  it("serves cached tracks from the database when the API is down", async () => {
    vi.mocked(jamendo.fetchFreshDrops).mockRejectedValue(new Error("Jamendo Api Suspended Application Error"));
    mocks.prisma.cachedTrack.findMany.mockResolvedValue([
      {
        id: "50",
        name: "Cached Track",
        duration: 100,
        artistId: "2",
        artistName: "Artist Two",
        albumId: "2",
        albumName: "Album Two",
        audioUrl: "https://cdn.example/50.mp3",
        downloadUrl: null,
        image: null,
        imageSmall: null,
        licenseName: "CC BY-NC",
        genre: "phonk",
        bpm: null,
        speed: null,
        vocalInstrumental: null,
        tags: "phonk cached",
        popularityWeek: 10,
        popularityTotal: 100,
        listensTotal: 500,
        downloadsTotal: 50,
        releaseDate: null,
        audioDownloadAllowed: false,
      },
    ]);

    const result = await fetchFreshDrops(1);
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe("Cached Track");
    expect(result[0].artistName).toBe("Artist Two");
  });

  it("serves only phonk-classified tracks from the static snapshot", async () => {
    vi.mocked(jamendo.fetchFreshDrops).mockRejectedValue(new Error("network down"));
    mocks.prisma.cachedTrack.findMany.mockRejectedValue(new Error("no database"));

    const result = await fetchFreshDrops(FEATURED_TRACKS.length);
    expect(result.length).toBeGreaterThan(0);
    expect(result.length).toBeLessThan(FEATURED_TRACKS.length);
    expect(result.every((t) => t.subgenre != null)).toBe(true);
    const featuredIds = new Set(FEATURED_TRACKS.map((t) => t.id));
    expect(result.every((t) => featuredIds.has(t.id))).toBe(true);
  });

  it("never leaks the raw upstream error message to callers", async () => {
    vi.mocked(jamendo.fetchFreshDrops).mockRejectedValue(
      new Error("Jamendo Api Suspended Application Error: your application has been suspended"),
    );
    mocks.prisma.cachedTrack.findMany.mockRejectedValue(new Error("no database"));
    const result = await fetchFreshDrops(5);
    expect(result.length).toBeGreaterThan(0);
    expect(result.every((t) => t.name.length > 0)).toBe(true);
  });

  it("falls back to the curated phonk subgenre radios when the radios endpoint fails", async () => {
    vi.mocked(jamendo.fetchRadios).mockRejectedValue(new Error("boom"));
    const result = await fetchRadios();
    expect(result).toHaveLength(PHONK_SUBGENRES.length);
    expect(result[0].displayName).toBe(PHONK_SUBGENRES[0].name);
  });

  it("keeps only phonk radios from the live radios endpoint", async () => {
    vi.mocked(jamendo.fetchRadios).mockResolvedValue([
      { id: "1", name: "phonk", displayName: "Phonk", image: "" },
      { id: "2", name: "drift-phonk", displayName: "Drift Phonk", image: "" },
      { id: "3", name: "lofi", displayName: "Lo-Fi", image: "" },
      { id: "4", name: "rock", displayName: "Rock", image: "" },
      { id: "5", name: "metal", displayName: "Metal", image: "" },
      { id: "6", name: "funk", displayName: "Funk", image: "" },
    ]);
    const result = await fetchRadios();
    expect(result.map((r) => r.id)).toEqual(["1", "2"]);
  });

  it("paginates through the curated list by offset", async () => {
    const phonkTracks = Array.from({ length: 6 }, (_, i) => ({
      ...liveTracks[0],
      id: `p${i}`,
      name: `Drift Track ${i}`,
    }));
    const nonPhonk = { ...liveTracks[0], id: "x", name: "Lo Fi Beat", tags: ["lofi"], genre: "lofi", bpm: 90 };
    vi.mocked(jamendo.fetchTracks).mockResolvedValue([...phonkTracks, nonPhonk]);

    const page = await fetchTracks({ limit: 2, offset: 2 });
    expect(page.map((t) => t.id)).toEqual(["p2", "p3"]);
  });

  it("curates live feeds down to phonk-classified tracks", async () => {
    vi.mocked(jamendo.fetchFreshDrops).mockResolvedValue([
      ...liveTracks,
      {
        ...liveTracks[0],
        id: "101",
        name: "Ambient Field Recording",
        tags: ["ambient", "field recording"],
        genre: "ambient",
        bpm: 60,
      },
    ]);
    const result = await fetchFreshDrops(5);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("100");
  });

  it("shuffles fresh drops together with cached YouTube tracks", async () => {
    const fresh = [
      { ...liveTracks[0], id: "f1", name: "Phonk One" },
      { ...liveTracks[0], id: "f2", name: "Phonk Two" },
      { ...liveTracks[0], id: "f3", name: "Phonk Three" },
    ];
    vi.mocked(jamendo.fetchFreshDrops).mockResolvedValue(fresh);
    mocks.youtube.fetchCachedGeneralVideos.mockResolvedValueOnce([
      {
        videoId: "ytfresh",
        title: "Brazilian Funk Phonk Banger",
        artistName: "MC Fresh",
        duration: 180,
        thumbnail: null,
        channelId: "c1",
        channelTitle: "MC Fresh - Topic",
        embeddable: true,
        subgenre: "brazilian",
        source: "search",
      },
    ]);

    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    try {
      const result = await fetchFreshDrops(4);
      // YouTube rows are part of the same shuffled pool, not a fixed tail.
      expect(result.map((t) => t.id)).toEqual(["f2", "f3", "yt:ytfresh", "f1"]);
    } finally {
      random.mockRestore();
    }
  });

  it("mixes cached YouTube tracks into fresh drops even when the API is down", async () => {
    vi.mocked(jamendo.fetchFreshDrops).mockRejectedValue(new Error("network down"));
    mocks.prisma.cachedTrack.findMany.mockResolvedValue([
      {
        id: "50",
        name: "Cached Phonk Track",
        duration: 100,
        artistId: "2",
        artistName: "Artist Two",
        albumId: "2",
        albumName: "Album Two",
        audioUrl: "https://cdn.example/50.mp3",
        downloadUrl: null,
        image: null,
        imageSmall: null,
        licenseName: "CC BY-NC",
        genre: "phonk",
        bpm: null,
        speed: null,
        vocalInstrumental: null,
        tags: "phonk cached",
        popularityWeek: 10,
        popularityTotal: 100,
        listensTotal: 500,
        downloadsTotal: 50,
        releaseDate: null,
        audioDownloadAllowed: false,
      },
    ]);
    mocks.youtube.fetchCachedGeneralVideos.mockResolvedValueOnce([
      {
        videoId: "ytcached",
        title: "Brazilian Funk Phonk Banger",
        artistName: "MC Fresh",
        duration: 180,
        thumbnail: null,
        channelId: "c1",
        channelTitle: "MC Fresh - Topic",
        embeddable: true,
        subgenre: "brazilian",
        source: "search",
      },
    ]);

    const result = await fetchFreshDrops(2);
    expect(new Set(result.map((t) => t.id))).toEqual(new Set(["50", "yt:ytcached"]));
  });

  it("curates search results to a single phonk subgenre", async () => {
    vi.mocked(jamendo.searchTracks).mockResolvedValue([
      { ...liveTracks[0], id: "200", name: "Drift Phonk Banger", tags: ["drift", "phonk"], bpm: 145 },
      { ...liveTracks[0], id: "201", name: "Lo Fi Beat", tags: ["lofi"], genre: "lofi", bpm: 90 },
      { ...liveTracks[0], id: "202", name: "Classic Memphis", tags: ["memphis", "cowbell"], bpm: 80 },
    ]);
    const result = await searchTracks("phonk", 10, "drift");
    expect(result.map((t) => t.id)).toEqual(["200"]);
  });

  it("surfaces a previously-cached track even when name-search returns sparse tags", async () => {
    // Live name-search comes back thin: "funk" alone fails the phonk gate.
    vi.mocked(jamendo.searchTracks).mockResolvedValue([
      { ...liveTracks[0], id: "300", name: "Brasil Funk", tags: ["funk"], bpm: 145 },
    ]);
    // The cache (written during a prior tag-query browse) holds the full tags.
    mocks.prisma.cachedTrack.findMany.mockResolvedValue([
      { id: "300", tags: "phonk brazilian funk baile" },
    ]);

    const result = await searchTracks("brasil funk", 10);
    expect(result.map((t) => t.id)).toEqual(["300"]);
    expect(result[0].subgenre).toBe("brazilian");
  });

  it("drops genuinely non-phonk tracks even when name-search is sparse", async () => {
    vi.mocked(jamendo.searchTracks).mockResolvedValue([
      { ...liveTracks[0], id: "400", name: "Summer Vibes", tags: ["funk"], genre: "funk", bpm: 120 },
      { ...liveTracks[0], id: "401", name: "Another Funk", tags: ["funk"], genre: "funk", bpm: 125 },
    ]);
    // No cache entries -> nothing to enrich with -> both stay below the gate.
    mocks.prisma.cachedTrack.findMany.mockResolvedValue([]);
    const result = await searchTracks("funk", 10);
    expect(result).toHaveLength(0);
  });

  it("searches the static snapshot when search fails", async () => {
    vi.mocked(jamendo.searchTracks).mockRejectedValue(new Error("boom"));
    mocks.prisma.cachedTrack.findMany.mockRejectedValue(new Error("no database"));
    const result = await searchTracks("trap", 10);
    expect(result.length).toBeGreaterThan(0);
  });

  it("reports degraded status after an upstream failure when the cache holds content", async () => {
    vi.mocked(jamendo.fetchTrendingPhonk).mockRejectedValue(new Error("boom"));
    mocks.prisma.cachedTrack.count.mockResolvedValue(5);
    await fetchTrendingPhonk(5).catch(() => undefined);
    const status = await getCatalogStatus();
    expect(status.provider).toBe("degraded");
  });

  it("reports static status when the upstream fails and the cache is empty", async () => {
    vi.mocked(jamendo.fetchTrendingPhonk).mockRejectedValue(new Error("boom"));
    mocks.prisma.cachedTrack.count.mockResolvedValue(0);
    await fetchTrendingPhonk(5).catch(() => undefined);
    const status = await getCatalogStatus();
    expect(status.provider).toBe("static");
  });
});

describe("settled-result memory cache", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Not-fresh so these take the live path and actually call the upstream mock.
    mocks.prisma.catalogStatus.findUnique.mockResolvedValue(null);
    mocks.prisma.cachedTrack.findMany.mockResolvedValue([]);
    mocks.prisma.cachedTrack.count.mockResolvedValue(0);
    mocks.youtube.fetchCachedSubgenreVideos.mockResolvedValue([]);
    mocks.youtube.fetchCachedGeneralVideos.mockResolvedValue([]);
    mocks.youtube.fetchGenreVideos.mockResolvedValue([]);
    mocks.youtube.fetchQueryVideos.mockResolvedValue([]);
  });

  it("serves a repeat fetchTrendingPhonk call from memory within the TTL", async () => {
    vi.mocked(jamendo.fetchTrendingPhonk).mockResolvedValue(liveTracks);

    const first = await fetchTrendingPhonk(10);
    expect(jamendo.fetchTrendingPhonk).toHaveBeenCalledTimes(1);

    const second = await fetchTrendingPhonk(10);
    expect(jamendo.fetchTrendingPhonk).toHaveBeenCalledTimes(1); // cache hit
    expect(second).toEqual(first);
  });

  it("keeps distinct limits on independent cache entries", async () => {
    vi.mocked(jamendo.fetchTrendingPhonk).mockResolvedValue(liveTracks);

    await fetchTrendingPhonk(10);
    await fetchTrendingPhonk(5);
    expect(jamendo.fetchTrendingPhonk).toHaveBeenCalledTimes(2);
  });

  it("does not re-run the subgenre chain for a repeat call within the TTL", async () => {
    vi.mocked(jamendo.fetchTracks).mockResolvedValue([]);

    await fetchSubgenreTracks("drift", 12);
    expect(jamendo.fetchTracks).toHaveBeenCalledTimes(1);

    await fetchSubgenreTracks("drift", 12);
    expect(jamendo.fetchTracks).toHaveBeenCalledTimes(1); // cache hit
  });
});

describe("YouTube id resolution", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.prisma.cachedTrack.findMany.mockResolvedValue([]);
    mocks.youtube.fetchVideosByIds.mockResolvedValue([]);
  });

  const ytVideo = {
    videoId: "dQw4w9WgXcQ",
    title: "Never Gonna Give You Up",
    artistName: "Rick Astley",
    duration: 213,
    thumbnail: "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg",
    channelId: "UCE_M8A5yxnLfW0KghEeajjw",
    channelTitle: "RickAstley",
    embeddable: true,
    subgenre: "brazilian",
    source: "playlist",
  };

  it("resolves yt: ids through the YouTube table for favorites/history/playlists", async () => {
    mocks.youtube.fetchVideosByIds.mockResolvedValue([ytVideo]);
    vi.mocked(jamendo.fetchTracks).mockResolvedValue([]);

    const tracks = await fetchTracksByIds(["1", "yt:dQw4w9WgXcQ"]);
    expect(mocks.youtube.fetchVideosByIds).toHaveBeenCalledWith(["dQw4w9WgXcQ"]);
    expect(tracks).toContainEqual(
      expect.objectContaining({ id: "yt:dQw4w9WgXcQ", name: "Never Gonna Give You Up", source: "youtube", videoId: "dQw4w9WgXcQ" }),
    );
  });

  it("fetchTrack resolves a YouTube track id with no upstream call", async () => {
    mocks.youtube.fetchVideosByIds.mockResolvedValue([ytVideo]);
    vi.mocked(jamendo.fetchTracks).mockResolvedValue([]);

    const track = await fetchTrack("yt:dQw4w9WgXcQ");
    expect(track).not.toBeNull();
    expect(track?.id).toBe("yt:dQw4w9WgXcQ");
    expect(track?.source).toBe("youtube");
    expect(mocks.youtube.fetchVideosByIds).toHaveBeenCalledWith(["dQw4w9WgXcQ"]);
    expect(jamendo.fetchTracks).not.toHaveBeenCalled();
  });

  it("restores a non-phonk saved YouTube track by id without curating it", async () => {
    mocks.youtube.fetchVideosByIds.mockResolvedValue([
      {
        videoId: "saved1",
        title: "Pop Song",
        artistName: "Pop Artist",
        duration: 180,
        thumbnail: null,
        channelId: "c9",
        channelTitle: "Pop Artist",
        embeddable: true,
        subgenre: null,
        source: "playback",
      },
    ]);

    const track = await fetchTrack("yt:saved1");
    expect(track).toMatchObject({ id: "yt:saved1", name: "Pop Song", source: "youtube" });
  });

  it("fetchTrack returns null when the YouTube video is gone", async () => {
    mocks.youtube.fetchVideosByIds.mockResolvedValue([]);
    const track = await fetchTrack("yt:missing123");
    expect(track).toBeNull();
  });
});

describe("ccMixter fallback", () => {
  const ccTrack: Track = {
    ...liveTracks[0],
    id: "ccm:69116",
    name: "Shadows in the Noise",
    artistId: "ccm-artist:SkyeJordan",
    artistName: "Skye Jordan",
    albumId: "",
    albumName: "",
    audioUrl: "https://ccmixter.org/content/SkyeJordan/SkyeJordan_-_Shadows_in_the_Noise.mp3",
    downloadUrl: "https://ccmixter.org/content/SkyeJordan/SkyeJordan_-_Shadows_in_the_Noise.mp3",
    licenseName: "Attribution (4.0) · Skye Jordan via ccMixter",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    sourceUrl: "https://ccmixter.org/files/SkyeJordan/69116",
    source: "ccmixter",
    subgenre: "brazilian",
  };

  const ytVideo = {
    videoId: "v1",
    title: "Drift Clip",
    artistName: "Clip Artist",
    duration: 120,
    thumbnail: "https://i.ytimg.com/vi/v1/mqdefault.jpg",
    channelId: "c1",
    channelTitle: "Clip Artist",
    embeddable: true,
    subgenre: "brazilian",
    source: "search",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.prisma.catalogStatus.findUnique.mockResolvedValue(null);
    mocks.prisma.cachedTrack.findMany.mockResolvedValue([]);
    mocks.youtube.fetchVideosByIds.mockResolvedValue([]);
    mocks.youtube.fetchCachedGeneralVideos.mockResolvedValue([]);
    mocks.youtube.fetchCachedSubgenreVideos.mockResolvedValue([]);
    mocks.youtube.fetchGenreVideos.mockResolvedValue([]);
    mocks.youtube.fetchQueryVideos.mockResolvedValue([]);
  });

  it("resolves ccm: ids directly without calling Jamendo", async () => {
    mocks.ccmixter.fetchCcMixterTrackById.mockResolvedValue(ccTrack);

    const track = await fetchTrack("ccm:69116");

    expect(track).toEqual(ccTrack);
    expect(mocks.ccmixter.fetchCcMixterTrackById).toHaveBeenCalledWith("ccm:69116");
    expect(jamendo.fetchTracks).not.toHaveBeenCalled();
  });

  it("resolves percent-encoded provider ids from App Router params", async () => {
    mocks.ccmixter.fetchCcMixterTrackById.mockResolvedValue(ccTrack);

    // Next.js can hand a dynamic segment to the page component as `ccm%3A69116`.
    const track = await fetchTrack("ccm%3A69116");

    expect(track).toEqual(ccTrack);
    expect(mocks.ccmixter.fetchCcMixterTrackById).toHaveBeenCalledWith("ccm:69116");
    expect(jamendo.fetchTracks).not.toHaveBeenCalled();
  });

  it("resolves mixed provider ids while preserving the requested order", async () => {
    vi.mocked(jamendo.fetchTracks).mockResolvedValue([liveTracks[0]]);
    mocks.youtube.fetchVideosByIds.mockResolvedValue([ytVideo]);
    mocks.ccmixter.fetchCcMixterTracksByIds.mockResolvedValue([ccTrack]);

    const tracks = await fetchTracksByIds(["ccm:69116", "100", "yt:v1"]);

    expect(jamendo.fetchTracks).toHaveBeenCalledWith({ ids: ["100"], limit: 1 });
    expect(mocks.ccmixter.fetchCcMixterTracksByIds).toHaveBeenCalledWith(["ccm:69116"]);
    expect(tracks.map((t) => t.id)).toEqual(["ccm:69116", "100", "yt:v1"]);
  });

  it("preserves provider metadata when writing and reading the track cache", async () => {
    vi.mocked(jamendo.fetchTracks).mockResolvedValue([ccTrack]);

    await fetchTracks({ ids: [ccTrack.id], limit: 1 });

    const writes = rawCalls();
    expect(writes.length).toBeGreaterThan(0);
    const write = writes[writes.length - 1];
    expect(write.text).toContain('INSERT INTO "cached_tracks"');
    expect(write.values).toContain("ccmixter");

    mocks.prisma.catalogStatus.findUnique.mockResolvedValue({ lastSuccess: new Date() });
    // ...and clear the catalogFresh() memo so this re-mocked row is actually
    // read (the earlier by-id call memoized a "not fresh" answer).
    (globalThis as unknown as { __phonqFreshMemo?: unknown }).__phonqFreshMemo = undefined;
    mocks.prisma.cachedTrack.findMany.mockResolvedValue([
      {
        id: ccTrack.id,
        name: ccTrack.name,
        duration: ccTrack.duration,
        artistId: ccTrack.artistId,
        artistName: ccTrack.artistName,
        albumId: ccTrack.albumId,
        albumName: ccTrack.albumName,
        audioUrl: ccTrack.audioUrl,
        downloadUrl: ccTrack.downloadUrl,
        image: ccTrack.image,
        imageSmall: ccTrack.imageSmall,
        licenseName: ccTrack.licenseName,
        licenseUrl: ccTrack.licenseUrl,
        sourceUrl: ccTrack.sourceUrl,
        genre: ccTrack.genre,
        bpm: ccTrack.bpm,
        speed: ccTrack.speed,
        vocalInstrumental: ccTrack.vocalInstrumental,
        tags: ccTrack.tags.join(" "),
        popularityWeek: ccTrack.popularityWeek,
        popularityTotal: ccTrack.popularityTotal,
        listensTotal: ccTrack.listensTotal,
        downloadsTotal: ccTrack.downloadsTotal,
        releaseDate: ccTrack.releaseDate,
        audioDownloadAllowed: ccTrack.audioDownloadAllowed,
        source: "ccmixter",
        videoId: null,
      },
    ]);

    const [cached] = await fetchTracks({ limit: 1 });
    expect(cached).toMatchObject({
      id: "ccm:69116",
      source: "ccmixter",
      licenseUrl: ccTrack.licenseUrl,
      sourceUrl: ccTrack.sourceUrl,
    });
  });

  it("fills a short catalog page from ccMixter after YouTube is exhausted", async () => {
    vi.mocked(jamendo.fetchTracks).mockResolvedValue([]);
    mocks.ccmixter.fetchCcMixterTracks.mockResolvedValue([ccTrack]);

    const tracks = await fetchTracks({ limit: 3 });

    expect(mocks.ccmixter.fetchCcMixterTracks).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 3 }),
    );
    expect(tracks.map((t) => t.id)).toContain("ccm:69116");
  });

  it("tops up search results from ccMixter for an explicit query", async () => {
    vi.mocked(jamendo.searchTracks).mockResolvedValue([]);
    mocks.ccmixter.fetchCcMixterTracks.mockResolvedValue([ccTrack]);

    const tracks = await searchTracks("shadows", 3);

    expect(mocks.ccmixter.fetchCcMixterTracks).toHaveBeenCalledWith(
      expect.objectContaining({ search: "shadows", limit: 3 }),
    );
    expect(tracks.map((t) => t.id)).toContain("ccm:69116");
  });

  it("swallows ccMixter failures instead of degrading the catalog", async () => {
    vi.mocked(jamendo.fetchTracks).mockResolvedValue([]);
    mocks.ccmixter.fetchCcMixterTracks.mockRejectedValue(new Error("ccMixter unavailable"));

    await expect(fetchSubgenreTracks("brazilian", 3)).resolves.toEqual([]);
    expect(mocks.prisma.catalogStatus.upsert).not.toHaveBeenCalledWith(
      expect.objectContaining({ update: expect.objectContaining({ provider: "degraded" }) }),
    );
  });

  it("never substitutes an unrelated track for an explicit id request", async () => {
    vi.mocked(jamendo.fetchTracks).mockRejectedValue(new Error("Jamendo unavailable"));
    mocks.ccmixter.fetchCcMixterTracks.mockResolvedValue([ccTrack]);

    const tracks = await fetchTracks({ ids: ["missing-jamendo-id"], limit: 1 });

    // Favorites/history/playlists must not show a track the user never saved.
    expect(tracks).toEqual([]);
  });

  it("returns null instead of throwing when a direct ccMixter id lookup fails", async () => {
    mocks.ccmixter.fetchCcMixterTrackById.mockRejectedValue(new Error("ccMixter unavailable"));

    await expect(fetchTrack("ccm:69116")).resolves.toBeNull();
  });

  it("isolates ccMixter lookup failures from other providers in a library fetch", async () => {
    vi.mocked(jamendo.fetchTracks).mockResolvedValue([liveTracks[0]]);
    mocks.ccmixter.fetchCcMixterTracksByIds.mockRejectedValue(new Error("ccMixter unavailable"));

    const tracks = await fetchTracksByIds(["100", "ccm:69116"]);

    expect(tracks.map((t) => t.id)).toEqual(["100"]);
  });

  it("does not cache a non-phonk track fetched by explicit id", async () => {
    vi.mocked(jamendo.fetchTracks).mockResolvedValue([
      { ...liveTracks[0], id: "saved-pop", name: "Pop Song", genre: "pop", tags: ["pop"] },
    ]);

    const tracks = await fetchTracks({ ids: ["saved-pop"], limit: 1 });

    expect(tracks.map((t) => t.id)).toEqual(["saved-pop"]);
    expect(mocks.prisma.$executeRaw).not.toHaveBeenCalled();
  });
});

describe("subgenre genre-gap fill", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.prisma.catalogStatus.upsert.mockResolvedValue(undefined);
    mocks.prisma.cachedTrack.findMany.mockResolvedValue([]);
    mocks.youtube.fetchCachedSubgenreVideos.mockResolvedValue([]);
    mocks.youtube.fetchGenreVideos.mockResolvedValue([]);
  });

  const ytVideo = {
    videoId: "gW1",
    title: "Brazilian Funk Phonk Banger",
    artistName: "MC Drift",
    duration: 210,
    thumbnail: "https://i.ytimg.com/vi/gW1/mqdefault.jpg",
    channelId: "c1",
    channelTitle: "MC Drift - Topic",
    embeddable: true,
    subgenre: "brazilian",
    source: "search",
  };

  it("returns Jamendo tracks directly when the genre is full", async () => {
    vi.mocked(jamendo.fetchTracks).mockResolvedValue([{ ...liveTracks[0], name: "Drift Phonk" }]);
    const tracks = await fetchSubgenreTracks("drift", 1);
    expect(tracks.map((t) => t.id)).toEqual(["100"]);
    expect(mocks.youtube.fetchGenreVideos).not.toHaveBeenCalled();
  });

  it("tops up a thin genre from the cached YouTube seed", async () => {
    vi.mocked(jamendo.fetchTracks).mockResolvedValue([]);
    mocks.youtube.fetchCachedSubgenreVideos.mockResolvedValue([ytVideo]);
    const tracks = await fetchSubgenreTracks("brazilian", 12);
    expect(tracks).toHaveLength(1);
    expect(tracks[0]).toMatchObject({ id: "yt:gW1", source: "youtube", subgenre: "brazilian" });
    // Still short of the window, so the runtime filler is asked for the remainder.
    expect(mocks.youtube.fetchGenreVideos).toHaveBeenCalledWith("brazilian", expect.any(Array), 11);
  });

  it("falls back to a live YouTube search when the cached seed is empty", async () => {
    vi.mocked(jamendo.fetchTracks).mockResolvedValue([]);
    mocks.youtube.fetchGenreVideos.mockResolvedValue([ytVideo]);
    const tracks = await fetchSubgenreTracks("brazilian", 12);
    expect(mocks.youtube.fetchGenreVideos).toHaveBeenCalledWith("brazilian", expect.any(Array), 12);
    expect(tracks).toHaveLength(1);
    expect(tracks[0]).toMatchObject({ id: "yt:gW1", source: "youtube", videoId: "gW1" });
  });

  it("does not double-list the same video across cached and live fill", async () => {
    const same = { ...ytVideo };
    vi.mocked(jamendo.fetchTracks).mockResolvedValue([]);
    mocks.youtube.fetchCachedSubgenreVideos.mockResolvedValue([same]);
    mocks.youtube.fetchGenreVideos.mockResolvedValue([same]);
    const tracks = await fetchSubgenreTracks("brazilian", 12);
    expect(tracks).toHaveLength(1);
  });

  it("keeps every live genre query phonk-scoped", async () => {
    vi.mocked(jamendo.fetchTracks).mockResolvedValue([]);
    await fetchSubgenreTracks("brazilian", 12);

    const queries = vi.mocked(youtube.fetchGenreVideos).mock.calls[0]?.[1] ?? [];
    expect(queries.length).toBeGreaterThan(0);
    expect(queries.every((q) => /phonk/i.test(q))).toBe(true);
  });

  it("drops a stale playback row from the genre fill pool", async () => {
    vi.mocked(jamendo.fetchTracks).mockResolvedValue([]);
    mocks.youtube.fetchCachedSubgenreVideos.mockResolvedValue([
      {
        videoId: "stale1",
        title: "Pop Song",
        artistName: "Pop Artist",
        duration: 180,
        thumbnail: null,
        channelId: "c9",
        channelTitle: "Pop Artist",
        embeddable: true,
        subgenre: "brazilian",
        source: "playback",
      },
    ]);

    const tracks = await fetchSubgenreTracks("brazilian", 12);
    expect(tracks.map((t) => t.id)).not.toContain("yt:stale1");
  });

  it("curates YouTube query-fill rows before surfacing them", async () => {
    mocks.youtube.fetchQueryVideos.mockResolvedValue([
      {
        ...ytVideo,
        videoId: "query1",
        title: "Pop Star Interview",
        artistName: "Fan Channel",
        channelTitle: "Fan Channel",
        subgenre: "brazilian",
        source: "search",
      },
    ]);

    const tracks = await fetchYouTubeQueryFill("Brazilian phonk", 5, "brazilian");
    expect(tracks).toEqual([]);
  });

  it("re-curates YouTube rows merged into a short generic feed", async () => {
    mocks.prisma.catalogStatus.findUnique.mockResolvedValue(null);
    mocks.prisma.cachedTrack.findMany.mockResolvedValue([]);
    vi.mocked(jamendo.fetchTracks).mockResolvedValue([]);
    mocks.youtube.fetchCachedGeneralVideos.mockResolvedValue([
      {
        videoId: "generic1",
        title: "Pop Star Interview",
        artistName: "Fan Channel",
        duration: 180,
        thumbnail: null,
        channelId: "c9",
        channelTitle: "Fan Channel",
        embeddable: true,
        subgenre: null,
        source: "search",
      },
    ]);

    const tracks = await fetchTracks({ limit: 3 });
    expect(tracks.map((t) => t.id)).not.toContain("yt:generic1");
  });
});

describe("artist & album pages", () => {
  const baseTrack: Track = {
    id: "t1",
    name: "Drift Banger",
    duration: 180,
    artistId: "1",
    artistName: "DJ Phantom",
    albumId: "a1",
    albumName: "Vol. 1",
    audioUrl: "https://cdn.example/t1.mp3",
    downloadUrl: "https://cdn.example/t1.mp3",
    image: null,
    imageSmall: null,
    licenseName: "CC BY",
    genre: "phonk",
    bpm: 140,
    speed: "medium",
    vocalInstrumental: "instrumental",
    tags: ["drift", "phonk"],
    popularityWeek: 500,
    popularityTotal: 5000,
    listensTotal: 10000,
    downloadsTotal: 200,
    releaseDate: "2024-02-02",
    audioDownloadAllowed: true,
  };
  const track = (over: Partial<Track>): Track => ({ ...baseTrack, ...over });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.prisma.catalogStatus.upsert.mockResolvedValue(undefined);
    mocks.prisma.catalogStatus.findUnique.mockResolvedValue(null);
    mocks.prisma.cachedTrack.findMany.mockResolvedValue([]);
    mocks.prisma.cachedTrack.count.mockResolvedValue(0);
    mocks.youtube.fetchCachedSubgenreVideos.mockResolvedValue([]);
    mocks.youtube.fetchGenreVideos.mockResolvedValue([]);
    // Reset the cross-test write-status throttle so writeSuccessStatus isn't skipped.
    (globalThis as { __phonqStatusAt?: number; __phonqDegradedUntil?: number }).__phonqStatusAt = 0;
    (globalThis as { __phonqStatusAt?: number; __phonqDegradedUntil?: number }).__phonqDegradedUntil = 0;
  });

  describe("fetchArtist", () => {
    it("returns the live Jamendo artist and marks the catalog healthy", async () => {
      vi.mocked(jamendo.fetchArtist).mockResolvedValue({ id: "1", name: "DJ Phantom", image: "img", imageSmall: "small", website: "https://site", location: "US", joindate: "2020-01-01", nbTracks: 12, nbAlbums: 2, nbFans: 100, bio: "beat maker" });

      const artist = await fetchArtist("1");
      expect(artist?.name).toBe("DJ Phantom");
      expect(mocks.prisma.catalogStatus.upsert).toHaveBeenCalled();
    });

    it("aggregates an artist from the DB cache when the live API is down", async () => {
      vi.mocked(jamendo.fetchArtist).mockRejectedValue(new Error("down"));
      mocks.prisma.cachedTrack.findMany.mockResolvedValue([
        { id: "t1", artistId: "1", artistName: "DJ Phantom", image: "img", imageSmall: "small" },
        { id: "t2", artistId: "1", artistName: "DJ Phantom", image: null, imageSmall: null, albumId: "a1" },
      ]);

      const artist = await fetchArtist("1");
      expect(artist).not.toBeNull();
      expect(artist?.name).toBe("DJ Phantom");
      expect(artist?.image).toBe("img");
      expect(artist?.nbTracks).toBe(2);
      expect(artist?.nbAlbums).toBe(1);
    });

    it("aggregates a static-snapshot artist when live API and DB are both down", async () => {
      vi.mocked(jamendo.fetchArtist).mockRejectedValue(new Error("down"));
      mocks.prisma.cachedTrack.findMany.mockRejectedValue(new Error("no database"));

      const artist = await fetchArtist("artist-noonday-sun");
      expect(artist).not.toBeNull();
      expect(artist?.name).toBe("Noonday Sun");
      expect(artist?.nbTracks).toBeGreaterThan(0);
      expect(artist?.nbAlbums).toBeGreaterThan(0);
    });

    it("returns null for non-Jamendo (YouTube) artist ids", async () => {
      expect(await fetchArtist("yt:chan")).toBeNull();
    });
  });

  describe("fetchArtistTracks", () => {
    it("serves live tracks by artist id and persists them to the cache", async () => {
      vi.mocked(jamendo.fetchTracksByArtist).mockResolvedValue([
        track({ id: "t1", artistId: "1", artistName: "DJ Phantom", albumId: "a1", albumName: "Vol. 1", subgenre: "drift" }),
      ]);

      const tracks = await fetchArtistTracks("1", "DJ Phantom", 10);
      expect(tracks.map((t) => t.id)).toEqual(["t1"]);
      expect(mocks.prisma.$executeRaw).toHaveBeenCalled();
    });

    it("falls back to a by-name DB cache query when the artistName is provided and live is down", async () => {
      vi.mocked(jamendo.fetchTracksByArtist).mockRejectedValue(new Error("down"));
      mocks.prisma.cachedTrack.findMany.mockResolvedValue([
        { id: "50", name: "Cached", artistId: "1", artistName: "DJ Phantom", albumId: "a1", albumName: "Vol. 1", image: "img", imageSmall: null, tags: "drift phonk", genre: "phonk", bpm: 140, releaseDate: "2024-01-01", popularityWeek: 5 },
      ]);

      const tracks = await fetchArtistTracks("1", "DJ Phantom", 10);
      expect(tracks).toHaveLength(1);
      expect(tracks[0].artistName).toBe("DJ Phantom");
    });
  });

  describe("fetchAlbum / fetchAlbumTracks", () => {
    it("returns the live Jamendo album when available", async () => {
      vi.mocked(jamendo.fetchAlbum).mockResolvedValue({ id: "5", name: "Night Drive", artistId: "1", artistName: "DJ Phantom", image: "img", imageSmall: "small", releaseDate: "2024-03-03", nbTracks: 1 } as never);

      const album = await fetchAlbum("5");
      expect(album?.id).toBe("5");
      expect(album?.name).toBe("Night Drive");
    });

    it("builds album metadata from the DB cache when the live API is down", async () => {
      vi.mocked(jamendo.fetchAlbum).mockRejectedValue(new Error("down"));
      mocks.prisma.cachedTrack.findMany.mockResolvedValue([
        { id: "50", name: "Track A", artistId: "1", artistName: "DJ Phantom", albumId: "5", albumName: "Night Drive", image: "img", imageSmall: null, tags: "drift", genre: "phonk", bpm: 140, releaseDate: "2024-03-03", popularityWeek: 5 },
        { id: "51", name: "Track B", artistId: "1", artistName: "DJ Phantom", albumId: "5", albumName: "Night Drive", image: null, imageSmall: null, tags: "phonk", genre: "phonk", bpm: 138, releaseDate: "2024-01-01", popularityWeek: 4 },
      ]);

      const album = await fetchAlbum("5");
      expect(album).not.toBeNull();
      expect(album?.name).toBe("Night Drive");
      expect(album?.nbTracks).toBe(2);
      // Earliest release date of the album's members wins.
      expect(album?.releaseDate).toBe("2024-01-01");
      expect(album?.image).toBe("img");
    });

    it("builds album metadata from the static snapshot when live and DB are both down", async () => {
      vi.mocked(jamendo.fetchAlbum).mockRejectedValue(new Error("down"));
      vi.mocked(jamendo.fetchTracksByAlbum).mockRejectedValue(new Error("down"));
      mocks.prisma.cachedTrack.findMany.mockRejectedValue(new Error("no database"));

      const album = await fetchAlbum("376182");
      expect(album).not.toBeNull();
      expect(album?.nbTracks).toBeGreaterThan(0);
      expect(album?.artistName).toBe("Noonday Sun");
    });

    it("fetchAlbumTracks dedupes and slices to the requested limit from the cache", async () => {
      vi.mocked(jamendo.fetchTracksByAlbum).mockRejectedValue(new Error("down"));
      mocks.prisma.cachedTrack.findMany.mockResolvedValue([
        { id: "50", name: "Track A", artistId: "1", artistName: "DJ Phantom", albumId: "5", albumName: "Night Drive", image: null, imageSmall: null, tags: "phonk", genre: "phonk", bpm: 140, releaseDate: "2024-01-01", popularityWeek: 5 },
        { id: "50", name: "Track A", artistId: "1", artistName: "DJ Phantom", albumId: "5", albumName: "Night Drive", image: null, imageSmall: null, tags: "phonk", genre: "phonk", bpm: 140, releaseDate: "2024-01-01", popularityWeek: 5 },
        { id: "51", name: "Track B", artistId: "1", artistName: "DJ Phantom", albumId: "5", albumName: "Night Drive", image: null, imageSmall: null, tags: "phonk", genre: "phonk", bpm: 138, releaseDate: "2024-02-02", popularityWeek: 4 },
      ]);

      const tracks = await fetchAlbumTracks("5", 2);
      expect(tracks.map((t) => t.id)).toEqual(["50", "51"]);
    });
  });

  describe("fetchSimilarArtists", () => {
    it("derives similar artists per subgenre, excluding the target artist and merging duplicates", async () => {
      vi.mocked(jamendo.fetchTracks).mockResolvedValueOnce([
        track({ id: "s1", artistId: "9", artistName: "MC Drift", subgenre: "drift" }),
        track({ id: "s2", artistId: "9", artistName: "MC Drift", subgenre: "drift" }),
        track({ id: "s4", artistId: "1", artistName: "Target Artist", subgenre: "drift" }), // excluded (target)
        track({ id: "s5", artistId: "7", artistName: "Other Mood", subgenre: "drift" }),
      ]);

      const similar = await fetchSimilarArtists("1", "Target Artist", [track({ id: "t", artistId: "1", artistName: "Target Artist", subgenre: "drift" })]);
      // Target excluded; MC Drift (artistId "9") merges to weight 2 → first; Other Mood → second.
      expect(similar.map((a) => a.name)).toEqual(["MC Drift", "Other Mood"]);
      expect(similar).toHaveLength(2);
    });

    it("drops YouTube-sourced artist ids (yt: prefix)", async () => {
      vi.mocked(jamendo.fetchTracks).mockResolvedValueOnce([
        track({ id: "y1", artistId: "yt:chan", artistName: "YT Channel", subgenre: "drift" }),
        track({ id: "s1", artistId: "9", artistName: "Real Artist", subgenre: "drift" }),
      ]);

      const similar = await fetchSimilarArtists("1", "Target", [track({ id: "t", artistId: "1", artistName: "Target", subgenre: "drift" })]);
      expect(similar.map((a) => a.id)).toEqual(["9"]);
    });

    it("returns an empty list when none of the artist's tracks carry a subgenre", async () => {
      const result = await fetchSimilarArtists("1", "Target", [track({ id: "t", artistId: "1", artistName: "Target" })]);
      expect(result).toEqual([]);
    });
  });

  describe("groupTracksByAlbum", () => {
    it("splits tracks into album groups and a trailing singles group, sorted oldest-first", () => {
      const tracks = [
        track({ id: "a1", artistId: "1", artistName: "DJ Phantom", albumId: "5", albumName: "Night Drive", releaseDate: "2024-03-03", image: "img1" }),
        track({ id: "a2", artistId: "1", artistName: "DJ Phantom", albumId: "5", albumName: "Night Drive", releaseDate: "2024-01-01", image: "img2" }),
        track({ id: "a3", artistId: "1", artistName: "DJ Phantom", albumId: "6", albumName: "Later", releaseDate: "2024-05-05", image: "img3" }),
        track({ id: "s1", artistId: "1", artistName: "DJ Phantom", albumId: "", albumName: "", image: null, imageSmall: "small" }),
      ];

      const groups = groupTracksByAlbum(tracks);
      expect(groups.map((g) => g.album.id)).toEqual(["5", "6", "singles"]);
      // Albums appear oldest-first.
      expect(groups[0].album.releaseDate).toBe("2024-01-01");
      expect(groups[0].album.nbTracks).toBe(2);
      expect(groups[2].album.nbTracks).toBe(1);
      expect(groups[2].album.image).toBe("small");
    });

    it("uses the first available cover for an album group", () => {
      const tracks = [
        track({ id: "a1", artistId: "1", artistName: "DJ Phantom", albumId: "5", albumName: "Night Drive", releaseDate: "2024-01-01", image: null }),
        track({ id: "a2", artistId: "1", artistName: "DJ Phantom", albumId: "5", albumName: "Night Drive", releaseDate: "2024-02-02", imageSmall: "fallback" }),
      ];
      const groups = groupTracksByAlbum(tracks);
      expect(groups[0].album.image).toBe("fallback");
    });
  });

  describe("browse artists & albums", () => {
    beforeEach(() => {
      vi.clearAllMocks();
      mocks.prisma.catalogStatus.upsert.mockResolvedValue(undefined);
      mocks.prisma.cachedTrack.findMany.mockResolvedValue([]);
      (globalThis as { __phonqStatusAt?: number; __phonqDegradedUntil?: number }).__phonqStatusAt = 0;
      (globalThis as { __phonqStatusAt?: number; __phonqDegradedUntil?: number }).__phonqDegradedUntil = 0;
    });

    it("fetchBrowseArtists aggregates phonk artists (live track catalog)", async () => {
      vi.mocked(jamendo.fetchTracks).mockResolvedValue([
        track({ id: "t1", artistId: "9", artistName: "MC Drift", albumId: "5", subgenre: "drift" }),
        track({ id: "t2", artistId: "9", artistName: "MC Drift", albumId: "5", subgenre: "drift" }),
        track({ id: "t3", artistId: "yt:chan", artistName: "YT Channel", subgenre: "drift" }),
      ]);

      const artists = await fetchBrowseArtists(48);
      // YT-sourced artist ids are not browsable; "MC Drift" is merged and ranked.
      expect(artists.map((a) => a.id)).toEqual(["9"]);
      expect(artists[0].nbTracks).toBe(2);
      expect(mocks.prisma.catalogStatus.upsert).toHaveBeenCalled();
    });

    it("fetchBrowseArtists falls back to the static snapshot when live and DB are down", async () => {
      vi.mocked(jamendo.fetchTracks).mockRejectedValue(new Error("down"));
      mocks.prisma.cachedTrack.findMany.mockRejectedValue(new Error("no database"));

      const artists = await fetchBrowseArtists(48);
      const featured = firstClassifiedFeatured();
      expect(artists.length).toBeGreaterThan(0);
      expect(artists.some((a) => a.name === featured.artistName)).toBe(true);
      expect(artists.every((a) => a.id && a.name)).toBe(true);
    });

    it("fetchBrowseAlbums aggregates phonk albums (live track catalog)", async () => {
      vi.mocked(jamendo.fetchTracks).mockResolvedValue([
        track({ id: "t1", artistId: "1", artistName: "DJ Phantom", albumId: "5", albumName: "Night Drive", subgenre: "drift", image: "img" }),
        track({ id: "t2", artistId: "1", artistName: "DJ Phantom", albumId: "5", albumName: "Night Drive", subgenre: "drift" }),
        track({ id: "t3", artistId: "2", artistName: "Other", albumId: "", subgenre: "drift" }),
      ]);

      const albums = await fetchBrowseAlbums(48);
      expect(albums.map((a) => a.id)).toEqual(["5"]);
      expect(albums[0].nbTracks).toBe(2);
      expect(albums[0].artistName).toBe("DJ Phantom");
    });

    it("fetchBrowseAlbums falls back to the static snapshot when live and DB are down", async () => {
      vi.mocked(jamendo.fetchTracks).mockRejectedValue(new Error("down"));
      mocks.prisma.cachedTrack.findMany.mockRejectedValue(new Error("no database"));

      const albums = await fetchBrowseAlbums(48);
      const featured = firstClassifiedFeatured();
      expect(albums.length).toBeGreaterThan(0);
      expect(albums.some((a) => a.id === featured.albumId)).toBe(true);
    });

    it("aggregateArtistsFromTracks dedupes by artist id and counts tracks + albums", () => {
      const artists = aggregateArtistsFromTracks([
        track({ id: "t1", artistId: "9", artistName: "MC Drift", albumId: "5", image: "img" }),
        track({ id: "t2", artistId: "9", artistName: "MC Drift", albumId: "5" }),
        track({ id: "t3", artistId: "9", artistName: "MC Drift", albumId: "6" }),
        track({ id: "t4", artistId: "7", artistName: "Other Mood" }),
      ]);
      expect(artists).toHaveLength(2);
      const drift = artists.find((a) => a.id === "9");
      expect(drift?.nbTracks).toBe(3);
      expect(drift?.nbAlbums).toBe(2);
      expect(drift?.image).toBe("img");
    });

    it("aggregateAlbumsFromTracks dedupes by album id and counts tracks", () => {
      const albums = aggregateAlbumsFromTracks([
        track({ id: "t1", artistId: "1", artistName: "DJ Phantom", albumId: "5", albumName: "Night Drive", releaseDate: "2024-01-01", image: "img" }),
        track({ id: "t2", artistId: "1", artistName: "DJ Phantom", albumId: "5", albumName: "Night Drive" }),
        track({ id: "t3", artistId: "2", artistName: "Other", albumId: "6", albumName: "Later", releaseDate: "2024-05-05" }),
      ]);
      expect(albums).toHaveLength(2);
      const night = albums.find((a) => a.id === "5");
      expect(night?.nbTracks).toBe(2);
      expect(night?.releaseDate).toBe("2024-01-01");
      expect(night?.image).toBe("img");
    });

    it("aggregateAlbumsFromTracks falls back to a placeholder name for unknown albums", () => {
      const albums = aggregateAlbumsFromTracks([track({ id: "t1", artistId: "1", artistName: "DJ Phantom", albumId: "999", albumName: "" })]);
      expect(albums[0]?.name).toBe("Album 999");
    });
  });
});
