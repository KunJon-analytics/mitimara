import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import {
  CUTOFF_VERIFICATIONS,
  MIN_POLICING_POINTS,
  POLICING_REWARDS,
  STARTER_POINTS,
  TREE_RECOMMENDATION_COST,
  adRewardConfig,
  adoptionConfig,
  epochEconomyConfig,
  groveConfig,
  epochShareWeights,
  getVerificationQuorum,
  localBountyLogicConfig,
  operationalPointsConfig,
  subscriptionConfig,
  survivalEscrowConfig,
  survivalWindowConfig,
  treeLogicConfig,
  trustTierConfig,
  verificationV2Config,
} from "@/config/rules";
import { siteConfig } from "@/config/site";
import { pots } from "@/lib/pots/constants";

import type { KnowledgeDocument, KnowledgeLayer } from "./types";

function percent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}

export function buildLiveRulesFactSheet(
  activeCountries?: number,
): KnowledgeDocument {
  const resolvedCountries =
    typeof activeCountries === "number" && Number.isFinite(activeCountries)
      ? Math.trunc(activeCountries)
      : 0;
  const countryPhrase =
    resolvedCountries > 0
      ? ` across ${resolvedCountries} ${resolvedCountries === 1 ? "country" : "countries"}`
      : "";
  const potSplit = pots
    .map((pot) => {
      const fraction = Number(pot.revenueFraction ?? 0);
      const name = typeof pot.name === "string" ? pot.name : "Reward Pot";
      return `${Math.round(fraction * 100)}% ${name}`;
    })
    .join(", ");

  const tierLines = (
    Object.keys(trustTierConfig.tiers) as Array<
      keyof typeof trustTierConfig.tiers
    >
  )
    .map((tier) => {
      const config = trustTierConfig.tiers[tier];
      return `- ${tier}: score ${config.minScore}-${config.maxScore}, stake multiplier ${config.stakeMultiplier}x, daily plant cap ${config.dailyPlantCap}${
        config.minAccurateVerifications > 0
          ? `, qualification requires ${config.minAccurateVerifications} accurate verifications, ${Math.round(config.minAccuracy * 100)}% accuracy, and ${config.minAccountAgeDays} days account age`
          : ""
      }.`;
    })
    .join("\n");

  const shareWeightLines = (
    Object.keys(epochShareWeights) as Array<keyof typeof epochShareWeights>
  )
    .filter((key) => key !== "localVerify")
    .map((key) => `- ${key}: ${epochShareWeights[key]} Epoch Shares.`)
    .join("\n");

  const treePotPct = percent(adoptionConfig.treePotFraction);
  const treeEscrowPct = percent(adoptionConfig.treeEscrowFraction);
  const hexPotPct = percent(adoptionConfig.hexPotFraction);

  const content = `# MitiMara Live Rules Reference

${siteConfig.name} is live on Pi Mainnet${countryPhrase}. Release 1 (Verification), Release 2 (28-day Reward Epochs, Survival Escrow Local Bounties, operational-only Ecosystem Points, and the read-only legacy Points Exchange archive), and Release 3 (Adopt-a-Tree, Adopt-a-Hex, and Persistent Sponsor Groves) are live. Feature-flagged Pi.Ads rewarded operational credits are implemented and remain pending Pi Core Team approval.

## Thesis, Guardrail, and Live Scope

MitiMara is Pi's KYC'd-Pioneer, H3-indexed proof and environmental-action network, anchored live in the Living Grid and survival-escrowed tree network. Guardrail: Pi KYC proves personhood, not honesty or proximity. Every physical claim still requires locked GPS coordinates, live photo or video evidence, 50 m standard / 100 m adaptive nearby checks, 2-of-3 local quorum (7-day fallback to a blind 3-of-5 Steward Jury), 10% honeypots, collusion checks, and Trust Score stakes.

- **Live on Pi Mainnet:** tree planting, nearby verification, 28-day Reward Epochs, Survival Escrow Local Bounties, Adopt-a-Tree, Adopt-a-Hex, and Persistent Sponsor Groves.
- **Planned roadmap (not live yet):** weekly care tasks (dry-season watering and damage checks), hex leagues, followed-hex alerts, sponsor analytics, non-extractive achievement badges, and multi-mission expansion beyond trees (waste, water, and cleanup missions) once neighborhood hex density is proven.

## Operational Ecosystem Points

- New Users start with ${STARTER_POINTS} free starter points. Operational Ecosystem Points are non-exchangeable and never convert to Pi.
- Trust-tier-adjusted stakes are scaled by your Trust Tier stake multiplier and refunded on authentic resolution:
  - Plant a Tree: ${trustTierConfig.baseStakes.PLANTING} base points.
  - Verify a Tree locally: ${trustTierConfig.baseStakes.LOCAL_VERIFY} base points.
  - Serve on a Steward Jury: ${trustTierConfig.baseStakes.JURY_VERIFY} base points.
- Flat operational fees are not scaled by Trust Tier:
  - Request an AI Tree Recommendation: ${TREE_RECOMMENDATION_COST} points, non-refundable on completion and free while Supporter recommendation credits remain.
  - Create a Local Bounty: ${localBountyLogicConfig.minCreatorPoints} points (refunded on completed deposit; requires Trust Score >= ${localBountyLogicConfig.minCreatorTrustScore} and a non-RESTRICTED tier; Supporter points cannot bypass this gate).
- Refills: an authentic planting adds +${operationalPointsConfig.plantingRefill} points, and a completed local verification adds +${operationalPointsConfig.verifyRefill} point. Refills and activity earnings are soft-capped at a ${operationalPointsConfig.activitySoftCap}-point balance: top-ups pause at ${operationalPointsConfig.activitySoftCap} points and resume when the balance drops below ${operationalPointsConfig.activitySoftCap}.
- Rescue refill: if your balance drops below ${operationalPointsConfig.rescueRefillAmount} points, you have 0 pending Trees, and you are not RESTRICTED, you can claim a +${operationalPointsConfig.rescueRefillAmount} rescue refill once every ${operationalPointsConfig.rescueRefillCooldownDays} days.

## Revenue Pots and Live Inbound Pi

One-time donations and one-time ${subscriptionConfig.fee} Pi Supporter payments split 100% across the four public Revenue Pots: ${potSplit}.

There are five live inbound Pi flows on Pi Mainnet:

1. Donations via /donate. Donations do not grant operational points.
2. ${subscriptionConfig.fee} Pi Supporter payments. A one-time ${subscriptionConfig.fee} Pi Supporter payment grants +${subscriptionConfig.userPointsPerPi} operational points, ${operationalPointsConfig.supporterDurationDays} days of Supporter status (no auto-renewal), and ${operationalPointsConfig.supporterFreeAiRecs} free AI Tree Recommendations, with 0 Epoch Shares.
3. Local Bounty deposits. A ${percent(localBountyLogicConfig.tax)} deposit tax routes into the Revenue Pots, and the remaining ${percent(1 - localBountyLogicConfig.tax)} net escrow funds bounty payouts.
4. Adopt-a-Tree payments. ${treePotPct} routes to the Revenue Pots and ${treeEscrowPct} funds the planter survival bonus.
5. Adopt-a-Hex payments. ${hexPotPct} routes to the Revenue Pots.

Operational points are earned for operating and do not convert to Pi. The legacy Points Exchange is sunset at 410 and /app/exchange/ecosystem remains a read-only archive.

## 28-Day Reward Epochs

- Epoch duration: ${epochEconomyConfig.epochDurationDays} days.
- Per-epoch budget: up to ${percent(epochEconomyConfig.potReleaseFraction)} of each active pot.
- Minimum active pot: ${epochEconomyConfig.minActivePotPi} Pi.
- Minimum claim: ${epochEconomyConfig.minClaimPi} Pi. Payouts below the minimum roll forward as ROLLOVER shares.
- Claim expiry: ${epochEconomyConfig.claimExpiryDays} days.
- Per-share ceilings: ${epochEconomyConfig.maxPiPerShare.WORK} Pi per WORK share, ${epochEconomyConfig.maxPiPerShare.POLICING} Pi per POLICING share, and ${epochEconomyConfig.maxPiPerShare.REFERRAL} Pi per REFERRAL share.
- Concentration cap: a single User can earn at most ${percent(epochEconomyConfig.workConcentrationCap)} of the WORK pool in an epoch once there are ${epochEconomyConfig.workConcentrationMinEarners} or more earners.

Epoch Share weights:
${shareWeightLines}

Per-epoch rule snapshots: each Reward Epoch stores a database snapshot of its active caps, thresholds, and share weights when it opens. Rule changes are announced in a 7-day changelog and take effect at the next Epoch; an open Epoch is never recalculated retroactively.

## Local Bounties and Survival Escrow

- Creating a Local Bounty costs ${localBountyLogicConfig.minCreatorPoints} operational points (refunded on completed deposit) and requires Trust Score >= ${localBountyLogicConfig.minCreatorTrustScore} and a non-RESTRICTED tier; Supporter points cannot bypass this gate.
- Every deposit pays a ${percent(localBountyLogicConfig.tax)} deposit tax into the Revenue Pots; ${percent(1 - localBountyLogicConfig.tax)} net enters the bounty escrow.
- Survival Escrow is the default for bounties of ${survivalEscrowConfig.defaultMinPi} Pi or more and unlocks in three tranches: ${percent(survivalEscrowConfig.trancheFractions.PLANTING)} at the bounty end date, ${percent(survivalEscrowConfig.trancheFractions.SURVIVAL_90D)} ${survivalEscrowConfig.day90UnlockOffsetDays} days after the end date, and ${percent(survivalEscrowConfig.trancheFractions.SURVIVAL_365D)} ${survivalEscrowConfig.day365UnlockOffsetDays} days after the end date.
- Bounties under ${survivalEscrowConfig.defaultMinPi} Pi may use QUICK_PLANTING, capped at ${localBountyLogicConfig.maxActiveQuickPlantingPer30d} active or recent QUICK_PLANTING bounty per creator per ${localBountyLogicConfig.quickPlantingWindowDays} days. Trees planted inside a Local Bounty mint 0 WORK or REFERRAL Epoch Shares.
- Auto-Replant Rollover is the default for empty SURVIVAL_90D and SURVIVAL_365D tranches of at least ${survivalEscrowConfig.minRolloverPi} Pi: up to ${survivalEscrowConfig.maxRolloverCycles} tax-exempt (0% deposit tax) linked child SURVIVAL_ESCROW bounties in the same area, with a fresh ${survivalEscrowConfig.minRolloverWindowDays}-${survivalEscrowConfig.maxRolloverWindowDays} day window; parent unlock dates never shift, and final-cycle empty tranches sweep to the Planter / Verifier Rewards Pot.
- Opt-in global sweep: creators can set sweepEmptyTranchesToGlobal at creation to skip rollover and sweep empty survival tranches directly to the Planter / Verifier Rewards Pot. PLANTING tranche empties, dust under ${survivalEscrowConfig.minRolloverPi} Pi, all-claimed dust, and QUICK_PLANTING remainders always sweep to the Planter / Verifier Rewards Pot.

## Grove Sponsorship and Adoption

- Adopt-a-Tree: ${adoptionConfig.treeMinPi}–${adoptionConfig.treeMaxPi} Pi (presets ${adoptionConfig.treePresetPi.join(" / ")} Pi) lets another User sponsor an existing authentic Tree; no self-adoption (you cannot adopt a Tree you planted). ${treePotPct} routes to open Revenue Pots and ${treeEscrowPct} funds a planter survival bonus across the Tree's remaining unverified SURVIVAL_90D / SURVIVAL_365D checks, split 50/50 when both remain, 100% to SURVIVAL_365D if SURVIVAL_90D is already verified, and 100% to open Revenue Pots when the Tree is MATURED. Multiple co-adopters may sponsor the same Tree; the earliest active adopter receives the First Guardian badge. If an adopted Tree fails or is archived, locked bonus amounts sweep to the Planter / Verifier Rewards Pot. Stewardship sponsorship only — it does not convey legal land or tree ownership.
- Adopt-a-Hex: ${adoptionConfig.hexMinPi}–${adoptionConfig.hexMaxPi} Pi (presets ${adoptionConfig.hexPresetPi.join(" / ")} Pi) sponsors guardianship of a Res-8 neighborhood hex; ${hexPotPct} routes to open Revenue Pots, multiple co-adopters are allowed, and active guardians display the Hex Pi Guardian badge. Dedications are capped at ${adoptionConfig.maxDedicationLength} characters. Not legal land ownership.
- Persistent Sponsor Groves: creation requires Trust Score >= ${groveConfig.minCreatorTrustScore} or Admin, a ${groveConfig.creationFeePi} Pi registration fee, planting target ${groveConfig.minPlantingTarget}–${groveConfig.maxPlantingTarget}, and up to ${groveConfig.maxH3Cells} Res-8 territory cells. A Grove preserves multiple linked Local Bounties and their Trees across Auto-Replant Rollovers, exports a privacy-safe GeoJSON audit pack that renders private Trees only as Res-9 approximate zones, and offers an embeddable Verified Impact Widget. Every Tree location routes through tryGetPublicLocation(); a Grove exact-pin setting never overrides a private Tree. A Grove is a verified reforestation ledger, not certified carbon credits and not legal land or tree ownership.

## Feature-Flagged Pi.Ads Rewarded Credits

- Pi.Ads Rewarded Credits are implemented behind the PI_ADS_ENABLED / NEXT_PUBLIC_PI_ADS_ENABLED feature flag and remain pending Pi Core Team approval in Portal -> Dev Ad Network; rewarded ads are not active until Pi Core Team approves the app.
- A server-verified rewarded ad grants either +${adRewardConfig.pointsPerRewardedAd} operational Ecosystem Points (up to the ${operationalPointsConfig.activitySoftCap}-point soft cap) or +${adRewardConfig.freeAiRecsPerRewardedAd} free AI Tree Recommendation, capped at ${adRewardConfig.maxRewardedAdsPerUtcDay} per UTC day.
- Rewarded ads grant ${adRewardConfig.epochSharesGranted} Epoch Shares and ${adRewardConfig.policingPointsGranted} Policing Points; they never dilute Reward Epochs, never increment Policing Points, and never change Trust Tier.
- Verification is server-side only: GET /v2/ads_network/status/{adId} must return mediator_ack_status === "granted" for the same adId; flag-off, failed/revoked/pending status, mismatched id, replay, or the daily cap grants zero credits.

## Verification, Trust Tiers, and Policing

- A Tree has up to ${treeLogicConfig.maxNoOfTreeEvidences} evidence items and up to ${treeLogicConfig.maxNoOfTreeVerifications} verifications. The authentic quorum is ${CUTOFF_VERIFICATIONS}-of-${treeLogicConfig.maxNoOfTreeVerifications}.
- New Trees must be more than ${verificationV2Config.minTreeSpacingMeters} m from any existing active Tree.
- Unverified Trees are discoverable within ${treeLogicConfig.maxVerifierDistance} km. Local verification must happen within ${verificationV2Config.maxPhysicalVerifyMeters} m of the Tree (adaptive up to ${verificationV2Config.adaptiveMaxPhysicalVerifyMeters} m only when device-reported GPS accuracy is worse than ${verificationV2Config.adaptiveGpsAccuracyThresholdMeters} m), with a fresh photo and server-checked GPS telemetry (accuracy, altitude, speed) plus spoof flags (exact integer coordinates, zero GPS accuracy, impossible travel over ${verificationV2Config.maxTravelSpeedKmh} km/h, IP-country mismatch) that route to Steward Jury.
- pHash checks: duplicate photos within pHash distance ${verificationV2Config.phashDuplicateMaxDistance} or less are rejected, verifier photos must be more than ${verificationV2Config.phashVerifierMinDistance} away, and a missing perceptual hash (PHASH_MISSING) routes the milestone to Steward Jury instead of skipping dedup.
- AI vision pre-screen is PII-free and uses a secondary fallback vision model. Outages fail closed: up to ${verificationV2Config.aiScreenMaxAttempts} attempts with retry backoff, then the milestone routes to Steward Jury with the AI_UNVERIFIED flag (a stalled screen over 1 hour routes the same way). A rejection at confidence ${verificationV2Config.aiRejectConfidenceThreshold} or higher gets 1 free re-upload within ${verificationV2Config.aiRejectGraceHours} hours or 1 Policing Point contest to Steward Jury.
- Verifier fresh photos are checked for Day-0 visual continuity against the planter's prior verified images; a mismatch or unavailable continuity check escalates to Steward Jury.
- Rural wide-angle landmark: when no other verifier has verified within ${verificationV2Config.sparseAreaVerifierRadiusMeters / 1000} km in the last 90 days, PLANTING requests a wide-angle landmark photo; rural planter Epoch Share weights remain full ${epochShareWeights.planting} / ${epochShareWeights.survival90d} / ${epochShareWeights.survival365d}.
- Verification windows: SURVIVAL_90D opens on day ${survivalWindowConfig.day90OpenDays} and closes on day ${survivalWindowConfig.day90CloseDays}; SURVIVAL_365D opens on day ${survivalWindowConfig.day365OpenDays} and closes on day ${survivalWindowConfig.day365CloseDays}.
- Steward Jury: STEWARD and GUARDIAN tiers, ${getVerificationQuorum(verificationV2Config.juryQuorumMaxVerifications)}-of-${verificationV2Config.juryQuorumMaxVerifications} blind quorum, ${verificationV2Config.juryAssignmentTtlMinutes}-minute assignment TTL, ${percent(verificationV2Config.honeypotRate)} Honeypot Audits (${percent(verificationV2Config.collusionFlaggedHoneypotRate)} for collusion-flagged Stewards).
- Nightly collusion-ring detection flags clusters of ${verificationV2Config.collusionClusterMinSize}-${verificationV2Config.collusionClusterMaxSize} users with more than ${percent(verificationV2Config.collusionClusterInternalRatio)} internal verification edges over 30 days: ${percent(verificationV2Config.collusionFlaggedJuryRouteRate)} of flagged planter milestones route to an out-of-cluster Steward Jury, flagged jurors receive ${percent(verificationV2Config.collusionFlaggedHoneypotRate)} Honeypot Audits (doubled from ${percent(verificationV2Config.honeypotRate)}), and flags expire after ${verificationV2Config.collusionClusterFlagDays} days.
- Trust Score range is ${trustTierConfig.minScore}-${trustTierConfig.maxScore}; new Users start at ${trustTierConfig.defaultScore}. Creating a Local Bounty requires Trust Score >= ${localBountyLogicConfig.minCreatorTrustScore} and a non-RESTRICTED tier; Supporter points cannot bypass this gate.
${tierLines}
- Policing requires at least ${MIN_POLICING_POINTS} Policing Point and rewards ${POLICING_REWARDS} Policing Points.`;

  return {
    source: "/docs/points-and-rewards",
    title: "MitiMara Live Rules Reference",
    layer: "technical",
    content,
  };
}

