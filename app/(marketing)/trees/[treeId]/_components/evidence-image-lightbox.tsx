"use client";

import { useEffect, useState } from "react";
import { Maximize2 } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type EvidenceImageLightboxProps = {
  url: string;
  alt: string;
  title: string;
};

export function EvidenceImageLightbox({
  url,
  alt,
  title,
}: EvidenceImageLightboxProps) {
  const [open, setOpen] = useState(false);
  const [loadError, setLoadError] = useState(false);

  // Reset a stale error when a different image URL is rendered.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setLoadError(false); }, [url]);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) {
      setLoadError(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`View full image: ${alt}`}
        className="group block w-full overflow-hidden border border-[#ffd200]/25 bg-[#071b15] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={url}
          alt={alt}
          className="aspect-video w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
          loading="lazy"
        />
      </button>

      <button
        type="button"
        onClick={() => setOpen(true)}
        className="depot-label inline-flex min-h-9 w-fit items-center gap-1.5 text-xs font-bold text-[var(--depot-yellow)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]"
      >
        <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
        <span>View Full Image</span>
      </button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-2rem)] max-w-4xl overflow-y-auto rounded-none border-2 border-[var(--depot-green)]/40 bg-card p-4 text-card-foreground sm:p-6 dark:border-[#ffd200]/45">
          <DialogHeader>
            <DialogTitle className="depot-display text-xl font-extrabold text-card-foreground">
              {title}
            </DialogTitle>
            <DialogDescription>
              Full-size view of this Tree Evidence item.
            </DialogDescription>
          </DialogHeader>

          {!loadError ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={url}
              alt={alt}
              onError={() => setLoadError(true)}
              className="mx-auto h-auto max-h-[75dvh] w-auto max-w-full border border-border bg-[#071b15] object-contain"
            />
          ) : (
            <div className="border border-dashed border-border bg-muted/40 p-6 text-center text-sm text-muted-foreground">
              This image could not be loaded.
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
