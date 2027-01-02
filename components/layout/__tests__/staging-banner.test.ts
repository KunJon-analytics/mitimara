import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const navigation = vi.hoisted(() => ({
  pathname: "/groves/lagos-canopy",
}));

vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
}));

import { StagingBanner } from "@/components/layout/staging-banner";
import { STAGING_BANNER_TEXT } from "@/lib/seo/environment";

const ORIGINAL_ENV = {
  VERCEL_ENV: process.env.VERCEL_ENV,
  NEXT_PUBLIC_SITE_ENV: process.env.NEXT_PUBLIC_SITE_ENV,
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
};

function setEnv(overrides: {
  VERCEL_ENV?: string;
  NEXT_PUBLIC_SITE_ENV?: string;
  NEXT_PUBLIC_APP_URL?: string;
}) {
  process.env.VERCEL_ENV = overrides.VERCEL_ENV;
  process.env.NEXT_PUBLIC_SITE_ENV = overrides.NEXT_PUBLIC_SITE_ENV;
  process.env.NEXT_PUBLIC_APP_URL = overrides.NEXT_PUBLIC_APP_URL;
  for (const key of [
    "VERCEL_ENV",
    "NEXT_PUBLIC_SITE_ENV",
    "NEXT_PUBLIC_APP_URL",
  ] as const) {
    if (process.env[key] === undefined) {
      delete process.env[key];
    }
  }
}

describe("StagingBanner", () => {
  beforeEach(() => {
    navigation.pathname = "/groves/lagos-canopy";
  });

  afterEach(() => {
    setEnv(ORIGINAL_ENV);
  });

  it("renders the banner when staging is computed on the server from VERCEL_ENV=preview", () => {
    setEnv({
      VERCEL_ENV: "preview",
      NEXT_PUBLIC_SITE_ENV: "production",
      NEXT_PUBLIC_APP_URL: "https://www.mitimara.com",
    });
    const html = renderToStaticMarkup(createElement(StagingBanner));
    expect(html).toContain(STAGING_BANNER_TEXT);
    expect(html).toContain('role="status"');
  });

  it("renders nothing when the server computes a production environment", () => {
    setEnv({
      VERCEL_ENV: "production",
      NEXT_PUBLIC_SITE_ENV: "production",
      NEXT_PUBLIC_APP_URL: "https://www.mitimara.com",
    });
    expect(renderToStaticMarkup(createElement(StagingBanner))).toBe("");
  });

  it("suppresses the banner on /embed/* even when isStaging is true", async () => {
    setEnv({
      VERCEL_ENV: "preview",
      NEXT_PUBLIC_APP_URL: "https://testnet.mitimara.com",
    });
    navigation.pathname = "/embed/groves/lagos-canopy";
    const html = renderToStaticMarkup(createElement(StagingBanner));
    expect(html).toBe("");

    const { StagingBannerFrame } = await import(
      "@/components/layout/staging-banner-frame"
    );
    expect(
      renderToStaticMarkup(
        createElement(StagingBannerFrame, {
          isStaging: true,
          label: STAGING_BANNER_TEXT,
        }),
      ),
    ).toBe("");

    navigation.pathname = "/embed";
    expect(
      renderToStaticMarkup(
        createElement(StagingBannerFrame, {
          isStaging: true,
          label: STAGING_BANNER_TEXT,
        }),
      ),
    ).toBe("");
  });

  it("keeps StagingBanner a Server Component that passes server-computed staging state to the client frame", () => {
    const serverSource = readFileSync(
      resolve(process.cwd(), "components/layout/staging-banner.tsx"),
      "utf8",
    );
    const frameSource = readFileSync(
      resolve(process.cwd(), "components/layout/staging-banner-frame.tsx"),
      "utf8",
    );

    expect(serverSource).not.toContain('"use client"');
    expect(serverSource).toContain("isStagingRuntime()");
    expect(serverSource).toContain("<StagingBannerFrame");
    expect(frameSource).toContain('"use client"');
    expect(frameSource).toContain('pathname === "/embed"');
    expect(frameSource).toContain("pathname?.startsWith(\"/embed/\")");
  });
});
