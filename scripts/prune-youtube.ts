/**
 * Daily prune of the YouTube catalog (`songs`) to keep the 500 MB dedicated DB
 * sustainable and stored API data inside YouTube's 30-day window. Production
 * runs this through `GET /api/cron/prune-youtube`; this script is the manual
 * equivalent.
 *
 *   DELETE FROM songs
 *   WHERE cached_at < now() - interval '30 days'
 *      OR (quality_score < 30
 *          AND (last_played_at IS NULL OR last_played_at < now() - interval '30 days'))
 *
 *   npm run prune:youtube             # dry run (accurate total + examples)
 *   npm run prune:youtube -- --apply  # actually delete
 *
 * `YOUTUBE_DATABASE_URL` is required in production. Local dev/test may fall
 * back to the main app DB.
 */
import "dotenv/config";

import { pruneStaleSongs } from "../src/lib/youtube-db";

const APPLY = process.argv.includes("--apply");
const MIN_QUALITY = Number(process.env.YOUTUBE_PRUNE_MIN_QUALITY ?? 30);
const MAX_AGE_DAYS = Number(process.env.YOUTUBE_PRUNE_MAX_AGE_DAYS ?? 30);

async function main(): Promise<void> {
  if (!APPLY) {
    console.log(
      `[dry-run] would prune songs unrefreshed for ${MAX_AGE_DAYS} days, plus low-quality (<${MIN_QUALITY}) unplayed songs.`,
    );
  }
  const result = await pruneStaleSongs(MIN_QUALITY, MAX_AGE_DAYS, !APPLY);

  if (!APPLY) {
    if (!result || typeof result === "number") {
      console.error("Dry run failed (no count returned).");
      process.exitCode = 1;
      return;
    }
    console.log(`[dry-run] ${result.count} song(s) would be pruned. Examples:`);
    for (const s of result.sample) {
      console.log(`  - ${s.qualityScore}  ${s.videoId}  ${s.title}`);
    }
    console.log("Re-run with --apply to delete them.");
    return;
  }

  if (typeof result !== "number") {
    console.error("Prune failed (no count returned).");
    process.exitCode = 1;
    return;
  }
  console.log(
    `Pruned ${result} stale song(s) (unrefreshed > ${MAX_AGE_DAYS} days or quality < ${MIN_QUALITY} and unplayed).`,
  );
}

await main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
