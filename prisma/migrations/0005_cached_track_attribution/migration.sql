-- Preserve verifiable CC license/source attribution when a track is served
-- from the offline catalog cache instead of its original provider.
ALTER TABLE "cached_tracks"
    ADD COLUMN "licenseUrl" TEXT,
    ADD COLUMN "sourceUrl" TEXT;
