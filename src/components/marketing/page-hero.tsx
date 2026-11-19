import { cn } from "@/lib/utils";

interface PageHeroProps {
  /** Context label kept for assistive technology; not rendered as a visual kicker. */
  eyebrow?: string;
  title: string;
  description?: string;
  children?: React.ReactNode;
  align?: "center" | "left";
  className?: string;
}

export function PageHero({ eyebrow, title, description, children, align = "center", className }: PageHeroProps) {
  const centered = align === "center";
  const accessibleEyebrow =
    eyebrow && !title.toLowerCase().includes(eyebrow.toLowerCase()) ? eyebrow : null;

  return (
    <div
      className={cn(
        "relative overflow-hidden border-b border-border bg-surface px-6 py-16 sm:py-20",
        centered && "text-center",
        className,
      )}
    >
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_80%_at_50%_-20%,color-mix(in_oklch,var(--color-primary)_10%,transparent),transparent)]"
        aria-hidden
      />
      <div className={cn("relative w-full max-w-5xl", centered && "mx-auto")}>
        <h1 className="font-display text-4xl font-bold tracking-tight text-balance sm:text-5xl lg:text-6xl">
          {title}
          {accessibleEyebrow ? <span className="sr-only"> — {accessibleEyebrow}</span> : null}
        </h1>
        {description && (
          <p className={cn("mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground", centered && "mx-auto")}>
            {description}
          </p>
        )}
        {children && <div className={cn("mt-8", centered && "flex flex-wrap justify-center gap-3")}>{children}</div>}
      </div>
    </div>
  );
}
