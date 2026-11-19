import { cn } from "@/lib/utils";

interface SectionHeadingProps {
  /** Context label kept for assistive technology; not rendered as a visual kicker. */
  eyebrow?: string;
  title: string;
  description?: string;
  align?: "center" | "left";
  className?: string;
}

export function SectionHeading({ eyebrow, title, description, align = "center", className }: SectionHeadingProps) {
  const accessibleEyebrow =
    eyebrow && !title.toLowerCase().includes(eyebrow.toLowerCase()) ? eyebrow : null;

  return (
    <div className={cn("max-w-2xl", align === "center" ? "mx-auto text-center" : "", className)}>
      <h2 className="font-display text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
        {title}
        {accessibleEyebrow ? <span className="sr-only"> — {accessibleEyebrow}</span> : null}
      </h2>
      {description && (
        <p className="mt-3 text-base leading-relaxed text-muted-foreground">{description}</p>
      )}
    </div>
  );
}
