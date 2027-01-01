import {
  CUTOFF_VERIFICATIONS,
  MIN_POLICING_POINTS,
  POLICING_REWARDS,
  STARTER_POINTS,
  TREE_RECOMMENDATION_COST,
  epochEconomyConfig,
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

export type LlmsPostEntry = {
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
};

export function buildLlmsTxt(input: {
  readonly baseUrl: string;
  readonly posts: readonly LlmsPostEntry[];
  readonly docs?: readonly LlmsPostEntry[];
  readonly activeCountries?: number;
}): string {
  const origin = input.baseUrl.replace(/\/+$/, "");
  const activeCountries =
    typeof input.activeCountries === "number" &&
    Number.isFinite(input.activeCountries)
      ? Math.trunc(input.activeCountries)
      : 0;
  const countryLine =
    activeCountries > 0
      ? `Live on Pi Mainnet across ${activeCountries} ${activeCountries === 1 ? "country" : "countries"}.`
      : "Live on Pi Mainnet.";

  const postLines = input.posts.map(
    (post) => `- [${post.title}](${origin}/blog/${post.slug}): ${post.summary}`,
  );

  const docLines =
    input.docs && input.docs.length > 0
      ? [
          `- [Technical Documentation](${origin}/docs): Exact verification, economy, bounty, policing, and Pi payment rules.`,
          ...input.docs.map(
            (doc) => `- [${doc.title}](${origin}/docs/${doc.slug}): ${doc.summary}`,
          ),
        ]
      : [];

  const juryQuorum = getVerificationQuorum(
    verificationV2Config.juryQuorumMaxVerifications,
  );
  const releasePct = Math.round(epochEconomyConfig.potReleaseFraction * 100);
  const taxPct = Math.round(localBountyLogicConfig.tax * 100);
  const honeypotPct = Math.round(verificationV2Config.honeypotRate * 100);
  const workCapPct = Math.round(epochEconomyConfig.workConcentrationCap * 100);
  const plantingTranchePct = Math.round(
    survivalEscrowConfig.trancheFractions.PLANTING * 100,
  );
  const survival90TranchePct = Math.round(
    survivalEscrowConfig.trancheFractions.SURVIVAL_90D * 100,
  );
  const survival365TranchePct = Math.round(
    survivalEscrowConfig.trancheFractions.SURVIVAL_365D * 100,
  );
  const stakeMultipliers = [
    trustTierConfig.tiers.RESTRICTED.stakeMultiplier,
    trustTierConfig.tiers.SEEDLING.stakeMultiplier,
    trustTierConfig.tiers.PLANTER.stakeMultiplier,
    trustTierConfig.tiers.STEWARD.stakeMultiplier,
    trustTierConfig.tiers.GUARDIAN.stakeMultiplier,
  ]
    .map((multiplier) => `${multiplier.toFixed(1)}x`)
    .join(" / ");
  const minActivePotPi = epochEconomyConfig.minActivePotPi.toFixed(2);

  return [
    `# ${siteConfig.name}`,
    "",
    `> ${siteConfig.description}`,
    "",
    countryLine,
    "",
    "## Core Rules",
    "",
    `- **3-Stage dMRV:** \`PLANTING\` (Day 0, 30% weight) -> \`SURVIVAL_90D\` (Days ${survivalWindowConfig.day90OpenDays}–${survivalWindowConfig.day90CloseDays}, 35%) -> \`SURVIVAL_365D\` (Days ${survivalWindowConfig.day365OpenDays}–${survivalWindowConfig.day365CloseDays}, 35%). Live camera capture (\`capture="environment"\`, 8 MB max), pHash duplicate check <= ${verificationV2Config.phashDuplicateMaxDistance}, verifier photo distinctness > ${verificationV2Config.phashVerifierMinDistance}, EXIF soft-safe handling for stripped metadata, and a PII-free AI vision pre-screen (fails open; >= ${verificationV2Config.aiRejectConfidenceThreshold} rejection gets 1 free re-upload in ${verificationV2Config.aiRejectGraceHours}h or 1 Policing Point contest to Steward Jury).`,
    `- **Local Physical Verification:** ${treeLogicConfig.maxVerifierDistance} km discovery, server-checked GPS within ${verificationV2Config.maxPhysicalVerifyMeters} m, fresh distinct photo, blind vote, ${CUTOFF_VERIFICATIONS}-of-${treeLogicConfig.maxNoOfTreeVerifications} local quorum, referral exclusion, and max ${verificationV2Config.maxPairwiseVerifications30d} pairwise verifications per 30 days. After ${verificationV2Config.localVerificationWindowDays} days without local quorum, milestones move to a blind Steward Jury (${juryQuorum}-of-${verificationV2Config.juryQuorumMaxVerifications} quorum, \`STEWARD\` / \`GUARDIAN\` tiers, ${honeypotPct}% Honeypot audits, ${verificationV2Config.honeypotSuspensionThreshold} fails in 30 days -> ${verificationV2Config.honeypotSuspensionDays}-day suspension).`,
    `- **Trust Score & Tiers:** ${trustTierConfig.minScore}–${trustTierConfig.maxScore} (default ${trustTierConfig.defaultScore}) across \`RESTRICTED\`, \`SEEDLING\`, \`PLANTER\`, \`STEWARD\`, \`GUARDIAN\`; stake multipliers ${stakeMultipliers}; daily planting caps ${trustTierConfig.tiers.RESTRICTED.dailyPlantCap} / ${trustTierConfig.tiers.SEEDLING.dailyPlantCap} / ${trustTierConfig.tiers.PLANTER.dailyPlantCap} / ${trustTierConfig.tiers.STEWARD.dailyPlantCap} / ${trustTierConfig.tiers.GUARDIAN.dailyPlantCap}.`,
    `- **Dispute Panel:** ${verificationV2Config.disputePanelSize}-member panel for Tree Reports; unanimous votes auto-resolve; splits, ${verificationV2Config.disputePanelTimeoutHours}h timeout, or Trees in bounties of ${verificationV2Config.highValueBountyAdminThresholdPi} Pi or more escalate to Admin.`,
    `- **Operational Ecosystem Points:** Non-exchangeable credits starting at ${STARTER_POINTS}. Base stakes: ${treeLogicConfig.minPlanterPoints} plant / ${treeLogicConfig.minVerifierPoints} local verify / ${trustTierConfig.baseStakes.JURY_VERIFY} jury / ${TREE_RECOMMENDATION_COST} AI recommendation / ${localBountyLogicConfig.minCreatorPoints} Local Bounty create. Refills: +${operationalPointsConfig.plantingRefill} planting / +${operationalPointsConfig.verifyRefill} verify; ${operationalPointsConfig.activitySoftCap} lifetime activity soft-cap. Rescue refill +${operationalPointsConfig.rescueRefillAmount} once per ${operationalPointsConfig.rescueRefillCooldownDays} days when below ${operationalPointsConfig.rescueRefillAmount} points, 0 pending Trees, and not \`RESTRICTED\`.`,
    `- **Tree Evidence:** Up to ${treeLogicConfig.maxNoOfTreeEvidences} photo or YouTube items showing the Tree and its unique code before verification begins.`,
    `- **Epoch Shares:** ${epochShareWeights.planting} / ${epochShareWeights.survival90d} / ${epochShareWeights.survival365d} (\`PLANTING\` / \`SURVIVAL_90D\` / \`SURVIVAL_365D\`); ${epochShareWeights.localVerifyPlanting} local verify on \`PLANTING\` / ${epochShareWeights.localVerifySurvival} on \`SURVIVAL_90D\` / \`SURVIVAL_365D\`; ${epochShareWeights.juryVerify} jury verify; ${epochShareWeights.honeypotPass} honeypot pass; ${epochShareWeights.policingReport} upheld policing report (+${POLICING_REWARDS} Policing Points); ${epochShareWeights.disputePanel} aligned dispute panelist; ${epochShareWeights.referralActivate} / ${epochShareWeights.referral90d} zero-Sybil referrals (first authentic open-world \`PLANTING\` / \`SURVIVAL_90D\`; 0 on signup).`,
    `- **28-Day Reward Epochs:** Revenue Pots split 70/5/5/20 (Planter / Verifier Rewards, Community Policing, Referral, Platform Development). Each ${epochEconomyConfig.epochDurationDays}-day Epoch budgets up to ${releasePct}% of each active pot (>= ${minActivePotPi} Pi min active pot). Minimum claim ${epochEconomyConfig.minClaimPi} Pi; sub-threshold dust rolls over as \`ROLLOVER\` shares; ${epochEconomyConfig.claimExpiryDays}-day claim expiry returns unclaimed Pi to the originating pot; ${workCapPct}% whale concentration cap on \`WORK\` when >= ${epochEconomyConfig.workConcentrationMinEarners} earners; per-share ceilings ${epochEconomyConfig.maxPiPerShare.WORK} / ${epochEconomyConfig.maxPiPerShare.POLICING} / ${epochEconomyConfig.maxPiPerShare.REFERRAL} Pi/share (\`WORK\` / \`POLICING\` / \`REFERRAL\`).`,
    `- **Survival Escrow Local Bounties:** ${localBountyLogicConfig.minCreatorPoints} operational points to create (refunded on completed deposit); ${taxPct}% deposit tax to Revenue Pots; ${100 - taxPct}% net escrow split ${plantingTranchePct}% (endDate) / ${survival90TranchePct}% (+${survivalEscrowConfig.day90UnlockOffsetDays}d) / ${survival365TranchePct}% (+${survivalEscrowConfig.day365UnlockOffsetDays}d); empty survival tranches sweep to the Planter / Verifier Rewards Pot; \`QUICK_PLANTING\` optional under ${survivalEscrowConfig.defaultMinPi} Pi; 0 Track 2 \`WORK\` or \`REFERRAL\` shares on bounty Trees.`,
    `- **Non-Dilutive Subscriptions:** ${subscriptionConfig.fee} Pi = +${subscriptionConfig.userPointsPerPi} operational points, ${operationalPointsConfig.supporterDurationDays}d Supporter badge, ${operationalPointsConfig.supporterFreeAiRecs} free AI Tree Recommendations, 0 Epoch Shares.`,
    `- **AI Tree Recommendation:** ${TREE_RECOMMENDATION_COST} operational Ecosystem Points per regional climate-aware planting guide.`,
    `- **Community Policing:** Separate Policing Points balance (${MIN_POLICING_POINTS} pt to file a Tree Report; +${POLICING_REWARDS} pts reward on an upheld report, ${epochShareWeights.policingReport} \`POLICING\` Epoch Shares).`,
    `- **Legacy Points Exchange:** Sunset at 410; \`/app/exchange/ecosystem\` is a read-only historical archive.`,
    `- **Authentication:** Native Pi Browser SDK for authentication and on-chain Pi Payments, plus **Pi Sign-In** OAuth (\`username\`, \`wallet_address\` scopes) for ordinary desktop and mobile browsers.`,
    "",
    "## Primary Public Pages",
    "",
    `- [Home](${origin}): Overview, live Pi Mainnet telemetry, verification roll, three-ledger economy, and recent verified Trees.`,
    `- [Live Trees Map](${origin}/trees): Public interactive map and crawlable ledger of planted and verified Trees.`,
    `- [Open Revenue Pots](${origin}/revenue-pots): Live public balances and inbound Pi split fractions.`,
    `- [Donate Pi](${origin}/donate): Fund verified reforestation and open Revenue Pots.`,
    `- [About](${origin}/about): Mission, story, values, and 2030 vision.`,
    `- [Roadmap](${origin}/roadmap): Live Pi Mainnet features and upcoming milestones.`,
    `- [Blog & Field Guides](${origin}/blog): Planting, verification, policing, and economic model guides.`,
    `- [Technical Documentation](${origin}/docs): Exact rules for verification, rewards, bounties, policing, and Pi payments.`,
    "",
    "## Field Guides",
    "",
    ...postLines,
    "",
    ...(input.docs && input.docs.length > 0
      ? ["## Technical Reference Docs", "", ...docLines, ""]
      : []),
    "## Official Channels",
    "",
    `- X / Twitter: ${siteConfig.links.twitter}`,
    `- Telegram: ${siteConfig.links.telegram}`,
    `- GitHub: ${siteConfig.links.github}`,
    "",
  ].join("\n");
}
