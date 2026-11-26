import { pruneStaleSongs } from "@/lib/youtube-db";

import { ok, serverError, unauthorized } from "@/lib/api";

export const dynamic = "force-dynamic";

/**
 * Daily retention job for the dedicated YouTube catalog. Vercel Cron calls
 * this with `Authorization: Bearer $CRON_SECRET`; see `vercel.json`. The job is
 * idempotent and uses the same retention rules as `npm run prune:youtube`.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return serverError("CRON_SECRET is not configured");
  }
  const provided = request.headers.get("authorization");
  if (provided !== `Bearer ${secret}`) return unauthorized();

  const result = await pruneStaleSongs(
    Number(process.env.YOUTUBE_PRUNE_MIN_QUALITY ?? 30),
    Number(process.env.YOUTUBE_PRUNE_MAX_AGE_DAYS ?? 30),
    false,
  );
  if (typeof result !== "number") {
    return serverError("YouTube prune failed");
  }
  return ok({ pruned: result });
}
