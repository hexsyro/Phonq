import type { Metadata } from "next";

import Link from "next/link";

import { ArrowRight, AudioLines, Heart, ListMusic, Radio, RefreshCw, Waves } from "lucide-react";

import { fetchFreshDrops, getCatalogStatus } from "@/lib/catalog";

import { site } from "@/content/site";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TrackCard } from "@/components/track/track-card";
import { SectionHeading } from "@/components/marketing/section-heading";

export const metadata: Metadata = {
  title: site.tagline,
};

export const revalidate = 600;

const heroWave = [18, 30, 22, 44, 36, 58, 28, 50, 72, 42, 64, 34, 54, 80, 46, 68, 38, 60, 26, 48, 32, 56, 24, 40, 20];

const valueProps = [
  {
    icon: AudioLines,
    title: "A player you'll love",
    description: "Live waveform visualization, a persistent queue, shuffle and repeat — all free and ad-free.",
    points: ["Live waveform visualizer", "Queue, shuffle and repeat", "Works everywhere"],
  },
  {
    icon: Waves,
    title: "Full-length streaming",
    description: "Not 30-second previews — complete tracks, streamed legally.",
  },
  {
    icon: Radio,
    title: "A live catalog",
    description: "Trending phonk charts, fresh drops and genre radios from Jamendo's 500K+ library.",
  },
  {
    icon: Heart,
    title: "Your library",
    description: "Favorites, playlists and history that sync across devices when you sign in.",
  },
];

