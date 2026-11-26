import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deleteUserYouTubeData } from "@/lib/youtube-deletion";

import { ok, unauthorized } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function POST() {
  const session = await auth();
  if (!session?.user?.id) return unauthorized();

  // Remove YouTube-derived history and unshared cache rows first, while the
  // user's library rows still exist for reference counting.
  try {
    await deleteUserYouTubeData(session.user.id);
  } catch (err) {
    console.error(`[delete-account] YouTube data cleanup: ${err instanceof Error ? err.message : err}`);
  }

  await prisma.$transaction([
    prisma.favorite.deleteMany({ where: { userId: session.user.id } }),
    prisma.listen.deleteMany({ where: { userId: session.user.id } }),
    prisma.playlist.deleteMany({ where: { userId: session.user.id } }),
  ]);

  return ok({ deleted: true });
}
