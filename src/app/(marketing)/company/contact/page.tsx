import type { Metadata } from "next";
import Link from "next/link";

import { MessageSquare, ShieldCheck } from "lucide-react";

import { auth } from "@/lib/auth";

import { PageHero } from "@/components/marketing/page-hero";
import { Card } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Contact",
  description: "Get in touch with the Phonq team through our contact form.",
};

export const dynamic = "force-dynamic";

const GOOGLE_FORM_URL = process.env.NEXT_PUBLIC_GOOGLE_FORM_URL;

export default async function ContactPage() {
  const session = await auth();
  const loginHref = `/login?callbackUrl=${encodeURIComponent("/company/contact")}`;

  return (
    <>
      <PageHero
        eyebrow="Company"
        title="Talk to us"
        description="Questions, feedback, partnerships, press or security reports — we read everything."
      />

      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        {!session?.user ? (
          <Card className="p-8 text-center">
            <div className="mx-auto inline-flex size-12 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <MessageSquare className="size-5" />
            </div>
            <h2 className="mt-4 font-display text-lg font-semibold">Sign in to contact us</h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
              The contact form is available to signed-in Phonq users. Google Forms
              attaches the email address from your Google account, so we can reply
              without asking you to type it twice.
            </p>
            <Link
              href={loginHref}
              className="mt-6 inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <ShieldCheck className="size-4" />
              Sign in with Google
            </Link>
          </Card>
        ) : GOOGLE_FORM_URL ? (
          <>
            <Card className="p-4 sm:p-6">
              <iframe
                src={GOOGLE_FORM_URL}
                title="Phonq contact form"
                className="min-h-[720px] w-full rounded-md border-0"
                loading="lazy"
              >
                Loading the contact form…
              </iframe>
            </Card>
            <p className="mt-4 text-center text-xs text-muted-foreground">
              We review every message. If you leave a way to reach you, we&apos;ll get
              back to you as soon as possible.
            </p>
          </>
        ) : (
          <Card className="p-8 text-center">
            <h2 className="font-display text-lg font-semibold">Contact form unavailable</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              The contact form has not been configured yet. Please try again later.
            </p>
          </Card>
        )}
      </div>
    </>
  );
}
