import { expect } from "vitest";

import { TREE_EVIDENCE_UPLOAD_PRESET } from "@/lib/media/rules";
import {
  createTestMediaHarness,
  type TestMediaHarnessOverrides,
} from "@/lib/media/testing";
import {
  MediaPortError,
  type MediaPortErrorReason,
  type MediaPortName,
} from "@/lib/media/types";

export const NOW_SEC = 1_800_000_000;
export const NOW = new Date(NOW_SEC * 1000);
export const TREE_ID = "tree-123";
export const CLOUD_NAME = "demo-cloud";
export const HANDLE = "tree-evidence/photo";
export const IMAGE_URL =
  "https://res.cloudinary.com/demo-cloud/image/upload/v1234/tree-evidence/photo";

export function createHarness(overrides: TestMediaHarnessOverrides = {}) {
  return createTestMediaHarness({
    ...overrides,
    config: { cloudinaryCloudName: CLOUD_NAME, ...overrides.config },
    now: overrides.now ?? NOW,
  });
}

export function validSignInput(
  overrides: Record<string, unknown> = {},
): Readonly<{ treeId: string; paramsToSign: Record<string, unknown> }> {
  return {
    treeId: TREE_ID,
    paramsToSign: {
      timestamp: String(NOW_SEC),
      source: "uw",
      upload_preset: TREE_EVIDENCE_UPLOAD_PRESET,
      asset_folder: `mitimara/tree-evidence/${TREE_ID}`,
      ...overrides,
    },
  };
}

export async function captureError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("Expected promise to reject");
}

export function expectMediaPortError(
  error: unknown,
  port: MediaPortName,
  reason: MediaPortErrorReason,
  message?: string,
): void {
  expect(error).toBeInstanceOf(MediaPortError);
  const portError = error as MediaPortError;
  expect(portError.port).toBe(port);
  expect(portError.reason).toBe(reason);
  expect(portError.retryable).toBe(true);
  if (message !== undefined) {
    expect(portError.message).toBe(message);
  }
}
