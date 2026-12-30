import { describe, expect, it } from "vitest";

import { toCloudinaryThumbnailUrl } from "@/lib/media/thumbnail";

describe("toCloudinaryThumbnailUrl", () => {
  it("inserts a thumbnail transformation before a Cloudinary version segment", () => {
    expect(
      toCloudinaryThumbnailUrl(
        "https://res.cloudinary.com/demo/image/upload/v1700000000/trees/oak.jpg",
      ),
    ).toBe(
      "https://res.cloudinary.com/demo/image/upload/c_fill,w_640,h_400,q_auto,f_auto/v1700000000/trees/oak.jpg",
    );
  });

  it("inserts a thumbnail transformation before an unversioned Cloudinary path", () => {
    expect(
      toCloudinaryThumbnailUrl(
        "https://res.cloudinary.com/demo/image/upload/trees/oak.jpg",
      ),
    ).toBe(
      "https://res.cloudinary.com/demo/image/upload/c_fill,w_640,h_400,q_auto,f_auto/trees/oak.jpg",
    );
  });

  it("leaves already-transformed Cloudinary URLs untouched", () => {
    const alreadyTransformed =
      "https://res.cloudinary.com/demo/image/upload/c_fill,w_640,h_400,q_auto,f_auto/v1700000000/trees/oak.jpg";
    expect(toCloudinaryThumbnailUrl(alreadyTransformed)).toBe(
      alreadyTransformed,
    );

    const widthOnly =
      "https://res.cloudinary.com/demo/image/upload/w_200,h_120/v1700000000/trees/oak.jpg";
    expect(toCloudinaryThumbnailUrl(widthOnly)).toBe(widthOnly);
  });

  it("leaves non-Cloudinary HTTPS URLs untouched", () => {
    const utfs = "https://utfs.io/f/abc123/tree.jpg";
    expect(toCloudinaryThumbnailUrl(utfs)).toBe(utfs);

    const unsplash =
      "https://images.unsplash.com/photo-123?auto=format&fit=crop";
    expect(toCloudinaryThumbnailUrl(unsplash)).toBe(unsplash);
  });

  it("supports custom positive integer dimensions and clamps invalid dimensions", () => {
    expect(
      toCloudinaryThumbnailUrl(
        "https://res.cloudinary.com/demo/image/upload/v1/tree.jpg",
        { width: 480, height: 300 },
      ),
    ).toBe(
      "https://res.cloudinary.com/demo/image/upload/c_fill,w_480,h_300,q_auto,f_auto/v1/tree.jpg",
    );

    expect(
      toCloudinaryThumbnailUrl(
        "https://res.cloudinary.com/demo/image/upload/v1/tree.jpg",
        { width: 0, height: -20 },
      ),
    ).toBe(
      "https://res.cloudinary.com/demo/image/upload/c_fill,w_1,h_1,q_auto,f_auto/v1/tree.jpg",
    );
  });

  it("trims whitespace around valid HTTPS URLs", () => {
    expect(
      toCloudinaryThumbnailUrl(
        "  https://res.cloudinary.com/demo/image/upload/v1/tree.jpg  ",
      ),
    ).toBe(
      "https://res.cloudinary.com/demo/image/upload/c_fill,w_640,h_400,q_auto,f_auto/v1/tree.jpg",
    );
  });

  it("returns null for null, empty, invalid, or non-HTTPS inputs", () => {
    expect(toCloudinaryThumbnailUrl(null)).toBeNull();
    expect(toCloudinaryThumbnailUrl(undefined)).toBeNull();
    expect(toCloudinaryThumbnailUrl("")).toBeNull();
    expect(toCloudinaryThumbnailUrl("   ")).toBeNull();
    expect(toCloudinaryThumbnailUrl("not a url")).toBeNull();
    expect(
      toCloudinaryThumbnailUrl(
        "http://res.cloudinary.com/demo/image/upload/v1/tree.jpg",
      ),
    ).toBeNull();
    expect(
      toCloudinaryThumbnailUrl(
        "http://utfs.io/f/abc123/tree.jpg",
      ),
    ).toBeNull();
  });
});
