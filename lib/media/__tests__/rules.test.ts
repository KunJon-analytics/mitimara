import { describe, expect, it } from "vitest";

import {
  ALLOWED_CLOUDINARY_SIGN_KEYS,
  buildMediaDeleteEventId,
  buildTreeEvidenceAssetFolder,
  DEFAULT_SIGN_MAX_FUTURE_SECONDS,
  DEFAULT_SIGN_MAX_PAST_SECONDS,
  detectMediaProvider,
  extractUploadThingFileKey,
  isSafeMediaHandle,
  isSafeTreeIdSegment,
  matchesCloudinaryUrlAndHandle,
  planTreeEvidenceDeletion,
  TREE_EVIDENCE_FOLDER_BASE,
  TREE_EVIDENCE_UPLOAD_PRESET,
  validateTreeEvidenceMedia,
  validateUploadSignParams,
  validateYouTubeEvidenceUrl,
} from "@/lib/media/rules";
import type {
  CloudinarySignParams,
  MediaDeleteEvent,
  TreeEvidenceMediaInput,
} from "@/lib/media/types";

const NOW_SEC = 1_800_000_000;
const NOW = new Date(NOW_SEC * 1000);
const TREE_ID = "tree-123";
const CLOUD_NAME = "demo-cloud";

function validSignInput(
  overrides: Record<string, unknown> = {},
): Readonly<{ treeId: string; paramsToSign: Record<string, unknown> }> {
  return {
    treeId: TREE_ID,
    paramsToSign: {
      timestamp: String(NOW_SEC),
      source: "uw",
      upload_preset: TREE_EVIDENCE_UPLOAD_PRESET,
      ...overrides,
    },
  };
}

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
    ]);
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

describe("detectMediaProvider", () => {
  it("detects Cloudinary URLs with https and optional default port", () => {
    expect(
      detectMediaProvider(
        "https://res.cloudinary.com/demo/image/upload/v1/a.jpg",
      ),
    ).toBe("cloudinary");
    expect(
      detectMediaProvider("https://res.cloudinary.com:443/demo/image/upload/a"),
    ).toBe("cloudinary");
  });

  it("detects UploadThing ufs.sh, single-label subdomains, and utfs.io", () => {
    expect(detectMediaProvider("https://ufs.sh/f/abc123")).toBe("uploadthing");
    expect(detectMediaProvider("https://my-app.ufs.sh/f/abc123")).toBe(
      "uploadthing",
    );
    expect(detectMediaProvider("https://app2.ufs.sh/f/key")).toBe("uploadthing");
    expect(detectMediaProvider("https://utfs.io/f/abc123")).toBe("uploadthing");
  });

  it("rejects insecure, credentialed, non-default-port, lookalike, and nested hosts", () => {
    for (const url of [
      "http://res.cloudinary.com/demo/image/upload/a",
      "http://ufs.sh/f/abc",
      "http://utfs.io/f/abc",
      "https://user:pass@res.cloudinary.com/demo/image/upload/a",
      "https://user@res.cloudinary.com/demo/image/upload/a",
      "https://res.cloudinary.com:8443/demo/image/upload/a",
      "https://res.cloudinary.com.evil.com/demo/image/upload/a",
      "https://a.res.cloudinary.com/demo/image/upload/a",
      "https://a.b.ufs.sh/f/abc",
      "https://ufs.sh.evil.com/f/abc",
      "https://utfs.io.evil.com/f/abc",
      "https://evil.com/?q=ufs.sh/f/k",
      "https://evil.com/ufs.sh/f/k",
      "not a url",
      "",
    ]) {
      expect(detectMediaProvider(url), url).toBeNull();
    }
  });
});