type ParsedMarkdown = Readonly<{
  title: string | undefined;
  body: string;
}>;

function parseFrontmatter(raw: string): ParsedMarkdown {
  const normalized = raw.replace(/\r\n?/g, "\n");
  const match = /^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(normalized);
  if (!match) return { title: undefined, body: normalized };

  const frontmatter = match[1] ?? "";
  const titleMatch = /^title:\s*(.+?)\s*$/m.exec(frontmatter);
  let title: string | undefined;
  if (titleMatch?.[1]) {
    const rawTitle = titleMatch[1].trim();
    const quoted =
      /^"([\s\S]*)"$/.exec(rawTitle) ?? /^'([\s\S]*)'$/.exec(rawTitle);
    title = (quoted?.[1] ?? rawTitle).trim();
  }
  return {
    title,
    body: normalized.slice(match[0].length),
  };
}

function interpolatePlaceholders(content: string): string {
  const replacements: Record<string, string> = {
    siteName: siteConfig.name,
    CUTOFF_VERIFICATIONS: String(CUTOFF_VERIFICATIONS),
  };
  for (const [key, value] of Object.entries(treeLogicConfig)) {
    replacements[key] = String(value);
  }
  return content.replace(
    /\{([A-Za-z_][A-Za-z0-9_]*)\}/g,
    (full, key: string) => replacements[key] ?? full,
  );
}

