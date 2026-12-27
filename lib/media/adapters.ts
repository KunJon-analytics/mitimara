import {
  MediaPortError,
  type CloudinaryAssetInspection,
  type CloudinaryDeletePort,
  type CloudinaryInspectorPort,
  type CloudinarySignParams,
  type MediaReferenceStorePort,
  type MediaResourceType,
  type MediaStepPort,
  type UploadSignerPort,
  type UploadThingDeletePort,
} from "./types";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function isCloudinaryNotFound(error: unknown): boolean {
  const record = asRecord(error);
  if (!record) {
    return false;
  }
  const nested = asRecord(record.error);
  for (const source of [record, nested]) {
    if (!source) {
      continue;
    }
    if (Number(source.http_code) === 404) {
      return true;
    }
    if (source.code === "not_found" || source.code === 404) {
      return true;
    }
    if (
      typeof source.message === "string" &&
      /not found/i.test(source.message)
    ) {
      return true;
    }
  }
  return false;
}

export function createCloudinaryAssetInspector(
  client: Readonly<{
    resource(
      publicId: string,
      options?: Readonly<{
        image_metadata?: boolean;
        phash?: boolean;
      }>,
    ): Promise<unknown>;
  }>,
): CloudinaryInspectorPort {
  return {
    async inspectImage(handle): Promise<CloudinaryAssetInspection | null> {
      let response: unknown;
      try {
        response = await client.resource(handle, {
          image_metadata: true,
          phash: true,
        });
      } catch (error) {
        if (isCloudinaryNotFound(error)) {
          return null;
        }
        throw new MediaPortError(
          "cloudinary",
          "unavailable",
          "Cloudinary asset inspection unavailable",
        );
      }

      if (response === null || response === undefined) {
        return null;
      }
      const record = asRecord(response);
      if (!record) {
        throw new MediaPortError(
          "cloudinary",
          "unavailable",
          "Cloudinary asset inspection unavailable",
        );
      }

      const publicId =
        typeof record.public_id === "string" && record.public_id.length > 0
          ? record.public_id
          : handle;
      const phash =
        typeof record.phash === "string" && record.phash.length > 0
          ? record.phash
          : null;
      const imageMetadata = asRecord(record.image_metadata) ?? {};
      const secureUrl =
        typeof record.secure_url === "string" &&
        record.secure_url.startsWith("https://")
          ? record.secure_url
          : null;
      const rawAssetFolder = record.asset_folder ?? record.folder;
      const assetFolder =
        typeof rawAssetFolder === "string" && rawAssetFolder.length > 0
          ? rawAssetFolder
          : null;

      return { publicId, phash, imageMetadata, secureUrl, assetFolder };
    },
  };
}

export function createCloudinaryUploadSigner(
  client: Readonly<{
    api_sign_request(
      params: Record<string, unknown>,
      apiSecret: string,
    ): string;
  }>,
  apiSecret: string,
): UploadSignerPort {
  return {
    sign(params: CloudinarySignParams): string {
      const mutableParams: Record<string, unknown> = { ...params };
      return client.api_sign_request(mutableParams, apiSecret);
    },
  };
}

export function createCloudinaryFileDeleter(
  client: Readonly<{
    destroy(
      publicId: string,
      options?: Readonly<{ resource_type?: MediaResourceType }>,
    ): Promise<Readonly<{ result?: unknown }>>;
  }>,
): CloudinaryDeletePort {
  return {
    destroy(handle, options) {
      return client.destroy(handle, {
        resource_type: options.resourceType,
      });
    },
  };
}

export function createUploadThingFileDeleter(
  client: Readonly<{
    deleteFiles(
      keys: string | string[],
    ): Promise<Readonly<{ success: boolean; deletedCount?: number }>>;
  }>,
): UploadThingDeletePort {
  return {
    deleteFile(handle) {
      return client.deleteFiles(handle);
    },
  };
}

export function createPrismaMediaReferences(
  prisma: Readonly<{
    media: Readonly<{
      count(
        args: Readonly<{ where: Readonly<{ handle: string }> }>,
      ): Promise<number>;
    }>;
  }>,
): MediaReferenceStorePort {
  return {
    countByHandle(handle) {
      return prisma.media.count({ where: { handle } });
    },
  };
}

export function createInngestMediaStepPort(
  step: Readonly<{
    run<T>(id: string, fn: () => Promise<T>): Promise<T>;
  }>,
): MediaStepPort {
  return {
    run<T>(id: string, fn: () => Promise<T>): Promise<T> {
      return step.run(id, fn);
    },
  };
}
