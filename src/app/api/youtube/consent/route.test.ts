import { describe, expect, it } from "vitest";

import { DELETE, GET, POST } from "@/app/api/youtube/consent/route";
import { YOUTUBE_CONSENT_COOKIE } from "@/lib/youtube-consent";

describe("/api/youtube/consent", () => {
  it("reports acceptance from the cookie", async () => {
    const missing = await GET(new Request("http://localhost/api/youtube/consent"));
    expect(await missing.json()).toEqual({ accepted: false });

    const accepted = await GET(
      new Request("http://localhost/api/youtube/consent", {
        headers: { Cookie: `${YOUTUBE_CONSENT_COOKIE}=1` },
      }),
    );
    expect(await accepted.json()).toEqual({ accepted: true });
  });

  it("sets and clears an HttpOnly consent cookie", async () => {
    const post = await POST();
    const setCookie = post.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${YOUTUBE_CONSENT_COOKIE}=1`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");

    const del = await DELETE();
    expect(del.headers.get("set-cookie") ?? "").toContain("Max-Age=0");
  });
});
