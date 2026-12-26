import { describe, expect, it } from "vitest";

import { ACTIVE_COUNTRIES } from "@/config/site";
import {
  CUTOFF_VERIFICATIONS,
  MIN_EXCHANGE_POINTS,
  PLANTER_ECOSYSTEM_REWARD,
  REWARD_COOLDOWN_DAYS,
  VERIFIER_ECOSYSTEM_REWARD,
  treeLogicConfig,
} from "@/config/rules";
import { buildLlmsTxt } from "@/lib/seo/llms-txt";

describe("buildLlmsTxt", () => {
  it("builds structured markdown from site config, domain rules, and blog posts", () => {
    const text = buildLlmsTxt({
      baseUrl: "https://mitimara.com/",
      posts: [
        {
          slug: "how-to-plant-a-tree",
          title: "How to Plant a Tree",
          summary: "Plant and geotag real trees.",
        },
        {
          slug: "how-to-verify-a-tree",
          title: "How to Verify a Tree",
          summary: "Complete 2-of-3 local checks.",
        },
      ],
    });

    expect(text).toContain("# MitiMara");
    expect(text).toContain(`${ACTIVE_COUNTRIES} countries`);
    expect(text).toContain(
      `${CUTOFF_VERIFICATIONS}-of-${treeLogicConfig.maxNoOfTreeVerifications}`,
    );
    expect(text).toContain(`${treeLogicConfig.maxVerifierDistance} km`);
    expect(text).toContain(`+${PLANTER_ECOSYSTEM_REWARD}`);
    expect(text).toContain(`+${VERIFIER_ECOSYSTEM_REWARD}`);
    expect(text).toContain(`${MIN_EXCHANGE_POINTS}`);
    expect(text).toContain(`${REWARD_COOLDOWN_DAYS}-day`);
    expect(text).toContain("https://mitimara.com/trees");
    expect(text).toContain("https://mitimara.com/revenue-pots");
    expect(text).toContain("https://mitimara.com/donate");
    expect(text).toContain("Pi Sign-In");
    expect(text).toContain(
      "[How to Plant a Tree](https://mitimara.com/blog/how-to-plant-a-tree)",
    );
    expect(text).not.toContain("//trees");
  });
});
