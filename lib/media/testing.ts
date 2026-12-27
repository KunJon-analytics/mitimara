import { createMediaStorage } from "./core";
import type {
  CloudinaryAssetInspection,
  CloudinaryDeletePort,
  CloudinaryInspectorPort,
  CloudinarySignParams,
  MediaConfig,
  MediaDeps,
  MediaReferenceStorePort,
  MediaResourceType,
  MediaStepPort,
  UploadSignerPort,
  UploadThingDeletePort,
} from "./types";
import { createMediaWorkers } from "./workers";

export const DEFAULT_TEST_MEDIA_CONFIG: MediaConfig = {
  cloudinaryCloudName: "demo",
};

export type InMemoryMediaReferences = MediaReferenceStorePort & {
  calls: string[];
  seed(handles: readonly string[]): void;
  add(handle: string): void;
  remove(handle: string): void;
  failNext(error?: unknown): void;
};

export function createInMemoryMediaReferences(
  initial: readonly string[] = [],
): InMemoryMediaReferences {
  const counts = new Map<string, number>();
  const calls: string[] = [];
  const failures: unknown[] = [];

  function increment(handle: string): void {
    counts.set(handle, (counts.get(handle) ?? 0) + 1);
  }

  function decrement(handle: string): void {
    const current = counts.get(handle) ?? 0;
    if (current <= 1) {
      counts.delete(handle);
      return;
    }
    counts.set(handle, current - 1);
  }

  for (const handle of initial) {
    increment(handle);
  }

  return {
    calls,
    seed(handles) {
      for (const handle of handles) {
        increment(handle);
      }
    },
    add(handle) {
      increment(handle);
    },
    remove(handle) {
      decrement(handle);
    },
    failNext(error) {
      failures.push(error ?? new Error("Media reference lookup failed"));
    },
    async countByHandle(handle) {
      calls.push(handle);
      if (failures.length > 0) {
        throw failures.shift();
      }
      return counts.get(handle) ?? 0;
    },
  };
}

export type FakeCloudinaryInspector = CloudinaryInspectorPort & {
  calls: string[];
  queueInspection(inspection: CloudinaryAssetInspection | null): void;
  setDefaultInspection(inspection: CloudinaryAssetInspection | null): void;
  failNext(error?: unknown): void;
};

export function createFakeCloudinaryInspector(
  defaultInspection: CloudinaryAssetInspection | null = null,
): FakeCloudinaryInspector {
  const calls: string[] = [];
  const queued: (CloudinaryAssetInspection | null)[] = [];
  const failures: unknown[] = [];
  let fallback: CloudinaryAssetInspection | null = defaultInspection;

  return {
    calls,
    queueInspection(inspection) {
      queued.push(inspection);
    },
    setDefaultInspection(inspection) {
      fallback = inspection;
    },
    failNext(error) {
      failures.push(error ?? new Error("Cloudinary asset inspection failed"));
    },
    async inspectImage(handle) {
      calls.push(handle);
      if (failures.length > 0) {
        throw failures.shift();
      }
      if (queued.length > 0) {
        return queued.shift() as CloudinaryAssetInspection | null;
      }
      return fallback;
    },
  };
}

export type FakeUploadSignerOptions = Readonly<{
  signature?: string;
}>;

export type FakeUploadSigner = UploadSignerPort & {
  recordedParams: CloudinarySignParams[];
  failNext(error?: unknown): void;
};

export function createFakeUploadSigner(
  options: FakeUploadSignerOptions = {},
): FakeUploadSigner {
  const signature = options.signature ?? "test-signature";
  const recordedParams: CloudinarySignParams[] = [];
  const failures: unknown[] = [];

  return {
    recordedParams,
    failNext(error) {
      failures.push(error ?? new Error("Upload signing failed"));
    },
    async sign(params) {
      recordedParams.push({ ...params });
      if (failures.length > 0) {
        throw failures.shift();
      }
      return signature;
    },
  };
}

export type FakeCloudinaryDeleterCall = Readonly<{
  handle: string;
  options: Readonly<{ resourceType: MediaResourceType }>;
}>;

export type FakeCloudinaryDeleteResult =
  | Readonly<{ result?: unknown }>
  | undefined;

export type FakeCloudinaryDeleter = CloudinaryDeletePort & {
  calls: FakeCloudinaryDeleterCall[];
  queueResult(result: FakeCloudinaryDeleteResult): void;
  setDefaultResult(result: FakeCloudinaryDeleteResult): void;
  failNext(error?: unknown): void;
};

export function createFakeCloudinaryDeleter(): FakeCloudinaryDeleter {
  const calls: FakeCloudinaryDeleterCall[] = [];
  const queuedResults: FakeCloudinaryDeleteResult[] = [];
  const failures: unknown[] = [];
  let defaultResult: FakeCloudinaryDeleteResult = { result: "ok" };

  return {
    calls,
    queueResult(result) {
      queuedResults.push(result);
    },
    setDefaultResult(result) {
      defaultResult = result;
    },
    failNext(error) {
      failures.push(error ?? new Error("Cloudinary delete failed"));
    },
    async destroy(handle, options) {
      calls.push({
        handle,
        options: { resourceType: options.resourceType },
      });
      if (failures.length > 0) {
        throw failures.shift();
      }
      if (queuedResults.length > 0) {
        return queuedResults.shift() as Readonly<{ result?: unknown }>;
      }
      return defaultResult as Readonly<{ result?: unknown }>;
    },
  };
}

