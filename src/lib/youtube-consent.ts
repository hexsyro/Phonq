export const YOUTUBE_CONSENT_COOKIE = "phonq_youtube_consent";

/** True when the request explicitly carries the YouTube disclosure acceptance. */
export function hasYouTubeConsent(request: Request): boolean {
  const raw = request.headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === YOUTUBE_CONSENT_COOKIE) {
      try {
        return decodeURIComponent(rest.join("=")) === "1";
      } catch {
        return false;
      }
    }
  }
  return false;
}

/** Set-Cookie value for accepting the disclosure (1 year, HttpOnly, SameSite=Lax). */
export function consentCookie(accepted: boolean): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  if (!accepted) {
    return `${YOUTUBE_CONSENT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax; HttpOnly${secure}`;
  }
  return `${YOUTUBE_CONSENT_COOKIE}=1; Path=/; Max-Age=31536000; SameSite=Lax; HttpOnly${secure}`;
}
