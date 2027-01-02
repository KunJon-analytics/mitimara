"use client";

import { Link2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

export function ShareGroveButton({
  slug,
  name,
  className,
}: {
  slug: string;
  name: string;
  className?: string;
}) {
  async function handleCopy() {
    try {
      const url = `${window.location.origin}/groves/${slug}`;
      await navigator.clipboard.writeText(url);
      toast.success("Grove link copied");
    } catch {
      toast.error("Could not copy the Grove link");
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      className={className ?? "min-h-11"}
      onClick={() => void handleCopy()}
      aria-label={`Copy share link for ${name}`}
    >
      <Link2 className="size-4" aria-hidden="true" />
      Share Grove
    </Button>
  );
}
