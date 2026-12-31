import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import {
  CUTOFF_VERIFICATIONS,
  MIN_POLICING_POINTS,
  POLICING_REWARDS,
  STARTER_POINTS,
  TREE_RECOMMENDATION_COST,
  epochEconomyConfig,
  epochShareWeights,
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
    .map((key) => `- ${key}: ${epochShareWeights[key]} Epoch Shares.`)
    .join("\n");

  const content = `# MitiMara Live Rules Reference

${siteConfig.name} is live on Pi Mainnet${countryPhrase}. Release 1 (Verification) and Release 2 (28-day Reward Epochs, Survival Escrow Local Bounties, operational-only Ecosystem Points, and the read-only legacy Points Exchange archive) are live.

## Operational Ecosystem Points

- New Users start with ${STARTER_POINTS} free starter points. Operational Ecosystem Points are non-exchangeable and never convert to Pi.
- Trust-tier-adjusted stakes are scaled by your Trust Tier stake multiplier and refunded on authentic resolution:
  - Plant a Tree: ${trustTierConfig.baseStakes.PLANTING} base points.
  - Verify a Tree locally: ${trustTierConfig.baseStakes.LOCAL_VERIFY} base points.
  - Serve on a Steward Jury: ${trustTierConfig.baseStakes.JURY_VERIFY} base points.
- Flat operational fees are not scaled by Trust Tier:
  - Request an AI Tree Recommendation: ${TREE_RECOMMENDATION_COST} points, non-refundable on completion and free while Supporter recommendation credits remain.
  - Create a Local Bounty: ${localBountyLogicConfig.minCreatorPoints} points (refunded on completed deposit).
- Refills: an authentic planting adds +${operationalPointsConfig.plantingRefill} points, and a completed local verification adds +${operationalPointsConfig.verifyRefill} point. Refills and activity earnings are soft-capped at a ${operationalPointsConfig.activitySoftCap}-point balance: top-ups pause at ${operationalPointsConfig.activitySoftCap} points and resume when the balance drops below ${operationalPointsConfig.activitySoftCap}.
- Rescue refill: if your balance drops below ${operationalPointsConfig.rescueRefillAmount} points, you have 0 pending Trees, and you are not RESTRICTED, you can claim a +${operationalPointsConfig.rescueRefillAmount} rescue refill once every ${operationalPointsConfig.rescueRefillCooldownDays} days.

## Revenue Pots and Live Inbound Pi

One-time donations and ${subscriptionConfig.fee} Pi Supporter subscriptions split 100% across the four public Revenue Pots: ${potSplit}.

There are three live inbound Pi flows on Pi Mainnet:

1. Donations via /donate. Donations do not grant operational points.
2. ${subscriptionConfig.fee} Pi Supporter subscriptions. The ${subscriptionConfig.fee} Pi Supporter subscription grants +${subscriptionConfig.userPointsPerPi} operational points, ${operationalPointsConfig.supporterDurationDays} days of Supporter status, and ${operationalPointsConfig.supporterFreeAiRecs} free AI Tree Recommendations, with 0 Epoch Shares.
3. Local Bounty deposits. A ${percent(localBountyLogicConfig.tax)} deposit tax routes into the Revenue Pots, and the remaining ${percent(1 - localBountyLogicConfig.tax)} net escrow funds bounty payouts.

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

## Local Bounties and Survival Escrow

- Creating a Local Bounty costs ${localBountyLogicConfig.minCreatorPoints} operational points (refunded on completed deposit).
- Every deposit pays a ${percent(localBountyLogicConfig.tax)} deposit tax into the Revenue Pots; ${percent(1 - localBountyLogicConfig.tax)} net enters the bounty escrow.
- Survival Escrow is the default for bounties of ${survivalEscrowConfig.defaultMinPi} Pi or more and unlocks in three tranches: ${percent(survivalEscrowConfig.trancheFractions.PLANTING)} at the bounty end date, ${percent(survivalEscrowConfig.trancheFractions.SURVIVAL_90D)} ${survivalEscrowConfig.day90UnlockOffsetDays} days after the end date, and ${percent(survivalEscrowConfig.trancheFractions.SURVIVAL_365D)} ${survivalEscrowConfig.day365UnlockOffsetDays} days after the end date.
- Bounties under ${survivalEscrowConfig.defaultMinPi} Pi may use QUICK_PLANTING. Trees planted inside a Local Bounty mint 0 WORK or REFERRAL Epoch Shares.

## Verification, Trust Tiers, and Policing

- A Tree has up to ${treeLogicConfig.maxNoOfTreeEvidences} evidence items and up to ${treeLogicConfig.maxNoOfTreeVerifications} verifications. The authentic quorum is ${CUTOFF_VERIFICATIONS}-of-${treeLogicConfig.maxNoOfTreeVerifications}.
- Unverified Trees are discoverable within ${treeLogicConfig.maxVerifierDistance} km. Local verification must happen within ${verificationV2Config.maxPhysicalVerifyMeters} m of the Tree, with a fresh photo.
- Verification windows: SURVIVAL_90D opens on day ${survivalWindowConfig.day90OpenDays} and closes on day ${survivalWindowConfig.day90CloseDays}; SURVIVAL_365D opens on day ${survivalWindowConfig.day365OpenDays} and closes on day ${survivalWindowConfig.day365CloseDays}.
- Trust Score range is ${trustTierConfig.minScore}-${trustTierConfig.maxScore}; new Users start at ${trustTierConfig.defaultScore}.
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
    .replace(/<[A-Z][A-Za-z0-9]*(?:\s[^<>]*)?\/>/g, "")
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
