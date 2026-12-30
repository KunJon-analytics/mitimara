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
        className="group block w-full overflow-hidden rounded-lg border border-border bg-muted text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={url}
          alt={alt}
          className="aspect-video w-full object-cover transition-transform duration-200 motion-safe:group-hover:scale-[1.02]"
          loading="lazy"
        />
      </button>

      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-9 w-fit items-center gap-1.5 rounded-md text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <Maximize2 className="size-3.5" aria-hidden="true" />
        <span>View Full Image</span>
      </button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-2rem)] max-w-4xl overflow-y-auto bg-card p-4 text-card-foreground sm:p-6">
          <DialogHeader>
            <DialogTitle className="font-serif text-xl font-semibold tracking-tight text-card-foreground">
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
              className="mx-auto h-auto max-h-[75dvh] w-auto max-w-full rounded-lg border border-border bg-muted object-contain"
            />
          ) : (
            <div className="rounded-lg border border-dashed border-border bg-muted/40 p-6 text-center text-sm text-muted-foreground">
              This image could not be loaded.
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
