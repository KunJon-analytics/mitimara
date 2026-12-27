import { describe, expect, it } from "vitest";

import {
  buildMediaDeleteEventId,
  planTreeEvidenceDeletion,
  validateTreeEvidenceMedia,
  validateYouTubeEvidenceUrl,
} from "@/lib/media/rules";
import type {
  CloudinarySignParams,
  MediaDeleteEvent,
  TreeEvidenceMediaInput,
} from "@/lib/media/types";
import { CLOUD_NAME } from "./fixtures";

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
  asset_folder: "mitimara/tree-evidence/tree-123",
};
void _signParamsCheck;
