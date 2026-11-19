"use client";

import * as React from "react";
import { createPortal } from "react-dom";

import { X } from "lucide-react";

import { cn } from "@/lib/utils";

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

export function Dialog({ open, onOpenChange, title, description, children, className }: DialogProps) {
  const titleId = React.useId();
  const descriptionId = React.useId();
  const panelRef = React.useRef<HTMLDivElement>(null);
  const onOpenChangeRef = React.useRef(onOpenChange);
  const lastFocusedRef = React.useRef<HTMLElement | null>(null);
  const [closing, setClosing] = React.useState(false);
  const [mounted, setMounted] = React.useState(open);
  const [portalTarget] = React.useState<HTMLElement | null>(() =>
    typeof document === "undefined" ? null : document.body,
  );

  React.useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  }, [onOpenChange]);

  React.useEffect(() => {
    if (open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- mount guard for open/close animation
      setMounted(true);
      setClosing(false);
      lastFocusedRef.current = document.activeElement as HTMLElement | null;
    }
  }, [open]);

  React.useEffect(() => {
    if (!mounted || !open || closing) return;
    // The portal subtree doesn't exist in the effect that flips `mounted`, so
    // move focus here — after the dialog has actually been committed.
    panelRef.current?.focus();
  }, [mounted, open, closing]);

  React.useEffect(() => {
    if (!open && mounted) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- trigger close animation
      setClosing(true);
      const id = window.setTimeout(() => {
        setMounted(false);
        setClosing(false);
      }, 200);
      return () => window.clearTimeout(id);
    }
  }, [open, mounted]);

  React.useEffect(() => {
    if (!mounted) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onOpenChangeRef.current(false);
        return;
      }
      if (event.key !== "Tab") return;

      const root = panelRef.current;
      if (!root) return;
      const focusable = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey) {
        if (active === first || !root.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !root.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
      lastFocusedRef.current?.focus?.();
    };
  }, [mounted]);

  if (!mounted || !portalTarget) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
      <div
        className={cn(
          "absolute inset-0 bg-black/65",
          closing ? "animate-fade-up-out" : "transition-opacity",
        )}
        onClick={() => onOpenChange(false)}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={cn(
          "relative z-10 w-full max-w-md max-h-[85vh] overflow-y-auto rounded-2xl border border-border-strong bg-popover p-6 text-popover-foreground shadow-2xl outline-none",
          closing ? "animate-fade-up-out" : "animate-fade-up",
          className,
        )}
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            {title && (
              <h2 id={titleId} className="font-display text-xl font-semibold">
                {title}
              </h2>
            )}
            {description && (
              <p id={descriptionId} className="mt-1 text-sm text-muted-foreground">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            aria-label="Close"
          >
            <X className="size-4" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    portalTarget,
  );
}
