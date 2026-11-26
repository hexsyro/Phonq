import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  favoriteFind: vi.fn(async () => [] as Array<{ trackId: string }>),
  favoriteDelete: vi.fn(async () => ({ count: 0 })),
  listenFind: vi.fn(async () => [] as Array<{ trackId: string }>),
  listenDelete: vi.fn(async () => ({ count: 0 })),
  playlistFind: vi.fn(async () => [] as Array<{ id: string }>),
  playlistTrackFind: vi.fn(async () => [] as Array<{ trackId: string }>),
  playlistTrackDelete: vi.fn(async () => ({ count: 0 })),
  songDelete: vi.fn(async () => ({})),
  cacheDel: vi.fn(async () => undefined),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    favorite: { findMany: mocks.favoriteFind, deleteMany: mocks.favoriteDelete },
    listen: { findMany: mocks.listenFind, deleteMany: mocks.listenDelete },
    playlist: { findMany: mocks.playlistFind },
    playlistTrack: { findMany: mocks.playlistTrackFind, deleteMany: mocks.playlistTrackDelete },
  },
}));
vi.mock("@/lib/yt-redis", () => ({ default: { cacheDel: mocks.cacheDel } }));
vi.mock("@/lib/youtube-db", () => ({ ytDb: { song: { delete: mocks.songDelete } } }));

import { deleteUserYouTubeData } from "@/lib/youtube-deletion";

describe("deleteUserYouTubeData", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.favoriteFind.mockResolvedValue([]);
    mocks.listenFind.mockResolvedValue([]);
    mocks.playlistFind.mockResolvedValue([]);
    mocks.playlistTrackFind.mockResolvedValue([]);
    mocks.favoriteDelete.mockResolvedValue({ count: 0 });
    mocks.listenDelete.mockResolvedValue({ count: 0 });
    mocks.playlistTrackDelete.mockResolvedValue({ count: 0 });
    mocks.songDelete.mockResolvedValue({});
  });

  it("does nothing when the user has no YouTube track ids", async () => {
    expect(await deleteUserYouTubeData("u1")).toEqual({ userRows: 0, metadataRows: 0 });
    expect(mocks.songDelete).not.toHaveBeenCalled();
  });

  it("deletes user references and unshared metadata", async () => {
    mocks.favoriteFind.mockResolvedValueOnce([{ trackId: "yt:video1" }]);
    mocks.favoriteFind.mockResolvedValueOnce([]);
    mocks.listenFind.mockResolvedValueOnce([{ trackId: "yt:video2" }]);
    mocks.listenFind.mockResolvedValueOnce([]);
    mocks.playlistFind.mockResolvedValueOnce([{ id: "p1" }]);
    mocks.playlistTrackFind.mockResolvedValueOnce([{ trackId: "yt:video2" }]);
    mocks.playlistTrackFind.mockResolvedValueOnce([]);
    mocks.favoriteDelete.mockResolvedValueOnce({ count: 1 });
    mocks.listenDelete.mockResolvedValueOnce({ count: 1 });
    mocks.playlistTrackDelete.mockResolvedValueOnce({ count: 1 });

    expect(await deleteUserYouTubeData("u1")).toEqual({ userRows: 3, metadataRows: 2 });
    expect(mocks.songDelete).toHaveBeenCalledTimes(2);
    expect(mocks.cacheDel).toHaveBeenCalledWith("song:video1");
    expect(mocks.cacheDel).toHaveBeenCalledWith("song:video2");
  });

  it("keeps a cached metadata row another user still references", async () => {
    mocks.listenFind.mockResolvedValueOnce([{ trackId: "yt:shared" }]);
    mocks.listenFind.mockResolvedValueOnce([{ trackId: "yt:shared" }]);
    mocks.listenDelete.mockResolvedValueOnce({ count: 1 });

    expect(await deleteUserYouTubeData("u1")).toEqual({ userRows: 1, metadataRows: 0 });
    expect(mocks.songDelete).not.toHaveBeenCalled();
  });
});
