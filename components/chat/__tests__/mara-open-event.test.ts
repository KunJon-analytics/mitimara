import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ pathname: "/" }));

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname,
}));

vi.mock("next/dynamic", () => ({
  default: () => function DynamicChatSupportStub() {
    return null;
  },
}));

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

import ChatSupportLauncher from "../chat-support-launcher";
import { OPEN_MARA_EVENT } from "../events";
import MaraSpotlight from "@/components/marketing/home/mara-spotlight";

const read = (relativePath: string) =>
  readFileSync(resolve(process.cwd(), relativePath), "utf8");

describe("OPEN_MARA_EVENT contract", () => {
  it("exports the shared mitimara:open-mara event name from components/chat/events.ts", () => {
    expect(OPEN_MARA_EVENT).toBe("mitimara:open-mara");

    for (const file of [
      "components/chat/chat-support-launcher.tsx",
      "components/chat/chat-support.tsx",
      "components/marketing/home/mara-spotlight.tsx",
    ]) {
      expect(read(file), file).toContain("OPEN_MARA_EVENT");
    }
  });

  it("ChatSupportLauncher opens Mara on first mitimara:open-mara event and cleans up", () => {
    const source = read("components/chat/chat-support-launcher.tsx");

    expect(source).toContain('import { OPEN_MARA_EVENT } from "./events";');
    expect(source).toContain("window.addEventListener(OPEN_MARA_EVENT");
    expect(source).toContain("window.removeEventListener(OPEN_MARA_EVENT");
    expect(source).toMatch(/setHasOpened\(true\)/);
    expect(source).toMatch(/return\s*\(\)\s*=>\s*window\.removeEventListener/);
  });

  it("ChatSupport reopens after close for both guests and signed-in users", () => {
    const source = read("components/chat/chat-support.tsx");

    expect(source).toContain('import { OPEN_MARA_EVENT } from "./events";');
    expect(source).toContain("window.addEventListener(OPEN_MARA_EVENT");
    expect(source).toContain("window.removeEventListener(OPEN_MARA_EVENT");
    expect(source).toMatch(/const handleOpenMara = \(\) => setIsOpen\(true\)/);
    expect(source).toMatch(
      /useEffect\(\(\) => \{[\s\S]*?window\.addEventListener\(OPEN_MARA_EVENT[\s\S]*?\}, \[\]\);/,
    );
    expect(source).not.toMatch(
      /addEventListener\(OPEN_MARA_EVENT[\s\S]{0,120}isLoggedIn/,
    );
  });
});

describe("ChatSupportLauncher embed suppression", () => {
  it("renders the Mara launcher on the public home route", () => {
    mocks.pathname = "/";
    const html = renderToStaticMarkup(createElement(ChatSupportLauncher));
    expect(html).toContain('aria-label="Open Mara Assistant"');
  });

  it("is not rendered on /embed and /embed/* routes", () => {
    for (const pathname of ["/embed", "/embed/groves/demo"]) {
      mocks.pathname = pathname;
      const html = renderToStaticMarkup(createElement(ChatSupportLauncher));
      expect(html, pathname).toBe("");
    }

    const source = read("components/chat/chat-support-launcher.tsx");
    expect(source).toContain('pathname === "/embed"');
    expect(source).toContain('pathname.startsWith("/embed/")');
  });
});

describe("MaraSpotlight", () => {
  it("dispatches the shared event from a real button and links to Docs and recommendations", () => {
    const source = read("components/marketing/home/mara-spotlight.tsx");
    expect(source.startsWith('"use client"')).toBe(true);
    expect(source).toContain(
      'import { OPEN_MARA_EVENT } from "@/components/chat/events";',
    );
    expect(source).toContain("window.dispatchEvent(new Event(OPEN_MARA_EVENT))");
    expect(source).toContain('href="/docs"');
    expect(source).toContain('href="/app/my-recommendations"');
    expect(source).not.toContain("disabled");

    const html = renderToStaticMarkup(createElement(MaraSpotlight));
    expect(html).toContain("Ask Mara AI");
    expect(html).toContain("AI Tree Recommender");
    expect(html).toContain('href="/docs"');
    expect(html).toContain('href="/app/my-recommendations"');
  });
});
