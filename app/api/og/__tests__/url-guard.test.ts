import { describe, expect, it } from "vitest";

import { resolveSafeOgImageUrl } from "@/app/api/og/url-guard";

const BASE = "https://mitimara.com";
const FALLBACK = "assets/og/dashboard.png";

describe("resolveSafeOgImageUrl", () => {
  it("resolves safe relative paths against baseUrl", () => {
    expect(
      resolveSafeOgImageUrl("assets/og/blog/post.png", FALLBACK, BASE),
    ).toBe("https://mitimara.com/assets/og/blog/post.png");
    expect(
      resolveSafeOgImageUrl("/assets/og/blog/post.png", FALLBACK, BASE),
    ).toBe("https://mitimara.com/assets/og/blog/post.png");
  });

  it("allows https Cloudinary and same-origin URLs", () => {
    expect(
      resolveSafeOgImageUrl(
        "https://res.cloudinary.com/demo/image/upload/tree.jpg",
        FALLBACK,
        BASE,
      ),
    ).toBe("https://res.cloudinary.com/demo/image/upload/tree.jpg");
    expect(
      resolveSafeOgImageUrl(
        "https://mitimara.com/assets/og/legal.png",
        FALLBACK,
        BASE,
      ),
    ).toBe("https://mitimara.com/assets/og/legal.png");
  });

  it("rejects SSRF, traversal, http, protocol-relative, and non-https schemes", () => {
    const expected = "https://mitimara.com/assets/og/dashboard.png";
    expect(resolveSafeOgImageUrl("https://evil.com/x.png", FALLBACK, BASE)).toBe(expected);
    expect(resolveSafeOgImageUrl("http://res.cloudinary.com/demo/x.png", FALLBACK, BASE)).toBe(expected);
    expect(resolveSafeOgImageUrl("//evil.com/x.png", FALLBACK, BASE)).toBe(expected);
    expect(resolveSafeOgImageUrl("../secret.png", FALLBACK, BASE)).toBe(expected);
    expect(resolveSafeOgImageUrl("data:image/png;base64,abc", FALLBACK, BASE)).toBe(expected);
    expect(resolveSafeOgImageUrl("javascript:alert(1)", FALLBACK, BASE)).toBe(expected);
    expect(resolveSafeOgImageUrl("", FALLBACK, BASE)).toBe(expected);
    expect(resolveSafeOgImageUrl(null, FALLBACK, BASE)).toBe(expected);
  });
});
