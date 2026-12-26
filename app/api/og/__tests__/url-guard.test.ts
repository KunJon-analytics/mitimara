import { describe, expect, it } from "vitest";

import {
  classifyOgImageInput,
  detectImageMimeFromBytes,
  resolveSafeOgImageUrl,
} from "@/app/api/og/url-guard";

const BASE = "https://mitimara.com";
const FALLBACK = "assets/og/dashboard.png";

describe("classifyOgImageInput", () => {
  it("classifies safe local asset paths as local", () => {
    expect(
      classifyOgImageInput("assets/og/blog/post.png", FALLBACK, BASE),
    ).toEqual({
      kind: "local",
      relativePath: "assets/og/blog/post.png",
    });
    expect(
      classifyOgImageInput("/assets/og/blog/crypto-initiative.jpg", FALLBACK, BASE),
    ).toEqual({
      kind: "local",
      relativePath: "assets/og/blog/crypto-initiative.jpg",
    });
    expect(
      classifyOgImageInput("https://mitimara.com/assets/og/legal.png", FALLBACK, BASE),
    ).toEqual({
      kind: "local",
      relativePath: "assets/og/legal.png",
    });
  });

  it("allows https res.cloudinary.com URLs without userinfo or non-default port as remote", () => {
    expect(
      classifyOgImageInput(
        "https://res.cloudinary.com/demo/image/upload/tree.jpg",
        FALLBACK,
        BASE,
      ),
    ).toEqual({
      kind: "remote",
      url: "https://res.cloudinary.com/demo/image/upload/tree.jpg",
    });
  });

  it("falls back for traversal, encoded traversal, backslashes, userinfo, non-443 ports, spoofing, and bad extensions", () => {
    const expected = { kind: "local" as const, relativePath: FALLBACK };
    expect(classifyOgImageInput("assets/og/../secret.png", FALLBACK, BASE)).toEqual(expected);
    expect(classifyOgImageInput("assets/og/%2e%2e/secret.png", FALLBACK, BASE)).toEqual(expected);
    expect(classifyOgImageInput("assets/og/%2E%2E/secret.png", FALLBACK, BASE)).toEqual(expected);
    expect(classifyOgImageInput("assets\\og\\dashboard.png", FALLBACK, BASE)).toEqual(expected);
    expect(classifyOgImageInput("assets/og/file.svg", FALLBACK, BASE)).toEqual(expected);
    expect(classifyOgImageInput("fonts/CalSans-SemiBold.ttf", FALLBACK, BASE)).toEqual(expected);
    expect(classifyOgImageInput("https://user:pass@res.cloudinary.com/demo/x.png", FALLBACK, BASE)).toEqual(expected);
    expect(classifyOgImageInput("https://res.cloudinary.com:8443/demo/x.png", FALLBACK, BASE)).toEqual(expected);
    expect(classifyOgImageInput("https://res.cloudinary.com.evil.com/demo/x.png", FALLBACK, BASE)).toEqual(expected);
    expect(classifyOgImageInput("http://res.cloudinary.com/demo/x.png", FALLBACK, BASE)).toEqual(expected);
    expect(classifyOgImageInput("//evil.com/x.png", FALLBACK, BASE)).toEqual(expected);
    expect(classifyOgImageInput("data:image/png;base64,abc", FALLBACK, BASE)).toEqual(expected);
    expect(classifyOgImageInput("javascript:alert(1)", FALLBACK, BASE)).toEqual(expected);
    expect(classifyOgImageInput("assets/og/bad\0.png", FALLBACK, BASE)).toEqual(expected);
  });
});

describe("resolveSafeOgImageUrl", () => {
  it("resolves local and remote inputs to safe URLs", () => {
    expect(
      resolveSafeOgImageUrl("assets/og/blog/post.png", FALLBACK, BASE),
    ).toBe("https://mitimara.com/assets/og/blog/post.png");
    expect(
      resolveSafeOgImageUrl("https://evil.com/x.png", FALLBACK, BASE),
    ).toBe("https://mitimara.com/assets/og/dashboard.png");
  });
});

describe("detectImageMimeFromBytes", () => {
  it("detects PNG, JPEG, and WebP from magic bytes and returns null otherwise", () => {
    expect(
      detectImageMimeFromBytes(
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
      ),
    ).toBe("image/png");
    expect(
      detectImageMimeFromBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])),
    ).toBe("image/jpeg");
    expect(
      detectImageMimeFromBytes(
        new Uint8Array([
          0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42,
          0x50,
        ]),
      ),
    ).toBe("image/webp");
    expect(detectImageMimeFromBytes(new Uint8Array([0x00, 0x01, 0x02]))).toBeNull();
  });
});
