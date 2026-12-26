import {
  CUTOFF_VERIFICATIONS,
  MIN_EXCHANGE_POINTS,
  MIN_POLICING_POINTS,
  PLANTER_ECOSYSTEM_REWARD,
  POLICING_REWARDS,
  REWARD_COOLDOWN_DAYS,
  STARTER_POINTS,
  TREE_RECOMMENDATION_COST,
  VERIFIER_ECOSYSTEM_REWARD,
  localBountyLogicConfig,
  subscriptionConfig,
  treeLogicConfig,
} from "@/config/rules";
import { ACTIVE_COUNTRIES, siteConfig } from "@/config/site";

export type LlmsPostEntry = {
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
};

export function buildLlmsTxt(input: {
  readonly baseUrl: string;
  readonly posts: readonly LlmsPostEntry[];
}): string {
  const origin = input.baseUrl.replace(/\/+$/, "");

  const postLines = input.posts.map(
    (post) => `- [${post.title}](${origin}/blog/${post.slug}): ${post.summary}`,
  );

  return [
    `# ${siteConfig.name}`,
    "",
    `> ${siteConfig.description}`,
    "",
    `Live on Pi Mainnet across ${ACTIVE_COUNTRIES} countries.`,
    "",
    "## Core Rules",
    "",
    `- **Verification Quorum:** ${CUTOFF_VERIFICATIONS}-of-${treeLogicConfig.maxNoOfTreeVerifications} matching Tree Verifications required within ${treeLogicConfig.maxVerifierDistance} km.`,
    `- **Stakes & Rewards:** Planters stake ${treeLogicConfig.minPlanterPoints} Ecosystem Points (earn +${PLANTER_ECOSYSTEM_REWARD} pts when verified). Matching verifiers stake ${treeLogicConfig.minVerifierPoints} Ecosystem Points (earn +${VERIFIER_ECOSYSTEM_REWARD} pts).`,
    `- **Tree Evidence:** Up to ${treeLogicConfig.maxNoOfTreeEvidences} photo or YouTube items showing the Tree and its unique code before verification begins.`,
    `- **Starter Reserve & Points Exchange:** New Users start with ${STARTER_POINTS} Ecosystem Points. Minimum Points Exchange is ${MIN_EXCHANGE_POINTS} pts on a ${REWARD_COOLDOWN_DAYS}-day cycle, funded from open public Revenue Pots.`,
    `- **Subscriptions & Impact:** ${subscriptionConfig.fee} Pi = ${subscriptionConfig.userPointsPerPi} Ecosystem Points (~${subscriptionConfig.treesPlantedPerPi} trees planted per Pi).`,
    `- **Community Policing:** Separate Policing Points balance (${MIN_POLICING_POINTS} pt to file a Tree Report; +${POLICING_REWARDS} pts reward on valid report/contest).`,
    `- **Local Bounties:** Geographically bounded, time-limited Pi reward pools (${localBountyLogicConfig.minCreatorPoints} Ecosystem Points minimum to create; ${localBountyLogicConfig.tax * 100}% platform tax).`,
    `- **AI Tree Recommendation:** ${TREE_RECOMMENDATION_COST} Ecosystem Points per regional climate-aware planting guide.`,
    `- **Authentication:** Native Pi Browser SDK for authentication and on-chain Pi Payments, plus **Pi Sign-In** OAuth (\`username\`, \`wallet_address\` scopes) for ordinary desktop and mobile browsers.`,
    "",
    "## Primary Public Pages",
    "",
    `- [Home](${origin}): Overview, live Pi Mainnet telemetry, verification roll, dual points, and recent verified Trees.`,
    `- [Live Trees Map](${origin}/trees): Public interactive map and crawlable ledger of planted and verified Trees.`,
    `- [Open Revenue Pots](${origin}/revenue-pots): Live public balances and inbound Pi split fractions.`,
    `- [Donate Pi](${origin}/donate): Fund verified reforestation and open Revenue Pots.`,
    `- [About](${origin}/about): Mission, story, values, and 2030 vision.`,
    `- [Roadmap](${origin}/roadmap): Live Pi Mainnet features and upcoming milestones.`,
    `- [Blog & Field Guides](${origin}/blog): Planting, verification, policing, and economic model guides.`,
    "",
    "## Field Guides",
    "",
    ...postLines,
    "",
    "## Official Channels",
    "",
    `- X / Twitter: ${siteConfig.links.twitter}`,
    `- Telegram: ${siteConfig.links.telegram}`,
    `- GitHub: ${siteConfig.links.github}`,
    "",
  ].join("\n");
}
