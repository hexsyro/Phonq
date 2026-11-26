"use client";

import * as React from "react";

import Image from "next/image";

import {
  Download,
  Heart,
  ListMusic,
  ListPlus,
  MoreHorizontal,
  Music2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";

import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";

import { usePlayer } from "@/components/player/player-context";
import { QueuePanel } from "@/components/player/queue-panel";
import { Waveform } from "@/components/player/waveform";
import { AddToPlaylistButton } from "@/components/track/add-to-playlist";
import { LikeButton } from "@/components/track/like-button";
import { ShareModal } from "@/components/track/share-modal";
import { SourceBadge } from "@/components/track/source-badge";
import { useDropdownMenu, DropdownMenu } from "@/components/ui/dropdown-menu";
import { Slider } from "@/components/ui/slider";
import { cn, canDownloadTrack, formatDuration, trackDownloadHref } from "@/lib/utils";
import type { Track } from "@/lib/jamendo";

function PlayPauseIcon({ playing, loading }: { playing: boolean; loading?: boolean }) {
  return (
    <div className="relative flex size-5 items-center justify-center">
      <Play
        className={cn(
          "absolute size-5 transition-all duration-200",
          playing ? "translate-x-1 opacity-0" : "translate-x-0 opacity-100",
        )}
      />
      <Pause
        className={cn(
          "absolute size-5 transition-all duration-200",
          playing ? "translate-x-0 opacity-100" : "-translate-x-1 opacity-0",
        )}
      />
      {loading ? <span className="absolute inset-0 flex items-center justify-center">
        <span className="size-3 rounded-full border-2 border-current border-t-transparent animate-spin" />
      </span> : null}
    </div>
  );
}

export function PlayerBar() {
  const {
    currentTrack,
    isPlaying,
    isLoading,
    currentTime,
    duration,
    volume,
    muted,
    shuffle,
    repeat,
    queueOpen,
    queue,
    favoriteIds,
    setFavorite,
    togglePlay,
    next,
    previous,
    seek,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    setQueueOpen,
  } = usePlayer();

  const iconClass = "rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:bg-muted focus-visible:text-foreground";
  const [currentTrackId, setCurrentTrackId] = React.useState(currentTrack?.id ?? null);
  const [scrubValue, setScrubValue] = React.useState(currentTime);
  const [isScrubbing, setIsScrubbing] = React.useState(false);
  const [releasePulse, setReleasePulse] = React.useState(false);
  const [activeTrack, setActiveTrack] = React.useState<Track | null>(currentTrack ?? null);
  const [incomingTrack, setIncomingTrack] = React.useState<Track | null>(null);
  const [isCrossfading, setIsCrossfading] = React.useState(false);
  const [shareOpen, setShareOpen] = React.useState(false);

  if ((currentTrack?.id ?? null) !== currentTrackId) {
    setCurrentTrackId(currentTrack?.id ?? null);
    setScrubValue(0);
    setIsScrubbing(false);
  }

  React.useEffect(() => {
    const root = document.documentElement;
    if (currentTrack) {
      root.dataset.player = "active";
    } else {
      delete root.dataset.player;
    }
    return () => {
      delete root.dataset.player;
    };
  }, [currentTrack]);

  const barRef = React.useRef<HTMLDivElement>(null);
  const volumeRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const root = document.documentElement;
    const bar = barRef.current;
    if (!bar || !currentTrack) {
      root.style.removeProperty("--player-offset");
      return;
    }

    const update = () => {
      root.style.setProperty("--player-offset", `${Math.ceil(bar.getBoundingClientRect().height)}px`);
    };
    update();

    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(bar);
    window.addEventListener("resize", update);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", update);
      root.style.removeProperty("--player-offset");
    };
  }, [currentTrack]);

  React.useEffect(() => {
    const el = volumeRef.current;
    if (!el) return;
    function onWheel(e: WheelEvent) {
      e.preventDefault();
      const delta = -e.deltaY;
      if (Math.abs(delta) < 10) return;
      setVolume(Math.max(0, Math.min(1, volume + delta / 1000)));
    }
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [volume, setVolume]);

  React.useEffect(() => {
    if (!currentTrack) return;
    if (!activeTrack) {
      const id = window.setTimeout(() => setActiveTrack(currentTrack), 0);
      return () => window.clearTimeout(id);
    }
    if (activeTrack.id === currentTrack.id) return;
    const transitionId = window.setTimeout(() => {
      setIncomingTrack(currentTrack);
      setIsCrossfading(true);
    }, 0);
    const id = window.setTimeout(() => {
      setActiveTrack(currentTrack);
      setIncomingTrack(null);
      setIsCrossfading(false);
    }, 160);
    return () => {
      window.clearTimeout(transitionId);
      window.clearTimeout(id);
    };
  }, [activeTrack, currentTrack]);

  const displayValue = isScrubbing ? scrubValue : currentTime;
  const progressPercent = duration > 0 ? Math.max(0, Math.min(100, (displayValue / duration) * 100)) : 0;
  const previewTime = isScrubbing ? scrubValue : currentTime;

  /** Arrow-key seeking for the (controlled) range inputs: prevent the native
   * step and seek ±5s ourselves so the thumb doesn't snap back to `currentTime`. */
  function handleSeekKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      event.preventDefault();
      seek(Math.max(0, displayValue - 5));
    } else if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      event.preventDefault();
      seek(Math.min(duration || 0, displayValue + 5));
    }
  }

  if (!currentTrack) return null;

  return (
    <div
      ref={barRef}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border-strong bg-background transition-all duration-300 animate-slide-up pb-[max(env(safe-area-inset-bottom),0.375rem)]"
    >
      <div className="px-3 pt-1.5 sm:px-6">
        <Waveform className="h-8 sm:h-9 rounded-lg opacity-60" />
      </div>

      <div className="flex items-center gap-2 px-3 pt-2 sm:hidden">
        <span className="min-w-0 truncate text-xs font-medium">{currentTrack.name}</span>
        <span className="text-muted-foreground" aria-hidden>·</span>
        <span className="min-w-0 truncate text-xs text-muted-foreground">{currentTrack.artistName}</span>
      </div>

      <div className="flex items-center gap-2 px-3 pb-1.5 pt-1 sm:hidden">
        <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{formatDuration(displayValue)}</span>
        <Slider
          value={Math.min(displayValue, duration || 1)}
          max={duration || 1}
          step={1}
          onValueChange={setScrubValue}
          onPointerDown={() => {
            setIsScrubbing(true);
            setReleasePulse(false);
          }}
          onPointerUp={() => {
            setIsScrubbing(false);
            seek(scrubValue);
          }}
          onKeyDown={handleSeekKeyDown}
          aria-label="Seek"
          className="flex-1"
        />
        <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{formatDuration(duration)}</span>
      </div>

      <div className="mx-auto flex h-16 max-w-screen-2xl items-center gap-3 px-3 sm:gap-4 sm:px-6">
        {/* Left: now playing */}
        <div className="flex w-[30%] min-w-0 items-center gap-3">
          <div className="relative aspect-square size-11 shrink-0 overflow-hidden rounded-md bg-muted ring-1 ring-border">
            <div className={cn("absolute inset-0 transition-opacity duration-150", isCrossfading ? "opacity-0" : "opacity-100")}>
              {activeTrack?.image ? (
                <Image src={activeTrack.image} alt="" fill sizes="44px" className="object-cover" unoptimized={false} />
              ) : (
                <span className="flex size-full items-center justify-center">
                  <Music2 className="size-5 text-muted-foreground" />
                </span>
              )}
            </div>
            {incomingTrack ? (
              <div className={cn("absolute inset-0 transition-opacity duration-150", isCrossfading ? "opacity-100" : "opacity-0")}>
                {incomingTrack.image ? (
                  <Image src={incomingTrack.image} alt="" fill sizes="44px" className="object-cover" unoptimized={false} />
                ) : (
                  <span className="flex size-full items-center justify-center">
                    <Music2 className="size-5 text-muted-foreground" />
                  </span>
                )}
              </div>
            ) : null}
          </div>
          <div className="hidden min-w-0 sm:block">
            <div className="relative h-5 overflow-hidden">
              <p className={cn("truncate text-sm font-medium leading-tight transition-all duration-150", isCrossfading ? "translate-y-2 opacity-0" : "translate-y-0 opacity-100")}>{activeTrack?.name ?? currentTrack.name}</p>
              {incomingTrack ? <p className="absolute inset-0 truncate text-sm font-medium leading-tight transition-all duration-150 translate-y-0 opacity-100">{incomingTrack.name}</p> : null}
            </div>
            <div className="relative h-4 overflow-hidden">
              <p className={cn("truncate text-xs text-muted-foreground transition-all duration-150", isCrossfading ? "translate-y-2 opacity-0" : "translate-y-0 opacity-100")}>{activeTrack?.artistName ?? currentTrack.artistName}</p>
              {incomingTrack ? <p className="absolute inset-0 truncate text-xs text-muted-foreground transition-all duration-150 translate-y-0 opacity-100">{incomingTrack.artistName}</p> : null}
            </div>
            <SourceBadge track={currentTrack} className="mt-0.5" />
          </div>
          {/* Desktop: inline action buttons */}
          <div className="hidden items-center gap-1 sm:flex">
            <LikeButton
              trackId={currentTrack.id}
              initialLiked={favoriteIds.has(currentTrack.id)}
              onLikedChange={(liked) => setFavorite(currentTrack.id, liked)}
              className="shrink-0"
            />
            <AddToPlaylistButton trackId={currentTrack.id} />
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="inline-flex items-center justify-center rounded-full p-1.5 text-muted-foreground transition-colors hover:text-foreground"
              aria-label="Share"
            >
              <Share2 className="size-4" />
            </button>
            {canDownloadTrack(currentTrack) && (
              <a
                href={trackDownloadHref(currentTrack) ?? "#"}
                target={currentTrack.source === "youtube" ? undefined : "_blank"}
                rel={currentTrack.source === "youtube" ? undefined : "noreferrer"}
                download
                className="inline-flex items-center justify-center rounded-full p-1.5 text-muted-foreground transition-colors hover:text-foreground"
                aria-label={`Download ${currentTrack.name}`}
                title={currentTrack.source === "youtube" ? "Download (YouTube)" : "Download (CC license)"}
              >
                <Download className="size-4" />
              </a>
            )}
          </div>
        </div>

        {/* Center: controls + progress */}
        <div className="flex flex-1 flex-col items-center justify-center gap-1.5">
          <div className="flex items-center gap-1.5 sm:gap-3">
            <button
              type="button"
              onClick={toggleShuffle}
              className={cn(iconClass, shuffle && "text-primary hover:text-primary", "active:scale-95")}
              aria-label="Shuffle"
            >
              <Shuffle className="size-4" />
            </button>
            <button type="button" onClick={previous} className={cn(iconClass, "active:scale-95")} aria-label="Previous">
              <SkipBack className="size-5" />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              className="flex size-10 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md shadow-primary/25 transition-transform hover:scale-105 active:scale-95 focus-visible:ring-4 focus-visible:ring-ring/25"
              aria-label={isPlaying ? "Pause" : "Play"}
            >
              <PlayPauseIcon playing={isPlaying} loading={isLoading} />
            </button>
            <button type="button" onClick={next} className={cn(iconClass, "active:scale-95")} aria-label="Next">
              <SkipForward className="size-5" />
            </button>
            <button
              type="button"
              onClick={cycleRepeat}
              className={cn(iconClass, repeat !== "off" && "text-primary hover:text-primary", "active:scale-95")}
              aria-label="Repeat"
            >
              {repeat === "one" ? <Repeat1 className="size-4" /> : <Repeat className="size-4" />}
            </button>
          </div>
          <div className="hidden w-full max-w-xl items-center gap-2 sm:flex">
            <span className="w-9 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
              {formatDuration(currentTime)}
            </span>
            <div className="relative flex-1">
              <Slider
                value={Math.min(displayValue, duration || 1)}
                max={duration || 1}
                step={1}
                onValueChange={(value) => {
                  setScrubValue(value);
                }}
                onPointerDown={() => {
                  setIsScrubbing(true);
                  setReleasePulse(false);
                }}
                onPointerUp={() => {
                  setIsScrubbing(false);
                  seek(scrubValue);
                  setReleasePulse(true);
                  window.setTimeout(() => setReleasePulse(false), 220);
                }}
                onKeyDown={handleSeekKeyDown}
                aria-label="Seek"
                className="flex-1"
              />
              {isScrubbing ? (
                <span
                  className={cn("pointer-events-none absolute -top-8 rounded-full border border-border-strong bg-popover px-2 py-1 text-[11px] font-medium text-foreground shadow-lg", releasePulse && "animate-burst")}
                  style={{ left: `${Math.max(0, Math.min(100, progressPercent))}%`, transform: "translateX(-50%)" }}
                >
                  {formatDuration(previewTime)}
                </span>
              ) : null}
            </div>
            <span className="w-9 shrink-0 text-xs tabular-nums text-muted-foreground">{formatDuration(duration)}</span>
          </div>
        </div>

        {/* Right: volume + actions + queue */}
        <div className="flex w-[30%] items-center justify-end gap-1.5 sm:gap-3">
          <div
            ref={volumeRef}
            className="hidden items-center gap-2 md:flex"
            aria-label="Volume control (scroll to adjust)"
            title="Scroll over the speaker icon to change volume"
          >
            <button type="button" onClick={toggleMute} className={cn(iconClass, "active:scale-95")} aria-label="Mute">
              {muted || volume === 0 ? (
                <VolumeX className="size-5" />
              ) : volume < 0.5 ? (
                <Volume1 className="size-5" />
              ) : (
                <Volume2 className="size-5" />
              )}
            </button>
            <div className="relative w-24">
              <Slider value={muted ? 0 : volume} max={1} step={0.01} onValueChange={setVolume} aria-label="Volume" className="w-24" />
              <div className="mt-2 flex items-center justify-between text-[10px] tabular-nums text-muted-foreground">
                {[0, 0.25, 0.5, 0.75, 1].map((tick) => (
                  <span key={tick} className="inline-flex flex-col items-center gap-1">
                    <span className="h-1.5 w-px rounded-full bg-muted-foreground/40" />
                    <span>{tick === 1 ? "100%" : tick === 0 ? "0" : `${Math.round(tick * 100)}%`}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Mobile: heart + drop-up menu with playlist/share/download */}
          <div className="flex items-center gap-0.5 sm:hidden">
            <LikeButton
              trackId={currentTrack.id}
              initialLiked={favoriteIds.has(currentTrack.id)}
              onLikedChange={(liked) => setFavorite(currentTrack.id, liked)}
              className="shrink-0"
            />
            <DropdownMenu
              align="end"
              trigger={
                <span className={cn(iconClass, "rounded-md p-1.5 active:scale-95")}>
                  <MoreHorizontal className="size-5" />
                </span>
              }
            >
              <MobileMenuItems currentTrack={currentTrack} setFavorite={setFavorite} favoriteIds={favoriteIds} setShareOpen={setShareOpen} />
            </DropdownMenu>
          </div>

          <button
            type="button"
            onClick={() => setQueueOpen(true)}
            className={cn("relative flex items-center gap-1.5 rounded-md p-1.5 transition-colors active:scale-95", iconClass, queueOpen && "text-primary")}
            aria-label="Open queue"
          >
            <ListMusic className="size-5" />
            <span className="hidden text-xs tabular-nums lg:inline">{queue.length}</span>
          </button>
        </div>

      </div>

      <ShareModal
        open={shareOpen}
        onOpenChange={setShareOpen}
        url={`/track/${currentTrack.id}`}
        title={`${currentTrack.name} — ${currentTrack.artistName}`}
        image={currentTrack.image}
      />

      <QueuePanel />
    </div>
  );
}

/** Mobile player-bar heart that actually persists (unlike a purely local
 * `setFavorite`, which would lose the like on reload). */
function MobileLikeMenuItem({
  trackId,
  liked,
  onLikedChange,
}: {
  trackId: string;
  liked: boolean;
  onLikedChange: (liked: boolean) => void;
}) {
  const { status } = useSession();
  const router = useRouter();
  const [pending, setPending] = React.useState(false);

  async function handleClick() {
    if (status !== "authenticated") {
      router.push(`/login?callbackUrl=${encodeURIComponent(window.location.pathname)}`);
      return;
    }
    if (pending) return;
    const next = !liked;
    setPending(true);
    try {
      const res = await fetch("/api/me/favorites", {
        method: next ? "POST" : "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trackId }),
      });
      if (res.ok) {
        onLikedChange(next);
        router.refresh();
      }
    } catch {
      /* keep previous state */
    } finally {
      setPending(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={pending}
      className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors hover:bg-muted disabled:opacity-60"
    >
      <Heart className={cn("size-4", liked && "fill-primary text-primary")} />
      {liked ? "Remove from favorites" : "Add to favorites"}
    </button>
  );
}

function MobileMenuItems({
  currentTrack,
  setFavorite,
  favoriteIds,
  setShareOpen,
}: {
  currentTrack: Track;
  setFavorite: (id: string, liked: boolean) => void;
  favoriteIds: Set<string>;
  setShareOpen: (open: boolean) => void;
}) {
  const menu = useDropdownMenu();

  return (
    <div className="max-h-64 overflow-y-auto p-1">
      <MobileLikeMenuItem
        trackId={currentTrack.id}
        liked={favoriteIds.has(currentTrack.id)}
        onLikedChange={(liked) => {
          setFavorite(currentTrack.id, liked);
          menu?.close();
        }}
      />
      <AddToPlaylistDropdownItem trackId={currentTrack.id} onAdded={() => menu?.close()} />
      <button
        type="button"
        onClick={() => {
          setShareOpen(true);
          menu?.close();
        }}
        className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors hover:bg-muted"
      >
        <Share2 className="size-4" />
        Share
      </button>
      {canDownloadTrack(currentTrack) ? (
        <a
          href={trackDownloadHref(currentTrack) ?? "#"}
          target={currentTrack.source === "youtube" ? undefined : "_blank"}
          rel={currentTrack.source === "youtube" ? undefined : "noreferrer"}
          download
          onClick={() => menu?.close()}
          className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors hover:bg-muted"
        >
          <Download className="size-4" />
          Download
        </a>
      ) : null}
    </div>
  );
}

function AddToPlaylistDropdownItem({ trackId, onAdded }: { trackId: string; onAdded?: () => void }) {
  const { status } = useSession();
  const router = useRouter();
  const [playlists, setPlaylists] = React.useState<Array<{ id: string; name: string }>>([]);
  const [loaded, setLoaded] = React.useState(false);
  const [submenu, setSubmenu] = React.useState(false);

  async function loadPlaylists() {
    if (loaded) return;
    try {
      const res = await fetch("/api/me/playlists");
      if (res.ok) {
        const data = await res.json();
        setPlaylists(data.playlists ?? []);
        setLoaded(true);
      }
    } catch { /* ignore */ }
  }

  async function addToPlaylist(playlistId: string) {
    try {
      const res = await fetch(`/api/me/playlists/${playlistId}/tracks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trackId }),
      });
      if (res.ok) {
        setSubmenu(false);
        onAdded?.();
        router.refresh();
      }
    } catch { /* ignore */ }
  }

  function handleClick() {
    if (status !== "authenticated") {
      router.push("/login");
      return;
    }
    void loadPlaylists();
    setSubmenu(true);
  }

  if (!submenu) {
    return (
      <button
        type="button"
        onClick={handleClick}
        className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors hover:bg-muted"
      >
        <ListPlus className="size-4" />
        Add to playlist
      </button>
    );
  }

  return (
    <div className="rounded-md bg-muted/50 p-1">
      <button
        type="button"
        onClick={() => setSubmenu(false)}
        className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
      >
        ← Back
      </button>
      {playlists.length > 0 ? (
        playlists.map((pl) => (
          <button
            key={pl.id}
            type="button"
            onClick={() => addToPlaylist(pl.id)}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm transition-colors hover:bg-background"
          >
            <span className="truncate">{pl.name}</span>
          </button>
        ))
      ) : (
        <p className="px-2.5 py-2 text-xs text-muted-foreground">{loaded ? "No playlists yet" : "Loading…"}</p>
      )}
    </div>
  );
}
