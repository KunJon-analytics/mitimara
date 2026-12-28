"use client";

import { Maximize2 } from "lucide-react";

import VideoPlayer from "@/components/common/video-player";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type * as $Enums from "@/generated/prisma/enums";

type MediaModalProps = { type: $Enums.MediaType; url: string };

const MediaModal = ({ type, url }: MediaModalProps) => {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="min-h-11">
          <Maximize2 className="h-4 w-4" aria-hidden="true" />
          View Full Media
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] w-[calc(100vw-2rem)] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em]">
            Tree Evidence Media
          </DialogTitle>
          <DialogDescription>
            Full-size view of this Tree Evidence item.
          </DialogDescription>
        </DialogHeader>
        {type === "IMAGE" ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url}
            alt="Tree Evidence"
            className="h-auto max-h-[70dvh] w-full rounded-sm border border-border object-contain"
          />
        ) : (
          <VideoPlayer url={url} />
        )}
      </DialogContent>
    </Dialog>
  );
};

export default MediaModal;
