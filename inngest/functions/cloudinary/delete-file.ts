import { inngest } from "@/inngest/client";
import { createInngestMediaStepPort, mediaWorkers } from "@/lib/media";

export const deleteCloudinaryFile = inngest.createFunction(
  {
    id: "delete-cloudinary-file",
    triggers: [{ event: "cloudinary/file.delete" }],
  },
  async ({ event, step }) => {
    return mediaWorkers.deleteFile(
      {
        provider: "cloudinary",
        handle: event.data.fileHandle,
        resourceType: "image",
      },
      createInngestMediaStepPort(
        step as unknown as Parameters<typeof createInngestMediaStepPort>[0],
      ),
    );
  },
);