describe("matchesCloudinaryUrlAndHandle", () => {
  it("matches plain, versioned, and nested handles", () => {
    expect(
      matchesCloudinaryUrlAndHandle(
        "https://res.cloudinary.com/demo-cloud/image/upload/abc123",
        "abc123",
        CLOUD_NAME,
      ),
    ).toBe(true);
    expect(
      matchesCloudinaryUrlAndHandle(
        "https://res.cloudinary.com/demo-cloud/image/upload/v1700000000/abc123",
        "abc123",
        CLOUD_NAME,
      ),
    ).toBe(true);
    expect(
      matchesCloudinaryUrlAndHandle(
        "https://res.cloudinary.com/demo-cloud/image/upload/v1/mitimara/tree-evidence/tree-123/abc",
        "mitimara/tree-evidence/tree-123/abc",
        CLOUD_NAME,
      ),
    ).toBe(true);
  });

  it("accepts Dynamic Folder public_ids that do not start with asset_folder", () => {
    expect(
      matchesCloudinaryUrlAndHandle(
        "https://res.cloudinary.com/demo-cloud/image/upload/v1700000000/generated_id-42",
        "generated_id-42",
        CLOUD_NAME,
      ),
    ).toBe(true);
    expect("generated_id-42".startsWith("mitimara/tree-evidence")).toBe(false);
  });

  it("accepts dotted public_ids with and without a file extension", () => {
    expect(
      matchesCloudinaryUrlAndHandle(
        "https://res.cloudinary.com/demo-cloud/image/upload/v1/my.photo.v1",
        "my.photo.v1",
        CLOUD_NAME,
      ),
    ).toBe(true);
    expect(
      matchesCloudinaryUrlAndHandle(
        "https://res.cloudinary.com/demo-cloud/image/upload/v1/my.photo.v1.png",
        "my.photo.v1",
        CLOUD_NAME,
      ),
    ).toBe(true);
    expect(
      matchesCloudinaryUrlAndHandle(
        "https://res.cloudinary.com/demo-cloud/image/upload/folder/my.photo.v1.jpg",
        "folder/my.photo.v1",
        CLOUD_NAME,
      ),
    ).toBe(true);
  });

  it("strips an extension only from the final path segment", () => {
    expect(
      matchesCloudinaryUrlAndHandle(
        "https://res.cloudinary.com/demo-cloud/image/upload/folder/name.png",
        "folder",
        CLOUD_NAME,
      ),
    ).toBe(false);
    expect(
      matchesCloudinaryUrlAndHandle(
        "https://res.cloudinary.com/demo-cloud/image/upload/folder/name.png",
        "folder/name",
        CLOUD_NAME,
      ),
    ).toBe(true);
  });

  it("supports explicit video resourceType only when it matches the path", () => {
    expect(
      matchesCloudinaryUrlAndHandle(
        "https://res.cloudinary.com/demo-cloud/video/upload/v1/clip",
        "clip",
        CLOUD_NAME,
        "video",
      ),
    ).toBe(true);
    expect(
      matchesCloudinaryUrlAndHandle(
        "https://res.cloudinary.com/demo-cloud/video/upload/v1/clip",
        "clip",
        CLOUD_NAME,
      ),
    ).toBe(false);
    expect(
      matchesCloudinaryUrlAndHandle(
        "https://res.cloudinary.com/demo-cloud/image/upload/v1/clip",
        "clip",
        CLOUD_NAME,
        "video",
      ),
    ).toBe(false);
  });

  it("rejects encoded separators, traversal segments, controls, and malformed escapes", () => {
    for (const path of [
      "abc%2Fdef",
      "..%2Fabc",
      "%2E%2E/abc",
      "%2e/abc",
      "abc%00def",
      "abc%5Cdef",
      "abc%3Fdef",
      "abc%23def",
      "%ZZ",
    ]) {
      expect(
        matchesCloudinaryUrlAndHandle(
          `https://res.cloudinary.com/demo-cloud/image/upload/v1/${path}`,
          "abc/def",
          CLOUD_NAME,
        ),
        path,
      ).toBe(false);
    }

    expect(
      matchesCloudinaryUrlAndHandle(
        "https://res.cloudinary.com/demo-cloud/image/upload/abc//def",
        "abc/def",
        CLOUD_NAME,
      ),
    ).toBe(false);
  });

  it("rejects query, hash, wrong cloud, wrong action, short path, and unsafe handles", () => {
    expect(
      matchesCloudinaryUrlAndHandle(
        "https://res.cloudinary.com/demo-cloud/image/upload/v1/abc?x=1",
        "abc",
        CLOUD_NAME,
      ),
    ).toBe(false);
    expect(
      matchesCloudinaryUrlAndHandle(
        "https://res.cloudinary.com/demo-cloud/image/upload/v1/abc#frag",
        "abc",
        CLOUD_NAME,
      ),
    ).toBe(false);
    expect(
      matchesCloudinaryUrlAndHandle(
        "https://res.cloudinary.com/other-cloud/image/upload/v1/abc",
        "abc",
        CLOUD_NAME,
      ),
    ).toBe(false);
    expect(
      matchesCloudinaryUrlAndHandle(
        "https://res.cloudinary.com/demo-cloud/image/fetch/abc",
        "abc",
        CLOUD_NAME,
      ),
    ).toBe(false);
    expect(
      matchesCloudinaryUrlAndHandle(
        "https://res.cloudinary.com/demo-cloud/image/upload",
        "abc",
        CLOUD_NAME,
      ),
    ).toBe(false);
    expect(
      matchesCloudinaryUrlAndHandle(
        "https://res.cloudinary.com/demo-cloud/image/upload/v1/abc",
        "/abc",
        CLOUD_NAME,
      ),
    ).toBe(false);
    expect(
      matchesCloudinaryUrlAndHandle(
        "https://res.cloudinary.com/demo-cloud/image/upload/v1/abc",
        "abc",
        "   ",
      ),
    ).toBe(false);
    expect(
      matchesCloudinaryUrlAndHandle(
        "https://ufs.sh/f/abc",
        "abc",
        CLOUD_NAME,
      ),
    ).toBe(false);
  });

  it("rejects insecure, credentialed, non-443, and lookalike Cloudinary hosts", () => {
    for (const url of [
      "http://res.cloudinary.com/demo-cloud/image/upload/abc",
      "https://user:pass@res.cloudinary.com/demo-cloud/image/upload/abc",
      "https://res.cloudinary.com:8443/demo-cloud/image/upload/abc",
      "https://res.cloudinary.com.evil.com/demo-cloud/image/upload/abc",
    ]) {
      expect(
        matchesCloudinaryUrlAndHandle(url, "abc", CLOUD_NAME),
        url,
      ).toBe(false);
    }
  });

  it("rejects bare query/hash suffixes, embedded control chars, and padded whitespace", () => {
    for (const url of [
      "https://res.cloudinary.com/demo-cloud/image/upload/v1/abc.jpg?",
      "https://res.cloudinary.com/demo-cloud/image/upload/v1/abc.jpg#",
      "https://res.cloudinary.com/demo-cloud/image/upload/v1/abc\n.jpg",
      "https://res.cloudinary.com/demo-cloud/image/upload/v1/abc\r.jpg",
      "https://res.cloudinary.com/demo-cloud/image/upload/v1/abc\t.jpg",
      " https://res.cloudinary.com/demo-cloud/image/upload/v1/abc.jpg",
      "https://res.cloudinary.com/demo-cloud/image/upload/v1/abc.jpg ",
    ]) {
      expect(
        matchesCloudinaryUrlAndHandle(url, "abc", CLOUD_NAME),
        JSON.stringify(url),
      ).toBe(false);
    }
  });
});

