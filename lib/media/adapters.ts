import type {
  CloudinaryDeletePort,
  CloudinarySignParams,
  MediaReferenceStorePort,
  MediaResourceType,
  MediaStepPort,
  UploadSignerPort,
  UploadThingDeletePort,
} from "./types";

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
