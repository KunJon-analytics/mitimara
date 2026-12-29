import { describe, expect, it } from "vitest";

import { parseMarkdownIntoBlocks } from "../memoized-markdown";

describe("parseMarkdownIntoBlocks", () => {
  it("splits paragraphs on blank lines", () => {
    const markdown = "First paragraph.\n\nSecond paragraph.\n\n\nThird paragraph.";

    expect(parseMarkdownIntoBlocks(markdown)).toEqual([
      "First paragraph.",
      "Second paragraph.",
      "Third paragraph.",
    ]);
  });

  it("keeps backtick fenced code blocks with blank lines in one block", () => {
    const markdown = [
      "Intro text.",
      "",
      "```ts",
      "const a = 1;",
      "",
      "const b = 2;",
      "```",
      "",
      "Outro text.",
    ].join("\n");

    expect(parseMarkdownIntoBlocks(markdown)).toEqual([
      "Intro text.",
      "```ts\nconst a = 1;\n\nconst b = 2;\n```",
      "Outro text.",
    ]);
  });

  it("keeps tilde fenced code blocks with blank lines in one block", () => {
    const markdown = [
      "~~~",
      "line one",
      "",
      "line two",
      "~~~",
      "",
      "After.",
    ].join("\n");

    expect(parseMarkdownIntoBlocks(markdown)).toEqual([
      "~~~\nline one\n\nline two\n~~~",
      "After.",
    ]);
  });

  it("returns an empty list for blank markdown", () => {
    expect(parseMarkdownIntoBlocks("   \n\n")).toEqual([]);
  });
});