export type FakeUploadThingDeleteResult =
  | Readonly<{ success: boolean; deletedCount?: number }>
  | undefined;

export type FakeUploadThingDeleter = UploadThingDeletePort & {
  calls: string[];
  queueResult(result: FakeUploadThingDeleteResult): void;
  setDefaultResult(result: FakeUploadThingDeleteResult): void;
  failNext(error?: unknown): void;
};

export function createFakeUploadThingDeleter(): FakeUploadThingDeleter {
  const calls: string[] = [];
  const queuedResults: FakeUploadThingDeleteResult[] = [];
  const failures: unknown[] = [];
  let defaultResult: FakeUploadThingDeleteResult = { success: true };

  return {
    calls,
    queueResult(result) {
      queuedResults.push(result);
    },
    setDefaultResult(result) {
      defaultResult = result;
    },
    failNext(error) {
      failures.push(error ?? new Error("UploadThing delete failed"));
    },
    async deleteFile(handle) {
      calls.push(handle);
      if (failures.length > 0) {
        throw failures.shift();
      }
      if (queuedResults.length > 0) {
        return queuedResults.shift() as Readonly<{
          success: boolean;
          deletedCount?: number;
        }>;
      }
      return defaultResult as Readonly<{
        success: boolean;
        deletedCount?: number;
      }>;
    },
  };
}

export type SimulatedMediaStepPort = MediaStepPort & {
  stepIds: string[];
  runCounts: Record<string, number>;
  runAttempts: Record<string, number>;
};

export function createSimulatedMediaStepPort(): SimulatedMediaStepPort {
  const memo = new Map<string, unknown>();
  const stepIds: string[] = [];
  const runCounts: Record<string, number> = {};
  const runAttempts: Record<string, number> = {};

  return {
    stepIds,
    runCounts,
    runAttempts,
    async run<T>(id: string, fn: () => Promise<T>): Promise<T> {
      stepIds.push(id);
      runAttempts[id] = (runAttempts[id] ?? 0) + 1;
      if (memo.has(id)) {
        return memo.get(id) as T;
      }
      runCounts[id] = (runCounts[id] ?? 0) + 1;
      const result = await fn();
      memo.set(id, result);
      return result;
    },
  };
}

export type TestMediaHarnessOverrides<
  TReferences extends MediaReferenceStorePort = InMemoryMediaReferences,
  TSigner extends UploadSignerPort = FakeUploadSigner,
  TCloudinaryDeleter extends CloudinaryDeletePort = FakeCloudinaryDeleter,
  TUploadThingDeleter extends UploadThingDeletePort = FakeUploadThingDeleter,
  TCloudinaryInspector extends CloudinaryInspectorPort = FakeCloudinaryInspector,
> = Readonly<{
  config?: Partial<MediaConfig>;
  references?: TReferences;
  signer?: TSigner;
  cloudinaryInspector?: TCloudinaryInspector;
  cloudinaryDeleter?: TCloudinaryDeleter;
  uploadThingDeleter?: TUploadThingDeleter;
  now?: Date;
}>;

export function createTestMediaHarness<
  TReferences extends MediaReferenceStorePort = InMemoryMediaReferences,
  TSigner extends UploadSignerPort = FakeUploadSigner,
  TCloudinaryDeleter extends CloudinaryDeletePort = FakeCloudinaryDeleter,
  TUploadThingDeleter extends UploadThingDeletePort = FakeUploadThingDeleter,
  TCloudinaryInspector extends CloudinaryInspectorPort = FakeCloudinaryInspector,
>(
  overrides: TestMediaHarnessOverrides<
    TReferences,
    TSigner,
    TCloudinaryDeleter,
    TUploadThingDeleter,
    TCloudinaryInspector
  > = {},
) {
  let currentNow = new Date(
    (overrides.now ?? new Date("2026-12-21T12:00:00.000Z")).getTime(),
  );
  const now = () => new Date(currentNow.getTime());
  const setNow = (date: Date) => {
    currentNow = new Date(date.getTime());
  };

  const config: MediaConfig = {
    ...DEFAULT_TEST_MEDIA_CONFIG,
    ...overrides.config,
  };
  const references = (overrides.references ??
    createInMemoryMediaReferences()) as TReferences;
  const signer = (overrides.signer ?? createFakeUploadSigner()) as TSigner;
  const cloudinaryInspector = (overrides.cloudinaryInspector ??
    createFakeCloudinaryInspector()) as TCloudinaryInspector;
  const cloudinaryDeleter = (overrides.cloudinaryDeleter ??
    createFakeCloudinaryDeleter()) as TCloudinaryDeleter;
  const uploadThingDeleter = (overrides.uploadThingDeleter ??
    createFakeUploadThingDeleter()) as TUploadThingDeleter;

  const deps: MediaDeps = {
    config,
    signer,
    cloudinaryInspector,
    cloudinaryDeleter,
    uploadThingDeleter,
    references,
    now,
  };

  const storage = createMediaStorage(deps);
  const workers = createMediaWorkers(deps);

  return {
    storage,
    workers,
    config,
    references,
    signer,
    cloudinaryInspector,
    cloudinaryDeleter,
    uploadThingDeleter,
    now,
    setNow,
    deps,
  };
}

export type TestMediaHarness = ReturnType<
  typeof createTestMediaHarness<
    InMemoryMediaReferences,
    FakeUploadSigner,
    FakeCloudinaryDeleter,
    FakeUploadThingDeleter,
    FakeCloudinaryInspector
  >
>;
