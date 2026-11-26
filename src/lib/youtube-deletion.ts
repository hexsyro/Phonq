import "server-only";

import { prisma } from "@/lib/prisma";
import ytRedis from "@/lib/yt-redis";
import { ytDb } from "@/lib/youtube-db";

export interface YouTubeDeletionResult {
  /** User-owned rows removed (favorites, listens, playlist entries). */
  userRows: number;
  /** Cached YouTube metadata rows removed after the last reference disappeared. */
  metadataRows: number;
}

function videoIdsFromTrackIds(trackIds: string[]): string[] {
  return [...new Set(trackIds.filter((id) => id.startsWith("yt:")).map((id) => id.slice(3)))];
}

/**
 * Delete all YouTube-derived data tied to one user.
 *
 * Account data uses `yt:<videoId>` track ids. Global `songs` rows are shared
 * caches, so a row is removed only when no other user still references it. The
 * Redis `song:` entry is evicted with it; live search/negative entries expire on
 * their own TTLs and contain no per-user data.
 */
export async function deleteUserYouTubeData(userId: string): Promise<YouTubeDeletionResult> {
  const [favorites, listens, playlists] = await Promise.all([
    prisma.favorite.findMany({ where: { userId }, select: { trackId: true } }),
    prisma.listen.findMany({ where: { userId }, select: { trackId: true } }),
    prisma.playlist.findMany({ where: { userId }, select: { id: true } }),
  ]);

  const playlistIds = playlists.map((p) => p.id);
  const playlistTracks = playlistIds.length
    ? await prisma.playlistTrack.findMany({
        where: { playlistId: { in: playlistIds } },
        select: { trackId: true },
      })
    : [];

  const videoIds = videoIdsFromTrackIds([
    ...favorites.map((f) => f.trackId),
    ...listens.map((l) => l.trackId),
    ...playlistTracks.map((t) => t.trackId),
  ]);
  if (videoIds.length === 0) return { userRows: 0, metadataRows: 0 };

  const ytTrackIds = videoIds.map((id) => `yt:${id}`);
  const [deletedFavorites, deletedListens, deletedPlaylistTracks] = await Promise.all([
    prisma.favorite.deleteMany({ where: { userId, trackId: { in: ytTrackIds } } }),
    prisma.listen.deleteMany({ where: { userId, trackId: { in: ytTrackIds } } }),
    playlistIds.length
      ? prisma.playlistTrack.deleteMany({
          where: { playlistId: { in: playlistIds }, trackId: { in: ytTrackIds } },
        })
      : Promise.resolve({ count: 0 }),
  ]);

  // Do not delete a shared cache row while another user's library still needs it.
  const [remainingFavorites, remainingListens, remainingPlaylistTracks] = await Promise.all([
    prisma.favorite.findMany({ where: { trackId: { in: ytTrackIds } }, select: { trackId: true } }),
    prisma.listen.findMany({ where: { trackId: { in: ytTrackIds } }, select: { trackId: true } }),
    prisma.playlistTrack.findMany({ where: { trackId: { in: ytTrackIds } }, select: { trackId: true } }),
  ]);
  const stillReferenced = new Set(
    [...remainingFavorites, ...remainingListens, ...remainingPlaylistTracks].map((row) => row.trackId),
  );

  let metadataRows = 0;
  for (const videoId of videoIds) {
    if (stillReferenced.has(`yt:${videoId}`)) continue;
    try {
      await ytDb.song.delete({ where: { videoId } });
      metadataRows += 1;
    } catch {
      // Already pruned or not in the catalog — nothing left to delete.
    }
    await ytRedis.cacheDel(`song:${videoId}`);
  }

  return {
    userRows: deletedFavorites.count + deletedListens.count + deletedPlaylistTracks.count,
    metadataRows,
  };
}
