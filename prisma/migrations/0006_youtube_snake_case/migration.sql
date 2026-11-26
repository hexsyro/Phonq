-- Align the YouTube catalog tables with prisma/schema.prisma's @map names.
-- Migration 0003 created camelCase columns, while the schema maps them to
-- snake_case; raw SQL in youtube-db.ts uses the schema names. Renaming keeps
-- existing rows and makes `db:deploy` and raw queries agree.

ALTER TABLE "songs"
    RENAME COLUMN "videoId"      TO "video_id";
ALTER TABLE "songs"
    RENAME COLUMN "channelId"    TO "channel_id";
ALTER TABLE "songs"
    RENAME COLUMN "channelTitle" TO "channel_title";
ALTER TABLE "songs"
    RENAME COLUMN "durationSec"  TO "duration_sec";
ALTER TABLE "songs"
    RENAME COLUMN "genreTag"     TO "genre_tag";
ALTER TABLE "songs"
    RENAME COLUMN "qualityScore" TO "quality_score";
ALTER TABLE "songs"
    RENAME COLUMN "embedStatus"  TO "embed_status";
ALTER TABLE "songs"
    RENAME COLUMN "lastPlayedAt" TO "last_played_at";
ALTER TABLE "songs"
    RENAME COLUMN "cachedAt"     TO "cached_at";

ALTER TABLE "api_call_log"
    RENAME COLUMN "projectId" TO "project_id";
ALTER TABLE "api_call_log"
    RENAME COLUMN "unitCost"  TO "unit_cost";
ALTER TABLE "api_call_log"
    RENAME COLUMN "calledAt"  TO "called_at";
