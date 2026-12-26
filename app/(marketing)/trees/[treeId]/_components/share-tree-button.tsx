"use client";

import { Share2 } from "lucide-react";
import { toast } from "sonner";

import {
  DepotButtonLabel,
  depotOutlineOnCalicoBtnClass,
} from "@/components/marketing/depot-primitives";
import { Button } from "@/components/ui/button";
import { isPiBrowserEnvironment } from "@/lib/auth/pi-sign-in";
import { cn } from "@/lib/utils";

type ShareTreeButtonProps = {
  treeId: string;
  shortId: string;
  className?: string;
};

export function ShareTreeButton({
  treeId,
  shortId,
  className,
}: ShareTreeButtonProps) {
  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/trees/${treeId}`;
    const title = `MitiMara Tree #${shortId} Proof`;
    const inPiBrowser = isPiBrowserEnvironment({
      userAgent: navigator.userAgent,
      referrer: document.referrer,
    });

    if (inPiBrowser && typeof window.Pi?.openShareDialog === "function") {
      try {
        await window.Pi.openShareDialog(title, shareUrl);
        return;
      } catch {
        // Fall through to native share / clipboard fallback.
      }
    }

    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url: shareUrl });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Tree proof link copied");
    } catch {
      toast.error("Copy this URL from your address bar to share this Tree.");
    }
  };

  return (
    <Button
      type="button"
      variant="outline"
      onClick={handleShare}
      className={cn(depotOutlineOnCalicoBtnClass, className)}
    >
      <DepotButtonLabel>
        <Share2 className="h-4 w-4" aria-hidden="true" />
        <span>Share Proof</span>
      </DepotButtonLabel>
    </Button>
  );
}
