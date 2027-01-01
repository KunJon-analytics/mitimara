import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BountyModeBadge } from "../_components/bounty-mode-badge";

const renderBadge = (mode: "QUICK_PLANTING" | "SURVIVAL_ESCROW") =>
  renderToStaticMarkup(createElement(BountyModeBadge, { mode }));

describe("BountyModeBadge", () => {
  it("renders Quick Planting copy for QUICK_PLANTING bounties", () => {
    const html = renderBadge("QUICK_PLANTING");

    expect(html).toContain("Quick Planting");
    expect(html).not.toContain("Living Forest · Survival Escrow");
  });

  it("renders Living Forest · Survival Escrow copy for SURVIVAL_ESCROW bounties", () => {
    const html = renderBadge("SURVIVAL_ESCROW");

    expect(html).toContain("Living Forest · Survival Escrow");
    expect(html).not.toContain(">Quick Planting<");
  });
});
