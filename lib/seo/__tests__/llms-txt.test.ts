import { describe, expect, it } from "vitest";

import { ACTIVE_COUNTRIES } from "@/config/site";
import {
  STARTER_POINTS,
  epochEconomyConfig,
  epochShareWeights,
  getVerificationQuorum,
  localBountyLogicConfig,
  operationalPointsConfig,
  subscriptionConfig,
  survivalEscrowConfig,
  survivalWindowConfig,
  treeLogicConfig,
  verificationV2Config,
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
          summary: "Complete local physical checks.",
        },
      ],
    });

    expect(text).toContain("# MitiMara");
    expect(text).toContain(`${ACTIVE_COUNTRIES} countries`);
    expect(text).toContain(
      `${epochShareWeights.planting} / ${epochShareWeights.survival90d} / ${epochShareWeights.survival365d}`,
    );
    expect(text).toContain(
      `Days ${survivalWindowConfig.day90OpenDays}–${survivalWindowConfig.day90CloseDays}`,
    );
    expect(text).toContain(
      `Days ${survivalWindowConfig.day365OpenDays}–${survivalWindowConfig.day365CloseDays}`,
    );
    expect(text).toContain(
      `${verificationV2Config.maxPhysicalVerifyMeters} m`,
    );
    expect(text).toContain(
      `${treeLogicConfig.maxVerifierDistance} km discovery`,
    );
    expect(text).toContain(
      `${getVerificationQuorum(verificationV2Config.juryQuorumMaxVerifications)}-of-${verificationV2Config.juryQuorumMaxVerifications}`,
    );
    expect(text).toContain(`${verificationV2Config.localVerificationWindowDays} days`);
    expect(text).toContain("70/5/5/20");
    expect(text).toContain(`${epochEconomyConfig.epochDurationDays}-day`);
    expect(text).toContain(
      `${epochEconomyConfig.minActivePotPi.toFixed(2)} Pi`,
    );
    expect(text).toContain(`${epochEconomyConfig.minClaimPi} Pi`);
    expect(text).toContain(`${epochEconomyConfig.claimExpiryDays}-day`);
    expect(text).toContain(`${epochEconomyConfig.maxPiPerShare.WORK} / ${epochEconomyConfig.maxPiPerShare.POLICING} / ${epochEconomyConfig.maxPiPerShare.REFERRAL}`);
    expect(text).toContain(`+${subscriptionConfig.userPointsPerPi} operational points`);
    expect(text).toContain(`${operationalPointsConfig.supporterDurationDays}d Supporter`);
    expect(text).toContain(`${operationalPointsConfig.supporterFreeAiRecs} free AI Tree Recommendations`);
    expect(text).toContain(`0 Epoch Shares`);
    expect(text).toContain(`starting at ${STARTER_POINTS}`);
    expect(text).toContain(`${operationalPointsConfig.activitySoftCap}`);
    expect(text).toContain(
      `${Math.round(localBountyLogicConfig.tax * 100)}% deposit tax`,
    );
    expect(text).toContain(
      `split ${Math.round(survivalEscrowConfig.trancheFractions.PLANTING * 100)}%`,
    );
    expect(text).toContain(`+${survivalEscrowConfig.day90UnlockOffsetDays}d`);
    expect(text).toContain(`+${survivalEscrowConfig.day365UnlockOffsetDays}d`);
    expect(text).toContain("read-only historical archive");
    expect(text).toContain("https://mitimara.com/trees");
    expect(text).toContain("https://mitimara.com/revenue-pots");
    expect(text).toContain("https://mitimara.com/donate");
    expect(text).toContain("Pi Sign-In");
    expect(text).toContain(
      "[How to Plant a Tree](https://mitimara.com/blog/how-to-plant-a-tree)",
    );
    expect(text).not.toContain("//trees");
    expect(text).not.toContain("+30 pts");
    expect(text).not.toContain("Minimum Points Exchange");
  });
});
