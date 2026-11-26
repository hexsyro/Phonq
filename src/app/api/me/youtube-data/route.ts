import { auth } from "@/lib/auth";
import { deleteUserYouTubeData } from "@/lib/youtube-deletion";
import { consentCookie } from "@/lib/youtube-consent";

import { unauthorized } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Delete YouTube-derived history and any cache rows that are no longer shared. */
export async function DELETE() {
  const session = await auth();
  if (!session?.user?.id) return unauthorized();

  const deleted = await deleteUserYouTubeData(session.user.id);
  return new Response(JSON.stringify({ deleted: true, ...deleted }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Set-Cookie": consentCookie(false),
    },
  });
}
