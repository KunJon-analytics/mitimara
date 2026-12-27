import { describe, expect, it } from "vitest";

import {
  ALLOWED_CLOUDINARY_SIGN_KEYS,
  buildTreeEvidenceAssetFolder,
  DEFAULT_SIGN_MAX_FUTURE_SECONDS,
  DEFAULT_SIGN_MAX_PAST_SECONDS,
  isSafeMediaHandle,
  isSafeTreeIdSegment,
  TREE_EVIDENCE_FOLDER_BASE,
  TREE_EVIDENCE_UPLOAD_PRESET,
  validateUploadSignParams,
} from "@/lib/media/rules";
import { NOW, NOW_SEC, TREE_ID, validSignInput } from "./fixtures";

describe("media rule constants", () => {
  it("exposes the shared Cloudinary preset, folder base, skew defaults, and allowlist", () => {
    expect(TREE_EVIDENCE_UPLOAD_PRESET).toBe("mitimara");
    expect(TREE_EVIDENCE_FOLDER_BASE).toBe("mitimara/tree-evidence");
    expect(DEFAULT_SIGN_MAX_PAST_SECONDS).toBe(300);
    expect(DEFAULT_SIGN_MAX_FUTURE_SECONDS).toBe(60);
    expect(ALLOWED_CLOUDINARY_SIGN_KEYS).toEqual([
      "timestamp",
      "source",
      "upload_preset",
      "asset_folder",
    ]);
  });
});

describe("isSafeTreeIdSegment", () => {
  it("accepts 1..64 alphanumeric, underscore, and hyphen characters", () => {
    expect(isSafeTreeIdSegment("a")).toBe(true);
    expect(isSafeTreeIdSegment("tree_123-ABC")).toBe(true);
    expect(isSafeTreeIdSegment("x".repeat(64))).toBe(true);
  });

  it("rejects traversal, separators, dots, whitespace, and overlong ids", () => {
    for (const treeId of [
      "",
      "x".repeat(65),
      "../tree",
      "tree/id",
      "tree.id",
      "tree id",
      "tree\\id",
      "tree?x",
      "tree#x",
      "café",
    ]) {
      expect(isSafeTreeIdSegment(treeId), treeId).toBe(false);
    }
  });
});

describe("buildTreeEvidenceAssetFolder", () => {
  it("builds the folder under the default base", () => {
    expect(buildTreeEvidenceAssetFolder(TREE_ID)).toBe(
      "mitimara/tree-evidence/tree-123",
    );
  });

  it("supports a custom folder base", () => {
    expect(buildTreeEvidenceAssetFolder(TREE_ID, "custom/base")).toBe(
      "custom/base/tree-123",
    );
  });

  it("throws RangeError for an unsafe tree id", () => {
    expect(() => buildTreeEvidenceAssetFolder("../escape")).toThrow(RangeError);
    expect(() => buildTreeEvidenceAssetFolder("")).toThrow(RangeError);
  });
});

describe("isSafeMediaHandle", () => {
  it("accepts plain, nested, and dotted handles", () => {
    expect(isSafeMediaHandle("abc123")).toBe(true);
    expect(isSafeMediaHandle("my.photo.v1")).toBe(true);
    expect(isSafeMediaHandle("mitimara/tree-evidence/tree-123/abc")).toBe(true);
    expect(isSafeMediaHandle("folder/my-photo.png")).toBe(true);
  });

  it("rejects empty, padded, traversal, separator, query, hash, and control chars", () => {
    for (const handle of [
      "",
      " abc",
      "abc ",
      "/abc",
      "abc/",
      "a//b",
      "a/./b",
      "a/../b",
      ".",
      "..",
      "a\\b",
      "a?b",
      "a#b",
      "a\u0000b",
      "a\nb",
      "a\u001fb",
      "a\u007fb",
    ]) {
      expect(isSafeMediaHandle(handle), JSON.stringify(handle)).toBe(false);
    }
  });
});