export default async function HomePage() {
  let fresh: Awaited<ReturnType<typeof fetchFreshDrops>> | null = null;
  let catalogStatus: Awaited<ReturnType<typeof getCatalogStatus>> | null = null;

  try {
    fresh = await fetchFreshDrops(12);
  } catch {
    fresh = [];
  }
  try {
    catalogStatus = await getCatalogStatus();
  } catch {
    catalogStatus = null;
  }

  const degraded = catalogStatus?.provider !== "live";
  const [leadProp, ...supportingProps] = valueProps;

  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-border/60">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(65%_55%_at_50%_0%,color-mix(in_oklch,var(--color-primary)_12%,transparent),transparent)]"
          aria-hidden
        />
        <div className="relative mx-auto max-w-screen-2xl px-4 py-20 sm:px-6 sm:py-24 lg:py-28">
          <div className="mx-auto max-w-3xl text-center">
            <h1 className="font-display text-5xl font-bold leading-[1.05] tracking-tight text-balance sm:text-6xl lg:text-7xl">
              The free home of phonk
            </h1>
            <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground">
              Stream hundreds of thousands of Creative Commons tracks — in full, forever free. No ads,
              no paywalls, no previews. Just music.
            </p>
            <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
              <Button size="lg" asChild>
                <Link href="/login">
                  Start listening <ArrowRight className="size-4" />
                </Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <Link href="/product/features">Explore features</Link>
              </Button>
            </div>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-medium text-muted-foreground">
              <span>Free.</span>
              <span>Legal.</span>
              <span>Open source.</span>
            </div>
            <div className="mx-auto mt-12 flex h-14 max-w-lg items-center justify-center gap-1.5" aria-hidden>
              {heroWave.map((height, index) => (
                <span
                  key={index}
                  className={cnWave(index)}
                  style={{ height: `${height}%` }}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Stats */}
      <section className="border-b border-border bg-surface">
        <div className="mx-auto grid max-w-screen-2xl grid-cols-2 gap-px bg-border p-px sm:px-6 lg:grid-cols-4">
          {[
            { value: "100%", label: "Free, forever" },
            { value: "500K+", label: "CC-licensed tracks" },
            { value: "0", label: "Ads. Really." },
            { value: "MIT", label: "Open source" },
          ].map((stat) => (
            <div key={stat.label} className="bg-surface px-4 py-8 text-center sm:py-9">
              <p className="font-display text-3xl font-bold text-primary sm:text-4xl">{stat.value}</p>
              <p className="mt-1 text-sm text-muted-foreground">{stat.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Fresh drops */}
      <section className="mx-auto max-w-screen-2xl px-4 py-16 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SectionHeading
            align="left"
            eyebrow="Just landed"
            title="Fresh phonk drops"
            description="The newest tracks added to the catalog. Start a queue and let it ride."
          />
          <Button variant="ghost" asChild>
            <Link href="/login">
              Open the app <ArrowRight className="size-4" />
            </Link>
          </Button>
        </div>

        <div className="mt-8">
          {fresh.length === 0 ? (
            <Card className="p-10 text-center">
              <p className="text-sm text-muted-foreground">
                The catalog is refreshing — check back shortly.
              </p>
            </Card>
          ) : (
            <>
              {degraded && (
                <p className="mb-4 flex items-center justify-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-center text-xs font-medium text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                  <RefreshCw className="size-3.5 shrink-0" />
                  We&apos;re serving a cached catalog while the live feed catches up. Streaming may be
                  limited until it&apos;s back.
                </p>
              )}
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {fresh.map((track) => <TrackCard key={track.id} track={track} />)}
              </div>
            </>
          )}
        </div>
      </section>

      {/* Value props */}
      <section className="mx-auto max-w-screen-2xl px-4 py-16 sm:px-6">
        <SectionHeading
          eyebrow="Why Phonq"
          title="Built for listeners, not for ads"
          description="Every feature exists because it makes listening better. Nothing exists to make money from you."
        />
        <div className="mt-10 overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div className="grid lg:grid-cols-12">
            <article className="border-b border-border bg-primary-soft p-6 sm:p-8 lg:col-span-5 lg:border-b-0 lg:border-r">
              <span className="flex size-11 items-center justify-center rounded-xl bg-surface-raised text-primary-soft-foreground shadow-sm">
                <leadProp.icon className="size-5" />
              </span>
              <h3 className="mt-5 font-display text-2xl font-semibold tracking-tight">{leadProp.title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{leadProp.description}</p>
              <ul className="mt-6 space-y-3 border-t border-border/70 pt-5">
                {leadProp.points?.map((point) => (
                  <li key={point} className="flex items-center gap-2.5 text-sm text-primary-soft-foreground">
                    <span className="size-1.5 rounded-full bg-primary" />
                    {point}
                  </li>
                ))}
              </ul>
              <div className="mt-6 flex h-12 items-end gap-1" aria-hidden>
                {heroWave.slice(0, 22).map((height, index) => (
                  <span
                    key={index}
                    className="flex-1 rounded-full bg-primary/35"
                    style={{ height: `${Math.max(18, height * 0.8)}%` }}
                  />
                ))}
              </div>
            </article>
            <div className="divide-y divide-border lg:col-span-7">
              {supportingProps.map((prop) => (
                <article key={prop.title} className="grid gap-4 p-6 sm:grid-cols-[auto_1fr] sm:items-start sm:p-8">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-muted text-primary">
                    <prop.icon className="size-5" />
                  </span>
                  <div>
                    <h3 className="font-display text-lg font-semibold tracking-tight">{prop.title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{prop.description}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-screen-2xl px-4 pb-20 sm:px-6">
        <div className="relative overflow-hidden rounded-2xl border border-primary/20 bg-primary-soft px-6 py-16 text-center sm:py-20">
          <h2 className="font-display text-3xl font-bold tracking-tight text-balance sm:text-4xl">
            Your next favorite song is waiting
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-muted-foreground">
            Create a free account, build your library, and stream the whole catalog without spending a cent.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Button size="lg" asChild>
              <Link href="/login">
                Save your library <ArrowRight className="size-4" />
              </Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <Link href={site.github} target="_blank" rel="noreferrer">
                <ListMusic className="size-4" /> Star us on GitHub
              </Link>
            </Button>
          </div>
        </div>
      </section>
    </>
  );
}

function cnWave(index: number): string {
  const base = "w-1 rounded-full sm:w-1.5";
  return index % 5 === 0 ? `${base} bg-primary/70` : `${base} bg-primary/35`;
}
