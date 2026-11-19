/**
 * Shared stream-host rules for direct-audio providers.
 *
 * Some Creative Commons hosts block cross-origin audio requests but serve the
 * same file to a server-side fetch with a normal browser header set. Those
 * hosts are routed through our own `/api/audio` range proxy so the player and
 * embed player get a CORS-safe, same-origin URL.
 */

export const STREAM_PROXY_HOSTS = new Set<string>([
  "api.jamendo.com",
  "prod-1.storage.jamendo.com",
  "prod-2.storage.jamendo.com",
  "prod-3.storage.jamendo.com",
  "mp3.jamendo.com",
  "mp3d.jamendo.com",
  "ccmixter.org",
]);

/** Return the same-origin proxy URL for a direct stream when the host needs it. */
export function proxiedDirectAudioUrl(url: string): string {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" && STREAM_PROXY_HOSTS.has(parsed.host)) {
      return `/api/audio?url=${encodeURIComponent(url)}`;
    }
  } catch {
    /* fall through and return the original value */
  }
  return url;
}
