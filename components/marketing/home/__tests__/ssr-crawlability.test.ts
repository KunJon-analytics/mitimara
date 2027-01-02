import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import {
  adoptionConfig,
  CUTOFF_VERIFICATIONS,
  STARTER_POINTS,
  epochEconomyConfig,
  groveConfig,
  localBountyLogicConfig,
  operationalPointsConfig,
  subscriptionConfig,
  survivalEscrowConfig,
  treeLogicConfig,
  verificationV2Config,
} from "@/config/rules";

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

vi.mock("@/components/app/operate-primitives", () => ({
  StalledQuorumStrip: () => null,
}));

import HowItWorks from "../how-it-works";
import { FAQs } from "../faqs";

const read = (relativePath: string) =>
  readFileSync(resolve(process.cwd(), relativePath), "utf8");

const decodeHtmlEntities = (html: string) =>
  html
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

const releasePct = Math.round(epochEconomyConfig.potReleaseFraction * 100);

const stageDetails = [
  `Plant a real tree, lock its spot on the map, and add up to ${treeLogicConfig.maxNoOfTreeEvidences} live photos showing the tree and its short code. When neighbors confirm the planting, your ${treeLogicConfig.minPlanterPoints}-point stake comes back plus ${operationalPointsConfig.plantingRefill} more points.`,
  `People within ${treeLogicConfig.maxVerifierDistance} km see the tree on the map and walk over to take a fresh photo from within ${verificationV2Config.maxPhysicalVerifyMeters} m. Checking costs ${treeLogicConfig.minVerifierPoints} points. ${CUTOFF_VERIFICATIONS} matching checks confirm the tree. After ${verificationV2Config.localVerificationWindowDays} days without them, trusted community reviewers step in.`,
  "Return to your confirmed tree at 90 days and at one year with fresh photos so long-term survival counts toward your reward share. Trees planted inside a local tree drive earn from that drive's own pool as each survival stage opens.",
  `Each ${epochEconomyConfig.epochDurationDays}-day cycle releases up to ${releasePct}% of each active pool to confirmed planting and checking work. Payouts have fair caps and stay claimable for ${epochEconomyConfig.claimExpiryDays} days. Local tree drives pay from their own pool as each survival stage opens.`,
];

const faqAnswers = [
  `Plant a real tree and keep it alive, check a nearby tree with a fresh photo, or help review reports. Every ${epochEconomyConfig.epochDurationDays} days, up to a quarter of each active pool pays out to confirmed work. Local tree drives pay from their own Pi pool as trees reach each check-in.`,
  `No. You can adopt a living tree for ${adoptionConfig.treeMinPi}–${adoptionConfig.treeMaxPi} Pi, guard a neighborhood grid cell (hex) for ${adoptionConfig.hexMinPi}–${adoptionConfig.hexMaxPi} Pi on the Living Grid, back a Sponsor Grove, or check nearby trees within ${treeLogicConfig.maxVerifierDistance} km from wherever you are. Adoption and Grove support are stewardship only and do not convey legal land or tree ownership.`,
  `After you plant and snap a live photo with the tree code, neighbors within ${treeLogicConfig.maxVerifierDistance} km see it on the map. A neighbor walks over and takes a fresh photo from within ${verificationV2Config.maxPhysicalVerifyMeters} m. Two matching checks confirm the tree. If nobody nearby can reach it within ${verificationV2Config.localVerificationWindowDays} days, trusted community reviewers step in.`,
  `New users start with ${STARTER_POINTS} free starter points. Planting uses ${treeLogicConfig.minPlanterPoints} points and checking uses ${treeLogicConfig.minVerifierPoints}. When the work is confirmed, the points come back with a small top-up. Points help keep spam out and never convert to Pi.`,
  "One-time donations and one-time 1 Pi Supporter payments split 100% across four open pools: 70% Planter and Verifier Rewards, 5% Community Policing, 5% Referrals, and 20% Platform Development. Each 28-day cycle pays confirmed work from the active pools. Local tree drives pay from their own pre-funded Pi pool.",
  `A one-time ${subscriptionConfig.fee} Pi Supporter payment adds +${subscriptionConfig.userPointsPerPi} activity points, ${operationalPointsConfig.supporterDurationDays} days of Supporter status, and ${operationalPointsConfig.supporterFreeAiRecs} free AI tree tips. It does not renew automatically. Its Pi splits across the four open pools like a donation. It adds no reward shares, so it never reduces what planters and checkers earn.`,
  `Yes. You can fund a town, school, or neighborhood planting drive with its own Pi pool. It costs ${localBountyLogicConfig.minCreatorPoints} starter points to create. For drives of ${survivalEscrowConfig.defaultMinPi} Pi or more, payouts release in three stages tied to planting, 90-day survival, and one-year survival. Smaller drives can use a simple quick payout.`,
  `Yes. Adopt-a-Tree backs one existing tree's survival checks with ${adoptionConfig.treeMinPi}–${adoptionConfig.treeMaxPi} Pi. Adopt-a-Hex supports guardianship of one neighborhood area with ${adoptionConfig.hexMinPi}–${adoptionConfig.hexMaxPi} Pi. Sponsor Groves group local tree drives under one public page for ${groveConfig.creationFeePi} Pi. All are one-time Pi payments made in Pi Browser, and adoption or Grove support does not convey legal land or tree ownership.`,
  "You can browse the live trees map, open Pi pools, guides, Docs, and ask Mara in any browser. On-chain Pi payments, including donations, Supporter payments, local tree drives, and reward claims, run inside Pi Browser.",
];

describe("homepage SSR crawlability static contracts", () => {
  it("HowItWorks force-mounts tab panels and hides inactive panels without spacing artifacts", () => {
    const source = read("components/marketing/home/how-it-works.tsx");
    expect(source).toContain("forceMount");
    expect(source).toContain("data-[state=inactive]:hidden");
  });

  it("FAQs uses native details/summary and drops the Radix accordion", () => {
    const source = read("components/marketing/home/faqs.tsx");
    expect(source).toContain("<details");
    expect(source).toContain("<summary");
    expect(source).toContain("open={index === 0}");
    expect(source).not.toContain("@/components/ui/accordion");
  });
});

describe("homepage SSR HTML completeness", () => {
  it("renders all four HowItWorks stage descriptions in initial SSR HTML", () => {
    const html = decodeHtmlEntities(
      renderToStaticMarkup(createElement(HowItWorks)),
    );

    expect(html.match(/role="tabpanel"/g)?.length).toBe(4);
    expect(html.match(/data-state="inactive"/g)?.length).toBeGreaterThanOrEqual(
      3,
    );
    expect(html).toContain("data-[state=inactive]:hidden");

    for (const detail of stageDetails) {
      expect(html).toContain(detail);
    }
  });

  it("renders all nine FAQ answers in initial SSR HTML", () => {
    const html = decodeHtmlEntities(renderToStaticMarkup(createElement(FAQs)));

    expect(html.match(/<details/g)?.length).toBe(9);
    expect(html.match(/<summary/g)?.length).toBe(9);

    for (const answer of faqAnswers) {
      expect(html).toContain(answer);
    }
  });
});
