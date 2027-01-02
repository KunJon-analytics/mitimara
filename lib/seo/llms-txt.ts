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
  const treePotPct = Math.round(adoptionConfig.treePotFraction * 100);
  const treeEscrowPct = 100 - treePotPct;
  const hexPotPct = Math.round(adoptionConfig.hexPotFraction * 100);

  return [
    `# ${siteConfig.name}`,
    "",
    `> ${siteConfig.description}`,
    "",
    countryLine,
    "",
    "## Thesis and Live Scope",
    "",
    "MitiMara is Pi's KYC'd-Pioneer, H3-indexed proof and environmental-action network, anchored live in the Living Grid and survival-escrowed tree network.",
    "",
    "Guardrail: Pi KYC proves personhood, not honesty or proximity. Every physical claim still requires locked GPS coordinates, live photo or video evidence, 50 m standard / 100 m adaptive nearby checks, 2-of-3 local quorum (7-day fallback to a blind 3-of-5 Steward Jury), 10% honeypots, collusion checks, and Trust Score stakes.",
    "",
    "- **Live on Pi Mainnet:** tree planting, nearby verification, 28-day Reward Epochs, Survival Escrow Local Bounties, Adopt-a-Tree, Adopt-a-Hex, and Persistent Sponsor Groves.",
    "- **Planned roadmap (not live yet):** weekly care tasks (dry-season watering and damage checks), hex leagues, followed-hex alerts, sponsor analytics, non-extractive achievement badges, and multi-mission expansion beyond trees (waste, water, and cleanup missions) once neighborhood hex density is proven.",
    "",
    "## Core Rules",
    "",
    `- **3-Stage dMRV:** \`PLANTING\` (Day 0, 30% weight) -> \`SURVIVAL_90D\` (Days ${survivalWindowConfig.day90OpenDays}–${survivalWindowConfig.day90CloseDays}, 35%) -> \`SURVIVAL_365D\` (Days ${survivalWindowConfig.day365OpenDays}–${survivalWindowConfig.day365CloseDays}, 35%). Live camera capture (\`capture="environment"\`, 8 MB max), pHash duplicate check <= ${verificationV2Config.phashDuplicateMaxDistance}, verifier photo distinctness > ${verificationV2Config.phashVerifierMinDistance}, PHASH_MISSING routes to Steward Jury, EXIF soft-safe handling for stripped metadata, ${verificationV2Config.minTreeSpacingMeters} m minimum tree spacing, and a PII-free AI vision pre-screen with a secondary fallback model that fails closed: up to ${verificationV2Config.aiScreenMaxAttempts} attempts, then Steward Jury with AI_UNVERIFIED (rejection >= ${verificationV2Config.aiRejectConfidenceThreshold} gets 1 free re-upload in ${verificationV2Config.aiRejectGraceHours}h or 1 Policing Point contest to Steward Jury). Day-0 visual continuity compares the verifier photo to the planter's prior images (mismatch or unavailable check -> Steward Jury), and sparse-area PLANTING evidence requests a wide-angle landmark photo at full ${epochShareWeights.planting}/${epochShareWeights.survival90d}/${epochShareWeights.survival365d} planter weight.`,
    `- **Local Physical Verification:** ${treeLogicConfig.maxVerifierDistance} km discovery, server-checked GPS within ${verificationV2Config.maxPhysicalVerifyMeters} m standard (up to ${verificationV2Config.adaptiveMaxPhysicalVerifyMeters} m when GPS accuracy is worse than ${verificationV2Config.adaptiveGpsAccuracyThresholdMeters} m), fresh distinct photo, blind vote, ${CUTOFF_VERIFICATIONS}-of-${treeLogicConfig.maxNoOfTreeVerifications} local quorum, referral exclusion, GPS telemetry spoof flags, and max ${verificationV2Config.maxPairwiseVerifications30d} pairwise verifications per 30 days. After ${verificationV2Config.localVerificationWindowDays} days without local quorum, milestones move to a blind Steward Jury (${juryQuorum}-of-${verificationV2Config.juryQuorumMaxVerifications} quorum, \`STEWARD\` / \`GUARDIAN\` tiers, ${honeypotPct}% Honeypot audits, ${verificationV2Config.honeypotSuspensionThreshold} fails in 30 days -> ${verificationV2Config.honeypotSuspensionDays}-day suspension).`,
    `- **Collusion-Ring Detection:** Nightly detection flags rings of ${verificationV2Config.collusionClusterMinSize}-${verificationV2Config.collusionClusterMaxSize} users with more than ${Math.round(verificationV2Config.collusionClusterInternalRatio * 100)}% internal verification edges over 30 days; ${Math.round(verificationV2Config.collusionFlaggedJuryRouteRate * 100)}% of flagged planter milestones route to an out-of-cluster Steward Jury, flagged jurors receive ${Math.round(verificationV2Config.collusionFlaggedHoneypotRate * 100)}% Honeypot Audits (2x standard), and flags expire after ${verificationV2Config.collusionClusterFlagDays} days.`,
    `- **Trust Score & Tiers:** ${trustTierConfig.minScore}–${trustTierConfig.maxScore} (default ${trustTierConfig.defaultScore}) across \`RESTRICTED\`, \`SEEDLING\`, \`PLANTER\`, \`STEWARD\`, \`GUARDIAN\`; stake multipliers ${stakeMultipliers}; daily planting caps ${trustTierConfig.tiers.RESTRICTED.dailyPlantCap} / ${trustTierConfig.tiers.SEEDLING.dailyPlantCap} / ${trustTierConfig.tiers.PLANTER.dailyPlantCap} / ${trustTierConfig.tiers.STEWARD.dailyPlantCap} / ${trustTierConfig.tiers.GUARDIAN.dailyPlantCap}.`,
    `- **Dispute Panel:** ${verificationV2Config.disputePanelSize}-member panel for Tree Reports; unanimous votes auto-resolve; splits, ${verificationV2Config.disputePanelTimeoutHours}h timeout, or Trees in bounties of ${verificationV2Config.highValueBountyAdminThresholdPi} Pi or more escalate to Admin.`,
    `- **Operational Ecosystem Points:** Non-exchangeable credits starting at ${STARTER_POINTS}. Base stakes: ${treeLogicConfig.minPlanterPoints} plant / ${treeLogicConfig.minVerifierPoints} local verify / ${trustTierConfig.baseStakes.JURY_VERIFY} jury / ${TREE_RECOMMENDATION_COST} AI recommendation / ${localBountyLogicConfig.minCreatorPoints} Local Bounty create. Refills: +${operationalPointsConfig.plantingRefill} planting / +${operationalPointsConfig.verifyRefill} verify; ${operationalPointsConfig.activitySoftCap} lifetime activity soft-cap. Rescue refill +${operationalPointsConfig.rescueRefillAmount} once per ${operationalPointsConfig.rescueRefillCooldownDays} days when below ${operationalPointsConfig.rescueRefillAmount} points, 0 pending Trees, and not \`RESTRICTED\`.`,
    `- **Tree Evidence:** Up to ${treeLogicConfig.maxNoOfTreeEvidences} photo or YouTube items showing the Tree and its unique code before verification begins.`,
    `- **Epoch Shares:** ${epochShareWeights.planting} / ${epochShareWeights.survival90d} / ${epochShareWeights.survival365d} (\`PLANTING\` / \`SURVIVAL_90D\` / \`SURVIVAL_365D\`); ${epochShareWeights.localVerifyPlanting} local verify on \`PLANTING\` / ${epochShareWeights.localVerifySurvival} on \`SURVIVAL_90D\` / \`SURVIVAL_365D\`; ${epochShareWeights.juryVerify} jury verify; ${epochShareWeights.honeypotPass} honeypot pass; ${epochShareWeights.policingReport} upheld policing report (+${POLICING_REWARDS} Policing Points); ${epochShareWeights.disputePanel} aligned dispute panelist; ${epochShareWeights.referralActivate} / ${epochShareWeights.referral90d} zero-Sybil referrals (first authentic open-world \`PLANTING\` / \`SURVIVAL_90D\`; 0 on signup).`,
    `- **28-Day Reward Epochs:** Revenue Pots split 70/5/5/20 (Planter / Verifier Rewards, Community Policing, Referral, Platform Development). Each ${epochEconomyConfig.epochDurationDays}-day Epoch budgets up to ${releasePct}% of each active pot (>= ${minActivePotPi} Pi min active pot). Minimum claim ${epochEconomyConfig.minClaimPi} Pi; sub-threshold dust rolls over as \`ROLLOVER\` shares; ${epochEconomyConfig.claimExpiryDays}-day claim expiry returns unclaimed Pi to the originating pot; ${workCapPct}% whale concentration cap on \`WORK\` when >= ${epochEconomyConfig.workConcentrationMinEarners} earners; per-share ceilings ${epochEconomyConfig.maxPiPerShare.WORK} / ${epochEconomyConfig.maxPiPerShare.POLICING} / ${epochEconomyConfig.maxPiPerShare.REFERRAL} Pi/share (\`WORK\` / \`POLICING\` / \`REFERRAL\`). Each Epoch stores a database snapshot of its caps, thresholds, and share weights when it opens; rule changes are published in a 7-day changelog and take effect at the next Epoch.`,
    `- **Survival Escrow Local Bounties:** ${localBountyLogicConfig.minCreatorPoints} operational points to create (refunded on completed deposit) and requires Trust Score >= ${localBountyLogicConfig.minCreatorTrustScore} and a non-\`RESTRICTED\` tier (Supporter points cannot bypass); ${taxPct}% deposit tax to Revenue Pots; ${100 - taxPct}% net escrow split ${plantingTranchePct}% (endDate) / ${survival90TranchePct}% (+${survivalEscrowConfig.day90UnlockOffsetDays}d) / ${survival365TranchePct}% (+${survivalEscrowConfig.day365UnlockOffsetDays}d); Auto-Replant Rollover is the default for empty survival tranches: tax-exempt linked child bounties up to ${survivalEscrowConfig.maxRolloverCycles} rollover cycles with a ${survivalEscrowConfig.minRolloverPi} Pi floor (opt-in \`sweepEmptyTranchesToGlobal\` replaces rollover; dust, \`PLANTING\` empties, and \`QUICK_PLANTING\` remainders sweep to the Planter / Verifier Rewards Pot); \`QUICK_PLANTING\` optional under ${survivalEscrowConfig.defaultMinPi} Pi capped at ${localBountyLogicConfig.maxActiveQuickPlantingPer30d} active or recent QUICK_PLANTING per ${localBountyLogicConfig.quickPlantingWindowDays} days; 0 Track 2 \`WORK\` or \`REFERRAL\` shares on bounty Trees.`,
    `- **Adopt-a-Tree:** ${adoptionConfig.treeMinPi}–${adoptionConfig.treeMaxPi} Pi (presets ${adoptionConfig.treePresetPi.join(" / ")} Pi) lets another User sponsor an existing authentic Tree; no self-adoption. ${treePotPct}% routes to open Revenue Pots and ${treeEscrowPct}% funds a planter survival bonus across the Tree's remaining unverified \`SURVIVAL_90D\` / \`SURVIVAL_365D\` checks (split 50/50 when both remain; 100% to \`SURVIVAL_365D\` if \`SURVIVAL_90D\` is already verified; 100% to open Revenue Pots if the Tree is \`MATURED\`). Multiple co-adopters are allowed; the earliest active adopter earns the First Guardian badge. Failed or archived adopted Trees sweep locked bonus amounts to the Planter / Verifier Rewards Pot. Stewardship sponsorship only — not legal land or tree ownership.`,
    `- **Adopt-a-Hex:** ${adoptionConfig.hexMinPi}–${adoptionConfig.hexMaxPi} Pi (presets ${adoptionConfig.hexPresetPi.join(" / ")} Pi) sponsors guardianship of a Res-8 neighborhood hex; ${hexPotPct}% routes to open Revenue Pots, multiple co-adopters are allowed, and active guardians display the Hex Pi Guardian badge. Dedications are capped at ${adoptionConfig.maxDedicationLength} characters. Not legal land ownership.`,
    `- **Persistent Sponsor Groves:** Creation requires Trust Score >= ${groveConfig.minCreatorTrustScore} (or Admin), a ${groveConfig.creationFeePi} Pi registration fee, planting target ${groveConfig.minPlantingTarget}–${groveConfig.maxPlantingTarget}, and up to ${groveConfig.maxH3Cells} Res-8 H3 cells. A Grove links multiple Local Bounty campaigns and their Trees, preserves history across Auto-Replant Rollovers, exposes a privacy-safe Res-9 GeoJSON audit pack (private Trees export only as approximate H3 Res-9 zones), and offers an embeddable Verified Impact Widget. Verified reforestation ledger only — not certified carbon credits and not legal land or tree ownership.`,
    `- **Rewarded Ad Credits (feature-flagged):** Pi.Ads Rewarded Credits are implemented behind the \`PI_ADS_ENABLED\` / \`NEXT_PUBLIC_PI_ADS_ENABLED\` feature flag and remain pending Pi Core Team approval in Portal -> Dev Ad Network; rewarded ads are not active until Pi Core Team approves the app. A server-verified ad grants either +${adRewardConfig.pointsPerRewardedAd} operational Ecosystem Points (up to the ${operationalPointsConfig.activitySoftCap}-point soft cap) or +${adRewardConfig.freeAiRecsPerRewardedAd} free AI Tree Recommendation, max ${adRewardConfig.maxRewardedAdsPerUtcDay} per UTC day, ${adRewardConfig.epochSharesGranted} Epoch Shares, ${adRewardConfig.policingPointsGranted} Policing Points. Server verification calls \`GET /v2/ads_network/status/{adId}\` and requires \`mediator_ack_status === "granted"\`.`,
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
    `- [Sponsor Groves](${origin}/groves): Persistent public sponsor Groves with verified planting and survival metrics, linked Local Bounty campaigns, privacy-safe Res-9 audit packs, and embeddable Verified Impact Widgets.`,
    `- [Groves and Adoption](${origin}/docs/groves-and-adoption): Exact Adopt-a-Tree, Adopt-a-Hex, Sponsor Grove, audit pack, embed widget, and feature-flagged rewarded ad credit rules.`,
    `- [About](${origin}/about): Mission, story, values, and 2030 vision.`,
    `- [Roadmap](${origin}/roadmap): Live Pi Mainnet features and planned roadmap items (not live yet).`,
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
