import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", async () => {
  const React = await import("react");
  return {
    default: ({
      href,
      children,
      ...props
    }: {
      href?: unknown;
      children?: unknown;
      [key: string]: unknown;
    }) =>
      React.createElement(
        "a",
        { href: typeof href === "string" ? href : "#", ...props },
        children as import("react").ReactNode,
      ),
  };
});

import type { RecentVerifiedTree } from "@/lib/queries/types";
import { AdoptionDiscovery } from "../adoption-discovery";

const read = (relativePath: string) =>
  readFileSync(resolve(process.cwd(), relativePath), "utf8");

const decodeHtmlEntities = (html: string) =>
  html
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

const sampleTrees: RecentVerifiedTree[] = [
  {
    id: "tree-abcdef123456",
    latitude: 6.5244,
    longitude: 3.3792,
    h3Res9: "89589c98413ffff",
    zoneCode: "882a100d29fffff",
    isPublicExactPin: false,
    createdAt: new Date("2027-01-01T00:00:00.000Z"),
    planter: { username: "ada" },
    _count: { verifications: 2 },
    mediaEvidence: [{ url: "https://example.com/tree.jpg" }],
    verificationBadge: "Verified Planting",
  },
  {
    id: "tree-999999888888",
    latitude: 6.45,
    longitude: 3.4,
    h3Res9: "89589c9841fffff",
    zoneCode: "882a100d2bfffff",
    isPublicExactPin: true,
    createdAt: new Date("2027-01-02T00:00:00.000Z"),
    planter: { username: "bola" },
    _count: { verifications: 3 },
    mediaEvidence: [],
    verificationBadge: null,
  },
];

describe("AdoptionDiscovery on /donate", () => {
  it("renders anchor-scrolled discovery links and live tree cards", () => {
    const html = decodeHtmlEntities(
      renderToStaticMarkup(
        createElement(AdoptionDiscovery, { trees: sampleTrees }),
      ),
    );

    expect(html).toContain('id="adopt"');
    expect(html).toContain("scroll-mt-20");
    expect(html).toContain('href="/trees?stage=confirmed_planting"');
    expect(html).toContain('href="/trees?view=map&mode=adopt-hex"');
    expect(html).toContain('href="/groves"');
    expect(html).toContain("Explore Sponsor Groves");

    expect(html).toContain("Ready to adopt right now");
    expect(html).toContain("Tree #123456");
    expect(html).toContain("@ada");
    expect(html).toContain("Verified Planting");
    expect(html).toContain("882a100d29fffff");
    expect(html).toContain('href="/trees/tree-abcdef123456"');
    expect(html).toContain("Adopt from");

    expect(html).toContain("Tree #888888");
    expect(html).toContain("@bola");
    expect(html).toContain("Verified");
    expect(html).toContain("6.450, 3.400");
    expect(html).toContain('href="/trees/tree-999999888888"');
  });

  it("hides the live tree grid when no trees are supplied", () => {
    const html = decodeHtmlEntities(
      renderToStaticMarkup(createElement(AdoptionDiscovery, { trees: [] })),
    );

    expect(html).not.toContain("Ready to adopt right now");
    expect(html).not.toContain("Adopt from");
  });
});

describe("donate marketing funnel source guards", () => {
  it("uses calm inline jump links in the donate hero and keeps the KYC guardrail", () => {
    const source = read("app/(marketing)/donate/_components/donate-hero.tsx");

    expect(source).not.toContain("PaymentButton");
    expect(source).toContain("#adopt");
    expect(source).toContain("#one-time-impact");
    expect(source).toContain("Adopt a Tree or Cell");
    expect(source).toContain("Donate or 1 Pi Supporter");
    expect(source).toContain("Pi KYC proves a real person");
    expect(source).toContain("survival escrow prove the work.");
  });

  it("removes duplicate payment buttons from the transparency section", () => {
    const source = read(
      "app/(marketing)/donate/_components/transparency-section.tsx",
    );

    expect(source).not.toContain("PaymentButton");
  });

  it("revalidates the donate page every 300 seconds", () => {
    const source = read("app/(marketing)/donate/page.tsx");
    expect(source).toContain("export const revalidate = 300;");
  });
});
