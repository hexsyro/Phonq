export type ChangelogType = "feature" | "fix" | "breaking" | "improvement";

export interface ChangelogEntry {
  version: string;
  date: string;
  type: ChangelogType;
  title: string;
  description: string;
}

export const changelog: ChangelogEntry[] = [
  {
    version: "1.1.0",
    date: "2026-11-26",
    type: "feature",
    title: "Google-only sign-in, one YouTube key & a contact form",
    description:
      "Phonq is now fully Vercel-native: Google OAuth is the only way to sign in, YouTube genre-gap fill runs on a single YOUTUBE_API_KEY with quota tracking, and playback stays IFrame-only — no self-hosted downloader paths. Replaced the public mailbox with a login-gated Google Form at /company/contact, so support, press, legal and security requests all go through one place. Documented optional Upstash REST caching and a dedicated Neon YouTube database, and added a prune command for stale YouTube cache rows. All public email addresses and mailto links have been removed from the site and docs. All 179 tests pass.",
  },
  {
    version: "1.0.1",
    date: "2026-08-09",
    type: "fix",
    title: "Player stability, CORS-safe streaming & better catalog filtering",
    description:
      "Fixes infinite re-renders in the player bar (#301), routes all audio through a CORS-safe Jamendo stream proxy to eliminate playback errors, enriches sparse search results with cached tags, and expands Portuguese/Brazilian phonk detection so the catalog filter catches more regional tracks. All 59 regression tests pass.",
  },
  {
    version: "1.0.0",
    date: "2026-08-06",
    type: "feature",
    title: "Phonq 1.0 — The full rewrite",
    description:
      "Phonq is rebuilt from the ground up as a modern Next.js platform. Global audio player with live waveform, favorites, playlists, listening history, Google OAuth sign-in, a live 500K+ track catalog from Jamendo, and a complete public website.",
  },
  {
    version: "0.2.0",
    date: "2025-06-21",
    type: "feature",
    title: "Custom audio player & visualization",
    description:
      "The original prototype shipped a hand-rolled HTML5 player with canvas waveform rendering, queue management, playback modes and localStorage-backed stats.",
  },
  {
    version: "0.1.0",
    date: "2025-06-20",
    type: "breaking",
    title: "Project paused & archived",
    description:
      "The legacy static build was archived. Development resumes later as a full rewrite. This page tracks the entire journey.",
  },
];
