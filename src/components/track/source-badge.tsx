import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Track } from "@/lib/jamendo";

/** Visible provenance label required by YouTube's branding/disclosure rules. */
export function SourceBadge({ track, className }: { track: Track; className?: string }) {
  if (track.source !== "youtube") return null;
  return (
    <Badge
      variant="outline"
      className={cn("border-red-500/40 bg-red-500/10 text-red-400", className)}
      title="Plays through the official YouTube player"
    >
      YouTube
    </Badge>
  );
}
