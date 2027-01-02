"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

export function AuditPackDownloadButton({
  slug,
  accessToken,
  className,
}: {
  slug: string;
  accessToken: string;
  className?: string;
}) {
  const [isDownloading, setIsDownloading] = useState(false);

  async function handleDownload() {
    setIsDownloading(true);
    try {
      const response = await fetch(`/api/groves/${slug}/audit-pack`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!response.ok) {
        throw new Error("Failed to download audit pack");
      }
      const blob = await response.blob();
      const contentDisposition =
        response.headers.get("Content-Disposition") ?? "";
      const filenameMatch = /filename="([^"]+)"/.exec(contentDisposition);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download =
        filenameMatch?.[1] ??
        `${slug.replace(/[^a-z0-9-]/gi, "") || "grove"}-audit-pack.geojson`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success("Audit pack downloaded");
    } catch {
      toast.error("Could not download the audit pack");
    } finally {
      setIsDownloading(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      className={className ?? "min-h-11"}
      onClick={() => void handleDownload()}
      disabled={isDownloading}
    >
      <Download className="size-4" aria-hidden="true" />
      {isDownloading ? "Preparing audit pack..." : "Download Audit Pack"}
    </Button>
  );
}
