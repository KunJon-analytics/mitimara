import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (relativePath: string) =>
  readFileSync(resolve(process.cwd(), relativePath), "utf8");

describe("overlay overflow safeguards", () => {
  it("dialog content caps height and width and scrolls instead of overflowing", () => {
    const source = read("components/ui/dialog.tsx");
    const contentMatch = source.match(/<DialogPrimitive\.Content[\s\S]*?className=\{cn\(([\s\S]*?)\)\}/);
    expect(contentMatch).not.toBeNull();
    const classes = contentMatch?.[1] ?? "";
    expect(classes).toContain("max-h-[calc(100dvh-2rem)]");
    expect(classes).toContain("w-[calc(100vw-2rem)]");
    expect(classes).toContain("overflow-y-auto");
    expect(classes).toContain("overscroll-contain");

    const closeIndex = source.indexOf("<DialogPrimitive.Close");
    expect(closeIndex).toBeGreaterThan(-1);
    const closeWrapperStart = source.lastIndexOf("<div", closeIndex);
    expect(closeWrapperStart).toBeGreaterThan(-1);
    const closeWrapper = source.slice(closeWrapperStart, closeIndex);
    expect(closeWrapper).toContain("sticky");
    expect(closeWrapper).toContain("top-0");

    const childrenIndex = source.indexOf("{children}");
    expect(childrenIndex).toBeGreaterThan(closeIndex);

    const headerMatch = source.match(
      /const DialogHeader =[\s\S]*?DialogHeader\.displayName/,
    );
    expect(headerMatch?.[0] ?? "").toContain("pr-10");
  });

  it("drawer content caps height and keeps header/close outside the scroll region", () => {
    const source = read("components/ui/drawer.tsx");
    const contentStart = source.indexOf("<DrawerPrimitive.Content");
    const contentEnd = source.indexOf("</DrawerPrimitive.Content>");
    expect(contentStart).toBeGreaterThan(-1);
    expect(contentEnd).toBeGreaterThan(contentStart);
    const content = source.slice(contentStart, contentEnd);

    expect(content).toContain("max-h-[90dvh]");
    const closeIndex = content.indexOf("</DrawerPrimitive.Close>");
    const scrollIndex = content.indexOf("overflow-y-auto");
    expect(closeIndex).toBeGreaterThan(-1);
    expect(scrollIndex).toBeGreaterThan(closeIndex);

    const headerMatch = source.match(
      /const DrawerHeader =[\s\S]*?DrawerHeader\.displayName/,
    );
    expect(headerMatch?.[0] ?? "").toContain("px-12");
    expect(headerMatch?.[0] ?? "").toContain("sm:pr-12");
  });

  it("sheet, popover, and dropdown menu primitives cap height and scroll", () => {
    const sheet = read("components/ui/sheet.tsx");
    expect(sheet).toContain("max-h-[100dvh]");
    expect(sheet).toContain("overflow-y-auto");

    const popover = read("components/ui/popover.tsx");
    expect(popover).toContain(
      "max-h-[var(--radix-popover-content-available-height)]",
    );
    expect(popover).toContain("overflow-y-auto");
    expect(popover).toContain("max-w-[calc(100vw-1rem)]");

    const dropdown = read("components/ui/dropdown-menu.tsx");
    const subContentStart = dropdown.indexOf("const DropdownMenuSubContent");
    const subContentEnd = dropdown.indexOf(
      "DropdownMenuSubContent.displayName",
    );
    const subContent = dropdown.slice(subContentStart, subContentEnd);
    expect(subContent).toContain(
      "max-h-[var(--radix-dropdown-menu-content-available-height)]",
    );
    expect(subContent).toContain("overflow-y-auto");

    const contentStart = dropdown.indexOf("const DropdownMenuContent");
    const contentEnd = dropdown.indexOf("DropdownMenuContent.displayName");
    const content = dropdown.slice(contentStart, contentEnd);
    expect(content).toContain(
      "max-h-[var(--radix-dropdown-menu-content-available-height)]",
    );
    expect(content).toContain("overflow-y-auto");
  });

  it.each([
    "app/app/(geo-needed)/plant-tree/_components/plant-tree-info.tsx",
    "app/app/(geo-needed)/verify-tree/_components/verify-tree-info.tsx",
  ])("%s renders guide prose inside a scroll-safe credenza", (file) => {
    const source = read(file);
    expect(source).toContain("GuideProse");
    expect(source).not.toContain("ContentContainer");
    expect(source).toContain("CredenzaDescription");
    expect(source).toContain("CredenzaClose");
    expect(source).toContain('className="sm:max-w-2xl"');
  });
});
