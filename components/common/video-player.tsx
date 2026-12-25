"use client";

import React from "react";
import { ExternalLink, VideoOff } from "lucide-react";
import { YouTubeEmbed } from "@next/third-parties/google";

import { validateYouTubeUrl } from "@/lib/validations/tree";

export type VideoPlayerProps = {
  url: string;
  height?: number;
  width?: number;
};

function getSafeExternalHref(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

const VideoPlayer = ({ url, height, width }: VideoPlayerProps) => {
  const videoid = validateYouTubeUrl(url);

  if (!videoid) {
    const safeHref = getSafeExternalHref(url);

    return (
      <div
        role="region"
        aria-label="Video unavailable"
        className="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-sm border border-border bg-muted p-4 text-center text-sm text-muted-foreground"
      >
        <VideoOff className="h-6 w-6" aria-hidden="true" />
        <p>This video link could not be embedded.</p>
        {safeHref ? (
          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            Open video link
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        ) : url ? (
          <span className="break-all">{url}</span>
        ) : (
          <span>No video URL provided.</span>
        )}
      </div>
    );
  }

  if (width === undefined && height === undefined) {
    return (
      <div className="aspect-video w-full overflow-hidden rounded-sm border border-border bg-muted [&_iframe]:h-full [&_iframe]:w-full">
        <YouTubeEmbed videoid={videoid} params="controls=1" />
      </div>
    );
  }

  return (
    // Only loads the YouTube player
    <YouTubeEmbed
      videoid={videoid}
      height={height}
      width={width}
      params="controls=1"
    />
  );
};

export default VideoPlayer;
