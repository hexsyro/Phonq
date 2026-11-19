import { afterEach, describe, expect, it, vi } from "vitest";

import {
  CCMIXTER_ID_PREFIX,
  fetchCcMixterTrackById,
  fetchCcMixterTracks,
  fetchCcMixterTracksByIds,
  normalizeCcMixterUpload,
} from "@/lib/ccmixter";

const ccUpload = {
  upload_id: 69116,
  upload_name: "Shadows in the Noise",
  upload_extra: {
    usertags: "drums,hip_hop,piano,chill,instrumental,lofi,phonk",
    systags: "attribution,audio,mp3",
    bpm: 70,
    nsfw: false,
  },
  upload_tags: ",sample,media,audio,mp3,phonk,lofi,",
  upload_num_scores: 8,
  file_page_url: "https://ccmixter.org/files/SkyeJordan/69116",
  user_name: "SkyeJordan",
  user_real_name: "Skye Jordan",
  license_url: "https://creativecommons.org/licenses/by/4.0/",
  license_name: "Attribution (4.0)",
  upload_date_format: "Fri, Nov 22, 2024 @ 3:42 AM",
  files: [
    {
      file_name: "SkyeJordan_-_Shadows_in_the_Noise.mid",
      file_format_info: { "media-type": "audio", "default-ext": "mid", ps: "2:04" },
      download_url: "https://ccmixter.org/content/SkyeJordan/SkyeJordan_-_Shadows_in_the_Noise.mid",
      file_order: 1,
    },
    {
      file_name: "SkyeJordan_-_Shadows_in_the_Noise.mp3",
      file_format_info: { "media-type": "audio", "default-ext": "mp3", mime_type: "audio/mpeg", ps: "2:17" },
      download_url: "https://ccmixter.org/content/SkyeJordan/SkyeJordan_-_Shadows_in_the_Noise.mp3",
      file_order: 0,
    },
  ],
};

function jsonResponse(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as Response;
}

describe("ccMixter adapter", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("normalizes only verifiable CC uploads with direct MP3 audio", () => {
    const track = normalizeCcMixterUpload(ccUpload);
    expect(track).toMatchObject({
      id: `${CCMIXTER_ID_PREFIX}69116`,
      name: "Shadows in the Noise",
      artistName: "Skye Jordan",
      artistId: "ccm-artist:SkyeJordan",
      duration: 137,
      bpm: 70,
      audioUrl: "https://ccmixter.org/content/SkyeJordan/SkyeJordan_-_Shadows_in_the_Noise.mp3",
      downloadUrl: "https://ccmixter.org/content/SkyeJordan/SkyeJordan_-_Shadows_in_the_Noise.mp3",
      audioDownloadAllowed: true,
      licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
      sourceUrl: "https://ccmixter.org/files/SkyeJordan/69116",
      source: "ccmixter",
      genre: "phonk",
      subgenre: expect.any(String),
    });
    expect(track?.licenseName).toContain("Attribution (4.0)");
    expect(track?.licenseName).toContain("Skye Jordan via ccMixter");
    expect(track?.tags).toContain("ccmixter");
    expect(track?.tags).not.toContain("media");
  });

  it("rejects uploads whose own metadata has no phonk signal", () => {
    // Broad lofi/chill tags must not be force-classified as phonk just because
    // the fallback query asked for phonk-adjacent terms.
    const upload = {
      ...ccUpload,
      upload_id: 700,
      upload_name: "Gentle Rain Loops",
      upload_extra: { ...ccUpload.upload_extra, usertags: "lofi,chill,drums,piano" },
      upload_tags: ",sample,media,audio,mp3,",
    };
    expect(normalizeCcMixterUpload(upload)).toBeNull();
  });

  it("rejects uploads without a Creative Commons license URL", () => {
    expect(normalizeCcMixterUpload({
      ...ccUpload,
      upload_id: 1,
      license_url: "https://ccmixter.org/all-rights-reserved",
    })).toBeNull();
  });

  it("rejects uploads without a directly streamable ccmixter MP3", () => {
    expect(normalizeCcMixterUpload({
      ...ccUpload,
      upload_id: 2,
      files: [ccUpload.files[0]],
    })).toBeNull();
  });

  it("builds a tag query for generic browse and skips non-CC items upstream", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse([
      ccUpload,
      { ...ccUpload, upload_id: 3, license_url: "https://example.com/license" },
    ]));
    vi.stubGlobal("fetch", fetchMock);

    const tracks = await fetchCcMixterTracks({ limit: 5, offset: 2, tags: ["phonk"] });
    expect(tracks).toHaveLength(1);
    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.origin + url.pathname).toBe("https://ccmixter.org/api/query");
    // `f=js` avoids ccHost's oversized X-JSON response header (Node fetch caps
    // headers at 16 KB) while returning the same JSON array in the body.
    expect(url.searchParams.get("f")).toBe("js");
    expect(url.searchParams.get("tags")).toBe("phonk");
    expect(url.searchParams.get("type")).toBe("any");
    expect(url.searchParams.get("limit")).toBe("5");
    expect(url.searchParams.get("offset")).toBe("2");
  });

  it("uses search instead of tags for explicit queries", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse([ccUpload]));
    vi.stubGlobal("fetch", fetchMock);

    await fetchCcMixterTracks({ search: "drift phonk", limit: 3, tags: ["phonk"] });
    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.searchParams.get("search")).toBe("drift phonk");
    expect(url.searchParams.has("tags")).toBe(false);
  });

  it("resolves prefixed ids without sending them to Jamendo", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse([ccUpload]));
    vi.stubGlobal("fetch", fetchMock);

    const tracks = await fetchCcMixterTracksByIds([`${CCMIXTER_ID_PREFIX}69116`]);
    expect(tracks.map((t) => t.id)).toEqual([`${CCMIXTER_ID_PREFIX}69116`]);
    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.searchParams.get("ids")).toBe("69116");
  });

  it("returns null for a missing upload id", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse([]));
    vi.stubGlobal("fetch", fetchMock);
    expect(await fetchCcMixterTrackById(`${CCMIXTER_ID_PREFIX}999999`)).toBeNull();
  });

  it("chunks library id lookups so tracks past the 100th are not dropped", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse([]));
    vi.stubGlobal("fetch", fetchMock);
    const ids = Array.from({ length: 205 }, (_, i) => `${CCMIXTER_ID_PREFIX}${1000 + i}`);

    expect(await fetchCcMixterTracksByIds(ids)).toEqual([]);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const requested = fetchMock.mock.calls.flatMap((call) => {
      const url = new URL(String(call[0]));
      return (url.searchParams.get("ids") ?? "").split(",").filter(Boolean);
    });
    expect(requested).toHaveLength(205);
    expect(new Set(requested).size).toBe(205);
    for (const call of fetchMock.mock.calls) {
      const url = new URL(String(call[0]));
      expect((url.searchParams.get("ids") ?? "").split(",").length).toBeLessThanOrEqual(100);
    }
  });
});
