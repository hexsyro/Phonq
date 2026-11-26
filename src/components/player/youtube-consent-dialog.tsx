"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

interface YouTubeConsentDialogProps {
  onCancel: () => void;
  onAccept: () => Promise<void>;
}

/**
 * Explicit opt-in shown before the first YouTube-sourced playback. Acceptance
 * sets an HttpOnly cookie that the YouTube API routes also check.
 */
export function YouTubeConsentDialog({ onCancel, onAccept }: YouTubeConsentDialogProps) {
  // The parent mounts this component only while the dialog is open, so these
  // states always start fresh — no effect-driven reset is needed.
  const [checked, setChecked] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function accept() {
    if (!checked || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onAccept();
    } catch {
      setError("Couldn't save your choice. Please try again.");
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => (!next && !busy ? onCancel() : undefined)} title="YouTube playback disclosure">
      <div className="space-y-4 text-sm text-muted-foreground">
        <p>
          Some phonk tracks aren&apos;t available through our licensed catalog. Those tracks play in YouTube&apos;s
          official player — Phonq never copies or hosts their audio.
        </p>
        <p>
          We use the YouTube Data API only for public video metadata (titles, channels, durations and thumbnails),
          and keep it cached for at most 30 days. Read our{" "}
          <a href="/legal/privacy" target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2">
            Privacy Policy
          </a>{" "}
          and{" "}
          <a href="/legal/terms" target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2">
            Terms of Service
          </a>
          . YouTube&apos;s own{" "}
          <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2">
            Terms of Service
          </a>{" "}
          also apply.
        </p>
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border-strong bg-background/40 p-3 text-foreground">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
            disabled={busy}
            className="mt-0.5 size-4 accent-primary"
          />
          <span>I have read and accept the Privacy Policy and the YouTube disclosure above.</span>
        </label>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void accept()} disabled={!checked || busy}>
            {busy ? "Saving…" : "Accept & play"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