describe("validateUploadSignParams", () => {
  it("returns a fresh canonical object with only allowlisted keys", () => {
    const input = validSignInput({ timestamp: NOW_SEC });
    const result = validateUploadSignParams(input, { now: NOW });

    expect(result).toEqual({
      ok: true,
      params: {
        timestamp: String(NOW_SEC),
        source: "uw",
        upload_preset: "mitimara",
        asset_folder: "mitimara/tree-evidence/tree-123",
      },
    });
    if (!result.ok) {
      throw new Error("expected ok result");
    }
    expect(result.params).not.toBe(input.paramsToSign);
    expect(Object.keys(result.params)).toEqual([
      "timestamp",
      "source",
      "upload_preset",
      "asset_folder",
    ]);
  });

  it("rejects missing or non-string asset_folder values", () => {
    const withoutFolder: Record<string, unknown> = {
      ...validSignInput().paramsToSign,
    };
    delete withoutFolder.asset_folder;
    expect(
      validateUploadSignParams(
        { treeId: TREE_ID, paramsToSign: withoutFolder },
        { now: NOW },
      ),
    ).toMatchObject({
      ok: false,
      failure: "invalid_upload_params",
      status: 400,
    });
  });

  it("accepts the default and a custom asset_folder", () => {
    const defaultFolder = validateUploadSignParams(
      validSignInput({
        asset_folder: buildTreeEvidenceAssetFolder(TREE_ID),
      }),
      { now: NOW },
    );
    expect(defaultFolder).toEqual({
      ok: true,
      params: {
        timestamp: String(NOW_SEC),
        source: "uw",
        upload_preset: "mitimara",
        asset_folder: "mitimara/tree-evidence/tree-123",
      },
    });

    const custom = validateUploadSignParams(
      validSignInput({
        upload_preset: "custom-preset",
        asset_folder: "custom/root/tree-123",
      }),
      { now: NOW, uploadPreset: "custom-preset", folderBase: "custom/root" },
    );
    expect(custom).toEqual({
      ok: true,
      params: {
        timestamp: String(NOW_SEC),
        source: "uw",
        upload_preset: "custom-preset",
        asset_folder: "custom/root/tree-123",
      },
    });
  });

  it("accepts exact past/future boundary timestamps and rejects one second beyond", () => {
    const exactPast = validateUploadSignParams(
      validSignInput({ timestamp: String(NOW_SEC - 300) }),
      { now: NOW },
    );
    expect(exactPast.ok).toBe(true);

    const exactFuture = validateUploadSignParams(
      validSignInput({ timestamp: String(NOW_SEC + 60) }),
      { now: NOW },
    );
    expect(exactFuture.ok).toBe(true);

    const stalePast = validateUploadSignParams(
      validSignInput({ timestamp: String(NOW_SEC - 301) }),
      { now: NOW },
    );
    expect(stalePast).toMatchObject({
      ok: false,
      failure: "stale_timestamp",
      status: 400,
    });

    const staleFuture = validateUploadSignParams(
      validSignInput({ timestamp: String(NOW_SEC + 61) }),
      { now: NOW },
    );
    expect(staleFuture).toMatchObject({
      ok: false,
      failure: "stale_timestamp",
      status: 400,
    });
  });

  it("supports custom skew options", () => {
    expect(
      validateUploadSignParams(
        validSignInput({ timestamp: String(NOW_SEC - 10) }),
        { now: NOW, maxPastSkewSeconds: 5 },
      ),
    ).toMatchObject({ ok: false, failure: "stale_timestamp" });
    expect(
      validateUploadSignParams(
        validSignInput({ timestamp: String(NOW_SEC + 10) }),
        { now: NOW, maxFutureSkewSeconds: 5 },
      ),
    ).toMatchObject({ ok: false, failure: "stale_timestamp" });
  });

  it("rejects unsafe tree ids before inspecting params", () => {
    for (const treeId of ["", "../tree", "tree/id", "tree.id", "x".repeat(65)]) {
      const result = validateUploadSignParams(
        {
          treeId,
          paramsToSign: { public_id: "evil" } as Record<string, unknown>,
        },
        { now: NOW },
      );
      expect(result, treeId).toMatchObject({
        ok: false,
        failure: "invalid_tree_id",
        status: 400,
      });
    }
  });

  it("rejects every non-allowlisted Cloudinary signing key", () => {
    for (const key of [
      "public_id",
      "overwrite",
      "invalidate",
      "eager",
      "notification_url",
      "folder",
      "tags",
      "context",
      "transformation",
      "unknown_key",
    ]) {
      const result = validateUploadSignParams(validSignInput({ [key]: "x" }), {
        now: NOW,
      });
      expect(result, key).toMatchObject({
        ok: false,
        failure: "invalid_upload_params",
        status: 400,
      });
    }
  });

  it("rejects non-plain params objects defensively", () => {
    const unsafeValues = [
      null,
      undefined,
      [],
      "string",
      42,
      true,
      new Date(),
      () => undefined,
    ];
    for (const value of unsafeValues) {
      const result = validateUploadSignParams(
        {
          treeId: TREE_ID,
          paramsToSign: value as unknown as Record<string, unknown>,
        },
        { now: NOW },
      );
      expect(result).toMatchObject({
        ok: false,
        failure: "invalid_upload_params",
        status: 400,
      });
    }
  });

  it("rejects wrong source and upload_preset", () => {
    expect(
      validateUploadSignParams(
        validSignInput({ source: "public" }),
        { now: NOW },
      ),
    ).toMatchObject({ ok: false, failure: "invalid_upload_params" });
    expect(
      validateUploadSignParams(
        { treeId: TREE_ID, paramsToSign: { timestamp: NOW_SEC, upload_preset: "mitimara" } },
        { now: NOW },
      ),
    ).toMatchObject({ ok: false, failure: "invalid_upload_params" });
    expect(
      validateUploadSignParams(
        validSignInput({ upload_preset: "other" }),
        { now: NOW },
      ),
    ).toMatchObject({ ok: false, failure: "invalid_upload_params" });
    expect(
      validateUploadSignParams(
        validSignInput({ upload_preset: "custom" }),
        { now: NOW, uploadPreset: "other" },
      ),
    ).toMatchObject({ ok: false, failure: "invalid_upload_params" });
  });

  it("rejects missing or malformed timestamps as invalid_upload_params", () => {
    const malformed = [
      undefined,
      null,
      "",
      "abc",
      "12.5",
      " 123",
      "123 ",
      "-1",
      "0x10",
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      true,
      "9007199254740992",
      9007199254740992,
    ];
    for (const timestamp of malformed) {
      const params: Record<string, unknown> = {
        timestamp,
        source: "uw",
        upload_preset: "mitimara",
      };
      if (timestamp === undefined) {
        delete params.timestamp;
      }
      const result = validateUploadSignParams(
        { treeId: TREE_ID, paramsToSign: params },
        { now: NOW },
      );
      expect(result, String(timestamp)).toMatchObject({
        ok: false,
        failure: "invalid_upload_params",
        status: 400,
      });
    }
  });

  it("rejects wrong or non-string asset_folder values", () => {
    for (const asset_folder of [
      "mitimara/tree-evidence",
      "mitimara/tree-evidence/other-tree",
      "mitimara/tree-evidence/tree-123/",
      "other/path/tree-123",
      123,
      null,
      true,
    ]) {
      const result = validateUploadSignParams(validSignInput({ asset_folder }), {
        now: NOW,
      });
      expect(result, String(asset_folder)).toMatchObject({
        ok: false,
        failure: "invalid_upload_params",
        status: 400,
      });
    }
  });
});
