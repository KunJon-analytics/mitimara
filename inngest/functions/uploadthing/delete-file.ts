import { inngest } from "@/inngest/client";
import { createInngestMediaStepPort, mediaWorkers } from "@/lib/media";

export const deleteUploadThingFile = inngest.createFunction(
  {
    id: "delete-uploadthing-file",
    triggers: [{ event: "uploadthing/file.delete" }],
  },
  async ({ event, step }) => {
    return mediaWorkers.deleteFile(
      {
        provider: "uploadthing",
        handle: event.data.fileHandle,
        resourceType: "image",
      },
      createInngestMediaStepPort(
        step as unknown as Parameters<typeof createInngestMediaStepPort>[0],
      ),
    );
  },
);
