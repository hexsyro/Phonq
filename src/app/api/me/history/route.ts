import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

import { upsertPlayedSong } from "@/lib/youtube-db";

import { badRequest, ok, unauthorized } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Minimal YouTube metadata sent by the player on playback. */
interface YoutubePlaybackMeta {
  videoId?: string;
  title?: string;
  artist?: string;
  durationSec?: number;
  channelId?: string | null;
  channelTitle?: string | null;
}

/**
 * Reports that the signed-in user listened to a track.
 * The player calls this once per track (deduped client-side by track id).
 * We store one row per (user, track), updating progress and timestamps.
 *
 * For YouTube tracks the video is inserted (or has its playback timestamp
 * refreshed) in the `songs` catalog, without treating browser-supplied metadata
 * as an API refresh. `cached_at` therefore still marks the last genuine API
 * refresh and the 30-day retention window stays honest.
 */
export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return unauthorized();

  const body = (await request.json().catch(() => ({}))) as {
    trackId?: string;
    progress?: number;
    completed?: boolean;
    youtube?: YoutubePlaybackMeta;
  };
  if (!body.trackId) return badRequest("trackId is required");

  const progress = Math.max(0, Math.min(1, Number(body.progress) || 0));
  const completed = Boolean(body.completed);

  const existing = await prisma.listen.findFirst({
    where: { userId: session.user.id, trackId: body.trackId },
  });

  if (existing) {
    await prisma.listen.update({
      where: { id: existing.id },
      data: {
        progress: Math.max(existing.progress, progress),
        completed: existing.completed || completed,
        listenedAt: new Date(),
      },
    });
  } else {
    try {
      await prisma.listen.create({
        data: { userId: session.user.id, trackId: body.trackId, progress, completed },
      });
    } catch (err) {
      // Two concurrent plays for the same (user, track) raced past findFirst.
      // The loser of the unique(userId, trackId) constraint retries as an
      // update instead of turning the user's listen into a 500.
      const code = (err as { code?: string } | null)?.code;
      if (code !== "P2002") throw err;
      const winner = await prisma.listen.findFirst({
        where: { userId: session.user.id, trackId: body.trackId },
      });
      if (winner) {
        await prisma.listen.update({
          where: { id: winner.id },
          data: {
            progress: Math.max(winner.progress, progress),
            completed: winner.completed || completed,
            listenedAt: new Date(),
          },
        });
      }
    }
  }

  // Keep played YouTube videos resolvable (see the comment above). The browser
  // payload is untrusted: only accept a valid YouTube id matching the saved
  // track, and mark the row as a playback restore so it can never be promoted
  // into the general discovery pool by a client-supplied title.
  const yt = body.trackId.startsWith("yt:") ? body.youtube : undefined;
  const videoId = yt?.videoId;
  if (videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId) && body.trackId === `yt:${videoId}`) {
    void upsertPlayedSong({
      videoId,
      title: yt?.title ?? `Phonq track ${videoId}`,
      artist: yt?.artist ?? "Unknown Artist",
      channelId: yt?.channelId ?? null,
      channelTitle: yt?.channelTitle ?? yt?.artist ?? null,
      durationSec: Math.max(0, Math.round(Number(yt?.durationSec) || 0)),
      genreTag: null,
      qualityScore: 30,
      embedStatus: true,
      source: "playback",
      lastPlayedAt: new Date(),
    });
  }

  return ok({ recorded: true });
}
