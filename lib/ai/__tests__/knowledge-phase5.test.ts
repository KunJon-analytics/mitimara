import { describe, expect, it } from "vitest";

import {
  adRewardConfig,
  adoptionConfig,
  groveConfig,
  operationalPointsConfig,
} from "@/config/rules";
import {
  buildLiveRulesFactSheet,
  loadRepoKnowledgeDocuments,
} from "@/lib/ai/knowledge";

function percent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}

describe("buildLiveRulesFactSheet Phase 5", () => {
  const content = buildLiveRulesFactSheet().content;

  it("interpolates Adopt-a-Tree and Adopt-a-Hex rules from config/rules.ts", () => {
    expect(content).toContain(
      `${adoptionConfig.treeMinPi}–${adoptionConfig.treeMaxPi} Pi`,
    );
    expect(content).toContain(percent(adoptionConfig.treePotFraction));
    expect(content).toContain(percent(adoptionConfig.treeEscrowFraction));
    expect(content).toContain("SURVIVAL_90D");
    expect(content).toContain("SURVIVAL_365D");
    expect(content).toContain("First Guardian");
    expect(content).toMatch(/cannot adopt a Tree you planted|no self-adoption/i);
    expect(content).toMatch(/100%[^\n]*Revenue Pots/i);
    expect(content).toMatch(/MATURED/i);
    expect(content).toMatch(/sweep|swept/i);
    expect(content).toMatch(/not legal land or tree ownership/i);

    expect(content).toContain(
      `${adoptionConfig.hexMinPi}–${adoptionConfig.hexMaxPi} Pi`,
    );
    expect(content).toContain(percent(adoptionConfig.hexPotFraction));
    expect(content).toContain("Res-8");
    expect(content).toContain("Hex Pi Guardian");
    expect(content).toContain(
      `${adoptionConfig.maxDedicationLength} characters`,
    );
  });

  it("interpolates persistent Sponsor Grove rules and privacy disclosures", () => {
    expect(content).toContain(
      `Trust Score >= ${groveConfig.minCreatorTrustScore}`,
    );
    expect(content).toContain(`${groveConfig.creationFeePi} Pi registration`);
    expect(content).toContain("Local Bounties");
    expect(content).toContain("Auto-Replant Rollover");
    expect(content).toContain("Res-9");
    expect(content).toContain("privacy-safe GeoJSON audit pack");
    expect(content).toContain("Verified Impact Widget");
    expect(content).toContain("not certified carbon credits");
    expect(content).toContain("not legal land or tree ownership");
  });

  it("describes feature-flagged, approval-gated Pi.Ads rewarded credits", () => {
    expect(content).toContain("PI_ADS_ENABLED");
    expect(content).toContain("NEXT_PUBLIC_PI_ADS_ENABLED");
    expect(content).toContain("feature flag");
    expect(content).toContain("pending Pi Core Team approval");
    expect(content).toContain("Portal -> Dev Ad Network");
    expect(content).toContain(
      `+${adRewardConfig.pointsPerRewardedAd} operational Ecosystem Points`,
    );
    expect(content).toContain(
      `+${adRewardConfig.freeAiRecsPerRewardedAd} free AI Tree Recommendation`,
    );
    expect(content).toContain(
      `up to the ${operationalPointsConfig.activitySoftCap}-point soft cap`,
    );
    expect(content).toContain(
      `${adRewardConfig.maxRewardedAdsPerUtcDay} per UTC day`,
    );
    expect(content).toContain(`${adRewardConfig.epochSharesGranted} Epoch Shares`);
    expect(content).toContain(
      `${adRewardConfig.policingPointsGranted} Policing Points`,
    );
    expect(content).toContain("GET /v2/ads_network/status/{adId}");
    expect(content).toContain('mediator_ack_status === "granted"');
    expect(content).toMatch(/not active until Pi Core Team/i);
  });
});

describe("loadRepoKnowledgeDocuments Phase 5", () => {
  it("automatically includes /docs/groves-and-adoption", async () => {
    const docs = await loadRepoKnowledgeDocuments();
    const groveDoc = docs.find(
      (doc) => doc.source === "/docs/groves-and-adoption",
    );

    expect(groveDoc).toBeDefined();
    expect(groveDoc?.layer).toBe("technical");
    expect(groveDoc?.title).toBe("Groves and Adoption");
    expect(groveDoc?.content).toContain("Adopt-a-Tree");
    expect(groveDoc?.content).toContain("Adopt-a-Hex");
    expect(groveDoc?.content).toContain("Persistent Sponsor Groves");
    expect(groveDoc?.content).toContain("Privacy-Safe Audit Pack");
    expect(groveDoc?.content).toContain("Verified Impact Widget");
    expect(groveDoc?.content).toMatch(/not legal land or tree ownership/i);
    expect(groveDoc?.content).toMatch(/not certified carbon credits/i);
    expect(groveDoc?.content).not.toContain("{siteName}");
  });

  it("keeps Phase 5 docs synced with the rules fact sheet", async () => {
    const docs = await loadRepoKnowledgeDocuments();
    const bySource = new Map(docs.map((doc) => [doc.source, doc]));
    const payments = bySource.get("/docs/pi-signin-and-payments");
    const points = bySource.get("/docs/points-and-rewards");

    expect(payments?.content).toContain("ADOPT_TREE");
    expect(payments?.content).toContain("ADOPT_HEX");
    expect(payments?.content).toContain("ADOPTION_BONUS");
    expect(payments?.content).toContain("ad_network");
    expect(payments?.content).toContain(
      "GET /v2/ads_network/status/{adId}",
    );
    expect(payments?.content).toContain('mediator_ack_status === "granted"');
    expect(payments?.content).toMatch(/pending Pi Core Team approval/i);

    expect(points?.content).toContain("Rewarded Ad Credits");
    expect(points?.content).toContain(
      `+${adRewardConfig.pointsPerRewardedAd} operational Ecosystem Points`,
    );
    expect(points?.content).toContain(
      `${adRewardConfig.maxRewardedAdsPerUtcDay} per UTC day`,
    );
    expect(points?.content).toContain("0 Epoch Shares");
    expect(points?.content).toContain("0 Policing Points");
    expect(points?.content).toMatch(/Portal/i);
  });
});
