import { inngest } from "@/inngest/client";
import { createInngestMediaStepPort, mediaWorkers } from "@/lib/media";
import type { MediaDeleteEventData } from "@/lib/media/types";

export const deleteMediaFile = inngest.createFunction(
  {
    id: "delete-media-file",
    triggers: [
      { event: "media/file.delete" },
      { event: "uploadthing/file.delete" },
      { event: "cloudinary/file.delete" },
    ],
  },
  async ({ event, step }) => {
    const job =
      event.name === "media/file.delete"
        ? (event.data as MediaDeleteEventData)
        : {
            provider:
              event.name === "uploadthing/file.delete"
                ? ("uploadthing" as const)
                : ("cloudinary" as const),
            handle: (event.data as { fileHandle: string }).fileHandle,
            resourceType: "image" as const,
          };

    return mediaWorkers.deleteFile(
      job,
      createInngestMediaStepPort(
        step as unknown as Parameters<typeof createInngestMediaStepPort>[0],
      ),
    );
  },
);
