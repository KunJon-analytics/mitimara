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

import { PublicTreesNearbyBanner } from "../public-trees-nearby-banner";

const BANNER_PATH =
  "app/(marketing)/trees/_components/public-trees-nearby-banner.tsx";

const read = (relativePath: string) =>
  readFileSync(resolve(process.cwd(), relativePath), "utf8");

type BannerProps = React.ComponentProps<typeof PublicTreesNearbyBanner>;

const decodeHtmlEntities = (html: string) =>
  html
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

const renderBanner = (overrides: Partial<BannerProps> = {}) =>
  decodeHtmlEntities(
    renderToStaticMarkup(
      createElement(PublicTreesNearbyBanner, {
        interactive: true,
        hasLocation: true,
        nearbyVerifiableCount: 0,
        closestDistanceLabel: null,
        treesCount: 0,
        radius: 25,
        ...overrides,
      }),
    ),
  );

const expectAdoptionActions = (html: string) => {
  expect(html).toContain("Adopt a Tree");
  expect(html).toContain('href="/donate#adopt"');
  expect(html).toContain("Guard a Hex");
  expect(html).toContain('href="/trees?view=map&mode=adopt-hex"');
  expect(html).toContain("Ask Mara");
};

describe("PublicTreesNearbyBanner empty and no-verifiable states", () => {
  it("offers Adopt, Guard a Hex, and Ask Mara in the empty state", () => {
    const html = renderBanner();

    expect(html).toContain("No trees pinned within");
    expect(html).toContain("Plant the First Tree");
    expectAdoptionActions(html);
  });

  it("omits the Show All Global Trees button when onShowAllTrees is undefined", () => {
    const html = renderBanner();
    const source = read(BANNER_PATH);

    expect(html).not.toContain("Show All Global Trees");
    expect(source).not.toContain("disabled={!onShowAllTrees}");
    expect(source).not.toContain("disabled:pointer-events-none");
  });

  it("renders an enabled Show All Global Trees button that calls onShowAllTrees when provided", () => {
    const onShowAllTrees = vi.fn();
    const html = renderBanner({ onShowAllTrees });
    const source = read(BANNER_PATH);

    expect(html).toContain("Show All Global Trees");
    expect(source).toContain("onClick={onShowAllTrees}");
    expect(source).not.toContain("disabled={!onShowAllTrees}");
  });

  it("offers Adopt, Guard a Hex, and Ask Mara in the no-verifiable-trees state", () => {
    const html = renderBanner({ treesCount: 7, nearbyVerifiableCount: 0 });

    expect(html).toContain("No trees within");
    expect(html).toContain("Plant a Tree Here");
    expectAdoptionActions(html);
  });

  it("keeps Check Nearest Tree alongside adoption options when nearby trees need a check", () => {
    const html = renderBanner({ treesCount: 3, nearbyVerifiableCount: 2 });

    expect(html).toContain("Check Nearest Tree");
    expectAdoptionActions(html);
  });

  it("wires Ask Mara to the shared open event from a real button", () => {
    const source = read(BANNER_PATH);

    expect(source.startsWith('"use client"')).toBe(true);
    expect(source).toContain(
      'import { OPEN_MARA_EVENT } from "@/components/chat/events";',
    );
    expect(source).toContain(
      "window.dispatchEvent(new Event(OPEN_MARA_EVENT))",
    );
    expect(source).toMatch(/<Button[\s\S]*?type="button"[\s\S]*?Ask Mara/);
  });
});
