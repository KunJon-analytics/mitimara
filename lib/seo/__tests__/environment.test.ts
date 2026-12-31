import { describe, expect, it } from "vitest";
import {
  getStagingBannerLabel,
  isStagingEnvironment,
} from "../environment";

describe("isStagingEnvironment", () => {
  it("returns false for production www host with VERCEL_ENV=production", () => {
    expect(
      isStagingEnvironment({
        vercelEnv: "production",
        siteEnv: "production",
        appUrl: "https://www.mitimara.com",
      }),
    ).toBe(false);
  });

  it("returns true for VERCEL_ENV=preview even on a custom domain", () => {
    expect(
      isStagingEnvironment({
        vercelEnv: "preview",
        appUrl: "https://www.mitimara.com",
      }),
    ).toBe(true);
  });

  it("returns true for NEXT_PUBLIC_SITE_ENV=staging", () => {
    expect(
      isStagingEnvironment({
        vercelEnv: "production",
        siteEnv: "staging",
        appUrl: "https://www.mitimara.com",
      }),
    ).toBe(true);
  });

  it("returns true for testnet subdomain URLs", () => {
    expect(
      isStagingEnvironment({
        vercelEnv: "production",
        appUrl: "https://testnet.mitimara.com",
      }),
    ).toBe(true);
  });

  it("returns false for malformed URLs without throwing", () => {
    expect(
      isStagingEnvironment({
        vercelEnv: "production",
        siteEnv: "production",
        appUrl: "not a url",
      }),
    ).toBe(false);
  });
});

describe("getStagingBannerLabel", () => {
  it("returns the exact staging banner copy", () => {
    expect(getStagingBannerLabel()).toBe(
      "Testnet staging preview — data and transactions are for testing.",
    );
  });
});
