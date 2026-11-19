"use client";

import * as React from "react";

import { useRouter } from "next/navigation";

import { Search, X } from "lucide-react";

import { ThemeToggle } from "@/components/layout/theme-toggle";
import { UserMenu } from "@/components/layout/user-menu";
import { cn } from "@/lib/utils";

interface AppHeaderProps {
  name?: string | null;
  email?: string | null;
  image?: string | null;
}

export function AppHeader({ name, email, image }: AppHeaderProps) {
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [scrolled, setScrolled] = React.useState(false);

  React.useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 80);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const q = query.trim();
    router.push(q ? `/app/search?q=${encodeURIComponent(q)}` : "/app/search");
  }

  return (
    <header className={cn("sticky top-0 z-20 flex h-16 items-center gap-3 border-b px-4 transition-colors duration-300 sm:px-6", scrolled ? "border-border bg-background/95" : "border-border/60 bg-background") }>
      <form onSubmit={handleSubmit} className="relative w-full max-w-md" role="search">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search songs, artists, albums…"
          aria-label="Search songs, artists, albums"
          className="h-10 w-full rounded-lg border border-input bg-surface pl-9 pr-9 text-sm outline-none transition-[border-color,box-shadow,background-color] placeholder:text-muted-foreground/90 focus-visible:border-primary focus-visible:bg-surface-raised focus-visible:ring-4 focus-visible:ring-ring/20"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Clear search"
            className="absolute right-2.5 top-1/2 flex size-5 -translate-y-1/2 items-center justify-center rounded-full bg-muted text-muted-foreground transition-colors hover:bg-border hover:text-foreground"
          >
            <X className="size-3" />
          </button>
        )}
      </form>
      <div className="ml-auto flex items-center gap-1">
        <ThemeToggle />
        <UserMenu name={name} email={email} image={image} />
      </div>
    </header>
  );
}
