import { inngest } from "@/inngest/client";
import { createInngestMediaStepPort, mediaWorkers } from "@/lib/media";
import type { MediaDeleteEventData } from "@/lib/media/types";

export const deleteMediaFile = inngest.createFunction(
  { id: "delete-media-file", triggers: [{ event: "media/file.delete" }] },
  async ({ event, step }) => {
    return mediaWorkers.deleteFile(
      event.data as MediaDeleteEventData,
      createInngestMediaStepPort(
        step as unknown as Parameters<typeof createInngestMediaStepPort>[0],
      ),
    );
  },
);