describe("extractUploadThingFileKey", () => {
  it("extracts keys from ufs.sh, single-label subdomains, and utfs.io", () => {
    expect(extractUploadThingFileKey("https://ufs.sh/f/abc123")).toBe("abc123");
    expect(extractUploadThingFileKey("https://my-app.ufs.sh/f/abc_123")).toBe(
      "abc_123",
    );
    expect(extractUploadThingFileKey("https://utfs.io/f/key-1")).toBe("key-1");
    expect(extractUploadThingFileKey("https://ufs.sh/f/abc%20def")).toBe(
      "abc def",
    );
  });

  it("rejects wrong paths, query/hash, encoded separators, traversal, and bad hosts", () => {
    for (const url of [
      "https://ufs.sh/f/abc?x=1",
      "https://ufs.sh/f/abc?",
      "https://ufs.sh/f/abc#frag",
      "https://ufs.sh/f/abc#",
      "https://ufs.sh/f/ab\nc",
      "https://ufs.sh/f/ab\rc",
      "https://ufs.sh/f/ab\tc",
      " https://ufs.sh/f/abc",
      "https://ufs.sh/f/abc ",
      "https://ufs.sh/f/a/b",
      "https://ufs.sh/f/abc/",
      "https://ufs.sh/f/",
      "https://ufs.sh/g/abc",
      "https://ufs.sh/f/abc%2Fdef",
      "https://ufs.sh/f/%2E%2E",
      "https://ufs.sh/f/%ZZ",
      "http://ufs.sh/f/abc",
      "https://user:pass@ufs.sh/f/abc",
      "https://ufs.sh:8443/f/abc",
      "https://a.b.ufs.sh/f/abc",
      "https://ufs.sh.evil.com/f/abc",
      "https://res.cloudinary.com/demo-cloud/image/upload/abc",
      "not a url",
    ]) {
      expect(extractUploadThingFileKey(url), url).toBeNull();
    }
  });
});

