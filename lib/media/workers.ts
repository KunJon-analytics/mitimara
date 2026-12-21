import {
  MediaPortError,
  type MediaDeleteJob,
  type MediaDeleteOutcome,
  type MediaDeps,
  type MediaProvider,
  type MediaStepPort,
  type MediaWorkers,
} from "./types";

export const mediaStepId = {
  deleteFile: (provider: MediaProvider) => `media.delete-file:${provider}`,
} as const;

function rethrowOrWrap(
  error: unknown,
  port: "cloudinary" | "uploadthing",
  message: string,
): never {
  if (error instanceof MediaPortError) {
    throw error;
  }
  throw new MediaPortError(port, "unavailable", message);
}

export function createMediaWorkers(deps: MediaDeps): MediaWorkers {
  return {
    async deleteFile(
      job: MediaDeleteJob,
      steps: MediaStepPort,
    ): Promise<MediaDeleteOutcome> {
      const handle = typeof job.handle === "string" ? job.handle.trim() : "";
      if (!handle) {
        return { outcome: "skipped_blank_handle", provider: job.provider };
      }

      if (job.provider !== "cloudinary" && job.provider !== "uploadthing") {
        throw new Error(`Unsupported media provider: ${String(job.provider)}`);
      }

      const resourceType = job.resourceType ?? "image";

      return steps.run(mediaStepId.deleteFile(job.provider), async () => {
        let references: number;
        try {
          references = await deps.references.countByHandle(handle);
        } catch {
          throw new MediaPortError(
            "references",
            "unavailable",
            "Failed to verify media references",
          );
        }

        if (!Number.isInteger(references) || references < 0) {
          throw new MediaPortError(
            "references",
            "unavailable",
            "Failed to verify media references",
          );
        }

        if (references > 0) {
          return {
            outcome: "skipped_referenced",
            provider: job.provider,
            references,
          } as const;
        }

        if (job.provider === "cloudinary") {
          let result: Readonly<{ result?: unknown }> | undefined;
          try {
            result = await deps.cloudinaryDeleter.destroy(handle, {
              resourceType,
            });
          } catch (error) {
            rethrowOrWrap(error, "cloudinary", "Cloudinary deletion failed");
          }

          if (result?.result === "ok") {
            return { outcome: "deleted", provider: "cloudinary" } as const;
          }
          if (result?.result === "not found") {
            return {
              outcome: "already_absent",
              provider: "cloudinary",
            } as const;
          }
          throw new MediaPortError(
            "cloudinary",
            "rejected",
            "Cloudinary deletion rejected",
          );
        }

        let result: Readonly<{ success: boolean; deletedCount?: number }> | undefined;
        try {
          result = await deps.uploadThingDeleter.deleteFile(handle);
        } catch (error) {
          rethrowOrWrap(error, "uploadthing", "UploadThing deletion failed");
        }

        if (result?.success === true) {
          return { outcome: "deleted", provider: "uploadthing" } as const;
        }
        throw new MediaPortError(
          "uploadthing",
          "rejected",
          "UploadThing deletion rejected",
        );
      });
    },
  };
}
