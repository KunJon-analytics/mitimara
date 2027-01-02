import { describe, expect, it } from "vitest";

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
  it("states the Living Grid thesis, KYC guardrail, and live-vs-roadmap boundary", () => {
    const text = buildLlmsTxt({
      baseUrl: "https://mitimara.com/",
      posts: [],
    });

    expect(text).toContain(
      "Pi's KYC'd-Pioneer, H3-indexed proof and environmental-action network",
    );
    expect(text).toContain("Living Grid");
    expect(text).toContain("survival-escrowed");
    expect(text).toContain(
      "Pi KYC proves personhood, not honesty or proximity",
    );
    expect(text).toContain("Live on Pi Mainnet:");
    expect(text).toContain("Planned roadmap (not live yet)");
    expect(text).toContain("weekly care tasks");
    expect(text).toContain("hex leagues");
    expect(text).toContain("followed-hex alerts");
    expect(text).toContain("sponsor analytics");
    expect(text).toContain("waste, water, and cleanup");
  });

  it("builds structured markdown from site config, domain rules, and blog posts", () => {
    const text = buildLlmsTxt({
      baseUrl: "https://mitimara.com/",
      activeCountries: 12,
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
    expect(text).toContain("Live on Pi Mainnet across 12 countries.");
    expect(text).toContain(
      `${epochShareWeights.planting} / ${epochShareWeights.survival90d} / ${epochShareWeights.survival365d}`,
    );
    expect(text).toContain(
      `${epochShareWeights.localVerifyPlanting} local verify on \`PLANTING\``,
    );
    expect(text).toContain(
      `${epochShareWeights.localVerifySurvival} on \`SURVIVAL_90D\` / \`SURVIVAL_365D\``,
    );
    expect(text).toContain(`${epochShareWeights.juryVerify} jury verify`);
    expect(text).toContain(`${epochShareWeights.honeypotPass} honeypot pass`);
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
    expect(text).toContain(
      `${verificationV2Config.maxPhysicalVerifyMeters} m standard`,
    );
    expect(text).toContain(
      `up to ${verificationV2Config.adaptiveMaxPhysicalVerifyMeters} m when GPS accuracy is worse than ${verificationV2Config.adaptiveGpsAccuracyThresholdMeters} m`,
    );
    expect(text).toContain(
      `${verificationV2Config.minTreeSpacingMeters} m minimum tree spacing`,
    );
    expect(text).toContain(
      `up to ${verificationV2Config.aiScreenMaxAttempts} attempts`,
    );
    expect(text).toContain("secondary fallback");
    expect(text).toContain("AI_UNVERIFIED");
    expect(text).toContain("PHASH_MISSING");
    expect(text).toContain("Day-0");
    expect(text).toContain("wide-angle landmark");
    expect(text).toContain(
      `Trust Score >= ${localBountyLogicConfig.minCreatorTrustScore}`,
    );
    expect(text).toContain(
      `${localBountyLogicConfig.maxActiveQuickPlantingPer30d} active or recent QUICK_PLANTING per ${localBountyLogicConfig.quickPlantingWindowDays} days`,
    );
    expect(text).toContain("Auto-Replant Rollover");
    expect(text).toContain(
      `up to ${survivalEscrowConfig.maxRolloverCycles} rollover cycles`,
    );
    expect(text).toContain(
      `${verificationV2Config.collusionClusterMinSize}-${verificationV2Config.collusionClusterMaxSize} users`,
    );
    expect(text).toContain(
      `more than ${Math.round(verificationV2Config.collusionClusterInternalRatio * 100)}% internal verification edges`,
    );
    expect(text).toContain(
      `${Math.round(verificationV2Config.collusionFlaggedJuryRouteRate * 100)}% of flagged planter milestones`,
    );
    expect(text).toContain("out-of-cluster Steward Jury");
    expect(text).toContain(
      `${Math.round(verificationV2Config.collusionFlaggedHoneypotRate * 100)}% Honeypot Audits`,
    );
    expect(text).toContain("7-day changelog");
    expect(text).not.toContain("fails open");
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
    expect(text).not.toContain("## Technical Reference Docs");
  });

  it("lists optional docs under Technical Reference Docs when supplied", () => {
    const text = buildLlmsTxt({
      baseUrl: "https://mitimara.com/",
      posts: [],
      docs: [
        {
          slug: "verification-and-survival",
          title: "Verification and Survival Rules",
          summary: "Exact verification rules.",
        },
        {
          slug: "points-and-rewards",
          title: "Points and Rewards",
          summary: "Exact economy rules.",
        },
      ],
    });

    expect(text).toContain("## Technical Reference Docs");
    expect(text).toContain(
      "[Technical Documentation](https://mitimara.com/docs)",
    );
    expect(text).toContain(
      "[Verification and Survival Rules](https://mitimara.com/docs/verification-and-survival)",
    );
    expect(text).toContain(
      "[Points and Rewards](https://mitimara.com/docs/points-and-rewards)",
    );
  });

  it("omits the docs section for an empty docs list", () => {
    const text = buildLlmsTxt({
      baseUrl: "https://mitimara.com/",
      posts: [],
      docs: [],
    });

    expect(text).not.toContain("## Technical Reference Docs");
  });

  it("omits the country count when activeCountries is missing or zero", () => {
    const missing = buildLlmsTxt({
      baseUrl: "https://mitimara.com/",
      posts: [],
    });
    const zero = buildLlmsTxt({
      baseUrl: "https://mitimara.com/",
      posts: [],
      activeCountries: 0,
    });

    for (const text of [missing, zero]) {
      expect(text).toContain("Live on Pi Mainnet.");
      expect(text).not.toContain("countries");
      expect(text).not.toContain("undefined");
    }
  });
});