describe("validateYouTubeEvidenceUrl", () => {
  const ID = "dQw4w9WgXcQ";

  it("accepts supported https/http YouTube URL variants", () => {
    for (const url of [
      `https://www.youtube.com/watch?v=${ID}`,
      `https://youtube.com/watch?v=${ID}&t=10s`,
      `https://m.youtube.com/watch?v=${ID}`,
      `https://youtu.be/${ID}`,
      `https://www.youtube.com/embed/${ID}`,
      `https://www.youtube.com/shorts/${ID}`,
      `https://www.youtube.com/v/${ID}`,
      `http://www.youtube.com/watch?v=${ID}`,
    ]) {
      expect(validateYouTubeEvidenceUrl(url), url).toBe(true);
    }
  });

  it("rejects invalid ids, hosts, credentials, extra segments, and malformed urls", () => {
    for (const url of [
      "https://www.youtube.com/watch?v=short",
      `https://www.youtube.com/watch?v=${ID}x`,
      "https://www.youtube.com/watch?v=dQw4w9WgXc!",
      `https://youtu.be/${ID}/extra`,
      `https://youtu.be/short`,
      `https://www.youtube.com/embed/${ID}/extra`,
      `https://www.youtube.com/channel/${ID}`,
      `https://music.youtube.com/watch?v=${ID}`,
      `https://youtube.com.evil.com/watch?v=${ID}`,
      `https://youtu.be.evil.com/${ID}`,
      `https://user:pass@www.youtube.com/watch?v=${ID}`,
      `https://www.youtube.com/watch`,
      "not a url",
      "",
    ]) {
      expect(validateYouTubeEvidenceUrl(url), url).toBe(false);
    }
  });
});

describe("validateTreeEvidenceMedia", () => {
  const validCloudinaryUrl =
    "https://res.cloudinary.com/demo-cloud/image/upload/v1/my.photo.v1";

  it("validates VIDEO evidence against YouTube URLs", () => {
    const valid: TreeEvidenceMediaInput = {
      type: "VIDEO",
      url: "https://youtu.be/dQw4w9WgXcQ",
      handle: null,
    };
    expect(validateTreeEvidenceMedia(valid, CLOUD_NAME)).toEqual({ ok: true });

    const invalid: TreeEvidenceMediaInput = {
      type: "VIDEO",
      url: "https://example.com/video",
      handle: null,
    };
    expect(validateTreeEvidenceMedia(invalid, CLOUD_NAME)).toEqual({
      ok: false,
      message: "Invalid YouTube URL",
    });
  });

  it("validates IMAGE evidence against the cloudinary URL and handle (including .webp)", () => {
    expect(
      validateTreeEvidenceMedia(
        { type: "IMAGE", url: validCloudinaryUrl, handle: "my.photo.v1" },
        CLOUD_NAME,
      ),
    ).toEqual({ ok: true });

    expect(
      validateTreeEvidenceMedia(
        {
          type: "IMAGE",
          url: "https://res.cloudinary.com/demo-cloud/image/upload/v1/my.photo.v1.webp",
          handle: "my.photo.v1",
        },
        CLOUD_NAME,
      ),
    ).toEqual({ ok: true });
  });

  it("rejects whitespace-padded IMAGE handles to preserve exact DB handle matching", () => {
    expect(
      validateTreeEvidenceMedia(
        { type: "IMAGE", url: validCloudinaryUrl, handle: "  my.photo.v1  " },
        CLOUD_NAME,
      ),
    ).toEqual({
      ok: false,
      message: "Invalid image evidence URL or handle",
    });
  });

  it("rejects unsupported media types symmetrically", () => {
    expect(
      validateTreeEvidenceMedia(
        {
          type: "AUDIO" as TreeEvidenceMediaInput["type"],
          url: validCloudinaryUrl,
          handle: "my.photo.v1",
        },
        CLOUD_NAME,
      ),
    ).toEqual({
      ok: false,
      message: "Invalid image evidence URL or handle",
    });
  });

  it("accepts Dynamic Folder public_ids without an asset_folder prefix", () => {
    expect(
      validateTreeEvidenceMedia(
        {
          type: "IMAGE",
          url: "https://res.cloudinary.com/demo-cloud/image/upload/v1/generated_id-42",
          handle: "generated_id-42",
        },
        CLOUD_NAME,
      ),
    ).toEqual({ ok: true });
  });

  it("rejects missing, blank, unsafe, mismatched, non-cloudinary, and wrong-cloud images", () => {
    const cases: TreeEvidenceMediaInput[] = [
      { type: "IMAGE", url: validCloudinaryUrl, handle: undefined },
      { type: "IMAGE", url: validCloudinaryUrl, handle: null },
      { type: "IMAGE", url: validCloudinaryUrl, handle: "   " },
      {
        type: "IMAGE",
        url: validCloudinaryUrl,
        handle: "mitimara/tree-evidence/../../victim",
      },
      {
        type: "IMAGE",
        url: validCloudinaryUrl,
        handle: "different-handle",
      },
      {
        type: "IMAGE",
        url: "https://ufs.sh/f/abc123",
        handle: "abc123",
      },
    ];

    for (const input of cases) {
      expect(validateTreeEvidenceMedia(input, CLOUD_NAME)).toEqual({
        ok: false,
        message: "Invalid image evidence URL or handle",
      });
    }

    expect(
      validateTreeEvidenceMedia(
        { type: "IMAGE", url: validCloudinaryUrl, handle: "my.photo.v1" },
        "other-cloud",
      ),
    ).toEqual({
      ok: false,
      message: "Invalid image evidence URL or handle",
    });
  });
});

