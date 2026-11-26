import { consentCookie, hasYouTubeConsent } from "@/lib/youtube-consent";

import { ok } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Read/record explicit acceptance of the Privacy Policy + YouTube disclosures. */
export async function GET(request: Request) {
  return ok({ accepted: hasYouTubeConsent(request) });
}

export async function POST() {
  return new Response(JSON.stringify({ accepted: true }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Set-Cookie": consentCookie(true),
    },
  });
}

export async function DELETE() {
  return new Response(JSON.stringify({ accepted: false }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Set-Cookie": consentCookie(false),
    },
  });
}
