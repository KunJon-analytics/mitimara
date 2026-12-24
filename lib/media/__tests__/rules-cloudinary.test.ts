import { describe, expect, it } from "vitest";

import {
  detectMediaProvider,
  extractUploadThingFileKey,
  matchesCloudinaryUrlAndHandle,
} from "@/lib/media/rules";
import { CLOUD_NAME } from "./fixtures";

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