function cleanMarkdownDocument(body: string): string {
  return interpolatePlaceholders(body)
    .replace(/<\/?[A-Z][A-Za-z0-9]*(?:\s[^<>]*)?\/?>/g, "")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function fallbackTitle(body: string, slug: string): string {
  const heading = /^#\s+(.+?)\s*#*\s*$/m.exec(body);
  if (heading?.[1]) {
    const cleaned = cleanMarkdownDocument(heading[1]).trim();
    if (cleaned.length > 0) return cleaned;
  }
  return slug;
}

function stripExtension(filename: string): string {
  return filename.replace(/\.(?:md|mdx)$/i, "");
}

async function listFiles(
  dir: string,
  extensions: readonly string[],
): Promise<string[]> {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    return entries
      .filter(
        (entry) =>
          entry.isFile() &&
          extensions.some((extension) =>
            entry.name.toLowerCase().endsWith(extension),
          ),
      )
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

async function loadDocument(input: {
  filePath: string;
  source: string;
  layer: KnowledgeLayer;
  slug: string;
}): Promise<KnowledgeDocument> {
  const raw = await readFile(input.filePath, "utf8");
  const parsed = parseFrontmatter(raw);
  const content = cleanMarkdownDocument(parsed.body);
  const title =
    parsed.title && parsed.title.length > 0
      ? interpolatePlaceholders(parsed.title)
      : fallbackTitle(parsed.body, input.slug);
  return {
    source: input.source,
    title,
    layer: input.layer,
    content,
  };
}

export async function loadRepoKnowledgeDocuments(
  rootDir: string = process.cwd(),
): Promise<readonly KnowledgeDocument[]> {
  const documents: KnowledgeDocument[] = [];

  const docsDir = join(rootDir, "content", "docs");
  for (const filename of await listFiles(docsDir, [".mdx"])) {
    const slug = stripExtension(filename);
    documents.push(
      await loadDocument({
        filePath: join(docsDir, filename),
        source: `/docs/${slug}`,
        layer: "technical",
        slug,
      }),
    );
  }

  const blogDir = join(rootDir, "content", "blog");
  for (const filename of await listFiles(blogDir, [".mdx"])) {
    const slug = stripExtension(filename);
    documents.push(
      await loadDocument({
        filePath: join(blogDir, filename),
        source: `/blog/${slug}`,
        layer: "plain",
        slug,
      }),
    );
  }

  for (const page of ["about", "roadmap"] as const) {
    try {
      documents.push(
        await loadDocument({
          filePath: join(rootDir, "content", `${page}.mdx`),
          source: `/${page}`,
          layer: "plain",
          slug: page,
        }),
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw error;
    }
  }

  const maraDir = join(rootDir, "content", "mara");
  for (const filename of await listFiles(maraDir, [".md", ".mdx"])) {
    const slug = stripExtension(filename);
    documents.push(
      await loadDocument({
        filePath: join(maraDir, filename),
        source: "/app",
        layer: "app",
        slug,
      }),
    );
  }

  documents.push(buildLiveRulesFactSheet());

  return documents.sort(
    (a, b) =>
      a.layer.localeCompare(b.layer) ||
      a.source.localeCompare(b.source) ||
      a.title.localeCompare(b.title),
  );
}
