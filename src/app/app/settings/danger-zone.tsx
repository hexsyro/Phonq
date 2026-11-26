"use client";

import * as React from "react";

import { signOut } from "next-auth/react";

import { AlertTriangle, MonitorPlay, Trash2 } from "lucide-react";

import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export function DangerZone() {
  const [busy, setBusy] = React.useState(false);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [youtubeBusy, setYoutubeBusy] = React.useState(false);
  const [youtubeError, setYoutubeError] = React.useState<string | null>(null);

  async function deleteData() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/me/delete", { method: "POST" });
      if (!res.ok) {
        setError("Couldn't delete your data. Please try again.");
        setBusy(false);
        return;
      }
      await signOut({ callbackUrl: "/" });
    } catch {
      setError("Couldn't delete your data. Please try again.");
      setBusy(false);
    }
  }

  async function deleteYouTubeData() {
    if (youtubeBusy) return;
    setYoutubeBusy(true);
    setYoutubeError(null);
    try {
      const res = await fetch("/api/me/youtube-data", { method: "DELETE" });
      if (!res.ok) {
        setYoutubeError("Couldn't delete your YouTube data. Please try again.");
        setYoutubeBusy(false);
        return;
      }
      window.location.reload();
    } catch {
      setYoutubeError("Couldn't delete your YouTube data. Please try again.");
      setYoutubeBusy(false);
    }
  }

  return (
    <Card className="border-destructive/30 p-6">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
          <AlertTriangle className="size-5" />
        </span>
        <div>
          <h2 className="font-display text-base font-semibold text-destructive">Danger zone</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Permanently delete all your library data — favorites, playlists and listening history. Your
            Google account and profile are unaffected.
          </p>
        </div>
      </div>

      {confirmOpen ? (
        <div className="animate-fade-up mt-4 rounded-lg border border-destructive/30 bg-destructive/5 p-4">
          <p className="text-sm text-foreground">
            Are you absolutely sure? This deletes everything and signs you out. It cannot be undone.
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button size="sm" variant="destructive" onClick={deleteData} disabled={busy}>
              {busy ? <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : <Trash2 className="size-4" />}
              {busy ? "Deleting…" : "Yes, delete everything"}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setConfirmOpen(false)} disabled={busy}>
              Cancel
            </Button>
          </div>
          {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
        </div>
      ) : (
        <Button size="sm" variant="destructive" className="mt-4" onClick={() => { setError(null); setConfirmOpen(true); }}>
          Delete my data
        </Button>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border-strong pt-4">
        <Button size="sm" variant="outline" onClick={() => void deleteYouTubeData()} disabled={youtubeBusy}>
          <MonitorPlay className="size-4" />
          {youtubeBusy ? "Deleting…" : "Delete YouTube data"}
        </Button>
        <span className="max-w-lg text-xs text-muted-foreground">
          Removes YouTube-sourced history and any cached metadata only you needed. This also withdraws the
          YouTube playback disclosure on this device.
        </span>
      </div>
      {youtubeError && <p className="mt-2 text-sm text-destructive">{youtubeError}</p>}
    </Card>
  );
}