describe("buildMediaDeleteEventId", () => {
  it("builds provider-neutral event ids from provider and handle", () => {
    expect(
      buildMediaDeleteEventId("cloudinary", "mitimara/tree-evidence/tree-1/abc"),
    ).toBe("media/file.delete:cloudinary:mitimara/tree-evidence/tree-1/abc");
    expect(buildMediaDeleteEventId("uploadthing", "abc123")).toBe(
      "media/file.delete:uploadthing:abc123",
    );
  });

  it("appends a trimmed dedupeKey so rejected and committed deletes do not collide", () => {
    expect(
      buildMediaDeleteEventId("cloudinary", "shared-handle", "rejected:tree-1"),
    ).toBe("media/file.delete:cloudinary:shared-handle:rejected:tree-1");
    expect(
      buildMediaDeleteEventId("cloudinary", "shared-handle", "evidence:ev-1"),
    ).toBe("media/file.delete:cloudinary:shared-handle:evidence:ev-1");
    expect(buildMediaDeleteEventId("cloudinary", "shared-handle", "   ")).toBe(
      "media/file.delete:cloudinary:shared-handle",
    );
  });
});

describe("planTreeEvidenceDeletion", () => {
  const validCloudinaryUrl =
    "https://res.cloudinary.com/demo-cloud/image/upload/v1/my.photo.v1";

  it("ignores non-image evidence even with matching handles", () => {
    expect(
      planTreeEvidenceDeletion(
        {
          type: "VIDEO",
          url: "https://youtu.be/dQw4w9WgXcQ",
          handle: "abc123",
        },
        CLOUD_NAME,
      ),
    ).toEqual({ action: "ignore", reason: "not_image" });
  });

  it("ignores missing, blank, or unsafe handles as missing_handle", () => {
    for (const handle of [undefined, null, "", "   ", "../x", "a//b", "/abc"]) {
      expect(
        planTreeEvidenceDeletion(
          { type: "IMAGE", url: validCloudinaryUrl, handle },
          CLOUD_NAME,
        ),
        String(handle),
      ).toEqual({ action: "ignore", reason: "missing_handle" });
    }
  });

  it("ignores unparseable urls as invalid_url", () => {
    expect(
      planTreeEvidenceDeletion(
        { type: "IMAGE", url: "not a url", handle: "abc" },
        CLOUD_NAME,
      ),
    ).toEqual({ action: "ignore", reason: "invalid_url" });
  });

  it("ignores unmanaged providers as unmanaged_url", () => {
    expect(
      planTreeEvidenceDeletion(
        { type: "IMAGE", url: "https://example.com/photo.jpg", handle: "abc" },
        CLOUD_NAME,
      ),
    ).toEqual({ action: "ignore", reason: "unmanaged_url" });
    expect(
      planTreeEvidenceDeletion(
        {
          type: "IMAGE",
          url: "https://evil.com/?q=ufs.sh/f/abc",
          handle: "abc",
        },
        CLOUD_NAME,
      ),
    ).toEqual({ action: "ignore", reason: "unmanaged_url" });
  });

  it("ignores Cloudinary handle mismatches and wrong clouds as handle_mismatch", () => {
    expect(
      planTreeEvidenceDeletion(
        { type: "IMAGE", url: validCloudinaryUrl, handle: "other" },
        CLOUD_NAME,
      ),
    ).toEqual({ action: "ignore", reason: "handle_mismatch" });
    expect(
      planTreeEvidenceDeletion(
        { type: "IMAGE", url: validCloudinaryUrl, handle: "my.photo.v1" },
        "other-cloud",
      ),
    ).toEqual({ action: "ignore", reason: "handle_mismatch" });
    expect(
      planTreeEvidenceDeletion(
        {
          type: "IMAGE",
          url: `${validCloudinaryUrl}?x=1`,
          handle: "my.photo.v1",
        },
        CLOUD_NAME,
      ),
    ).toEqual({ action: "ignore", reason: "handle_mismatch" });
  });

  it("ignores UploadThing key mismatches and malformed paths as handle_mismatch", () => {
    expect(
      planTreeEvidenceDeletion(
        { type: "IMAGE", url: "https://ufs.sh/f/abc123", handle: "other" },
        CLOUD_NAME,
      ),
    ).toEqual({ action: "ignore", reason: "handle_mismatch" });
    expect(
      planTreeEvidenceDeletion(
        {
          type: "IMAGE",
          url: "https://ufs.sh/f/abc123?x=1",
          handle: "abc123",
        },
        CLOUD_NAME,
      ),
    ).toEqual({ action: "ignore", reason: "handle_mismatch" });
  });

  it("plans Cloudinary deletion with a fresh provider-neutral event", () => {
    const plan = planTreeEvidenceDeletion(
      { type: "IMAGE", url: validCloudinaryUrl, handle: "my.photo.v1" },
      CLOUD_NAME,
    );
    const expected: EvidenceDeletionPlanExpected = {
      action: "delete",
      event: {
        id: "media/file.delete:cloudinary:my.photo.v1",
        name: "media/file.delete",
        data: {
          provider: "cloudinary",
          handle: "my.photo.v1",
          resourceType: "image",
        },
      },
    };
    expect(plan).toEqual(expected);
  });

  it("plans UploadThing deletion for ufs.sh, subdomain, and utfs.io URLs", () => {
    for (const url of [
      "https://ufs.sh/f/abc123",
      "https://my-app.ufs.sh/f/abc123",
      "https://utfs.io/f/abc123",
    ]) {
      const plan = planTreeEvidenceDeletion(
        { type: "IMAGE", url, handle: "abc123" },
        CLOUD_NAME,
      );
      const expected: EvidenceDeletionPlanExpected = {
        action: "delete",
        event: {
          id: "media/file.delete:uploadthing:abc123",
          name: "media/file.delete",
          data: {
            provider: "uploadthing",
            handle: "abc123",
            resourceType: "image",
          },
        },
      };
      expect(plan, url).toEqual(expected);
    }
  });

  it("ignores whitespace-padded handles as missing_handle to preserve exact DB handle matching", () => {
    const plan = planTreeEvidenceDeletion(
      { type: "IMAGE", url: validCloudinaryUrl, handle: "  my.photo.v1  " },
      CLOUD_NAME,
    );
    expect(plan).toEqual({ action: "ignore", reason: "missing_handle" });
  });
});

type EvidenceDeletionPlanExpected = Readonly<{
  action: "delete";
  event: MediaDeleteEvent;
}>;

// Compile-time sanity checks for exported types used by later tasks.
const _signParamsCheck: CloudinarySignParams = {
  timestamp: "1",
  source: "uw",
  upload_preset: "mitimara",
};
void _signParamsCheck;
