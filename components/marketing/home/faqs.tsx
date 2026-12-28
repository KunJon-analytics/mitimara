import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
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
  treeLogicConfig,
  trustTierConfig,
  verificationV2Config,
} from "@/config/rules";
import { DepotCourse } from "@/components/marketing/depot-primitives";

type FAQItem = {
  question: string;
  answer: string;
  link?: { href: string; label: string };
};

const juryQuorum = getVerificationQuorum(
  verificationV2Config.juryQuorumMaxVerifications,
);
const releasePct = Math.round(epochEconomyConfig.potReleaseFraction * 100);
const workConcentrationPct = Math.round(
  epochEconomyConfig.workConcentrationCap * 100,
);
const taxPct = Math.round(localBountyLogicConfig.tax * 100);
const plantingTranchePct = Math.round(
  survivalEscrowConfig.trancheFractions.PLANTING * 100,
);
const survival90TranchePct = Math.round(
  survivalEscrowConfig.trancheFractions.SURVIVAL_90D * 100,
);
const survival365TranchePct = Math.round(
  survivalEscrowConfig.trancheFractions.SURVIVAL_365D * 100,
);

const content: FAQItem[] = [
  {
    question: "How do I earn Pi on MitiMara?",
    answer: `Verified open-world work earns Epoch Shares that settle into Pi payouts at the close of each ${epochEconomyConfig.epochDurationDays}-day Reward Epoch. Pre-funded Local Bounties pay directly from their own escrow through Quick Planting claims or Survival Escrow tranches.`,
    link: {
      href: "/revenue-pots",
      label: "Inspect open Revenue Pots",
    },
  },
  {
    question: "How is a Tree verified?",
    answer: `After you lock GPS coordinates and upload Tree Evidence, nearby Users within ${treeLogicConfig.maxVerifierDistance} km discover the Tree and inspect it from within ${verificationV2Config.maxPhysicalVerifyMeters} m with a fresh photo. Local quorum requires ${CUTOFF_VERIFICATIONS} matching assessments of ${treeLogicConfig.maxNoOfTreeVerifications}. If local quorum does not close within ${verificationV2Config.localVerificationWindowDays} days, the milestone escalates to a blind Steward Jury requiring ${juryQuorum} of ${verificationV2Config.juryQuorumMaxVerifications}. A ${Math.round(verificationV2Config.honeypotRate * 100)}% honeypot rate checks jury accuracy, and verifiers are limited to ${verificationV2Config.maxPairwiseVerifications30d} verifications per planter in 30 days.`,
    link: {
      href: "/blog/how-to-verify-a-tree",
      label: "Read verification guide",
    },
  },
  {
    question: "What Epoch Shares does verified work earn?",
    answer: `Open-world milestones earn ${epochShareWeights.planting} WORK shares at PLANTING, ${epochShareWeights.survival90d} at 90-day survival, and ${epochShareWeights.survival365d} at 1-year survival for authentic planters. Aligned local verifiers earn ${epochShareWeights.localVerify} shares, Steward Jury and honeypot passes earn ${epochShareWeights.juryVerify}, upheld Tree Reports earn ${epochShareWeights.policingReport} POLICING shares, and aligned Dispute Panel votes earn ${epochShareWeights.disputePanel} POLICING shares. First authentic PLANTING by a referred User earns the referrer ${epochShareWeights.referralActivate} REFERRAL shares, and first authentic SURVIVAL_90D adds ${epochShareWeights.referral90d} more. Local Bounty Trees mint 0 open-world WORK shares.`,
  },
  {
    question: "How are Reward Epoch budgets capped and paid?",
    answer: `Inbound Pi splits 70/5/5/20 across the Planter / Verifier, Community Policing, Referral, and Platform Development Pots. Each ${epochEconomyConfig.epochDurationDays}-day Epoch budgets up to ${releasePct}% of each active pool while any pool below ${epochEconomyConfig.minActivePotPi} Pi accumulates. Per-share caps are ${epochEconomyConfig.maxPiPerShare.WORK} Pi for WORK, ${epochEconomyConfig.maxPiPerShare.POLICING} Pi for POLICING, and ${epochEconomyConfig.maxPiPerShare.REFERRAL} Pi for REFERRAL. When ${epochEconomyConfig.workConcentrationMinEarners} or more Users hold WORK shares, any single User is capped at ${workConcentrationPct}% of the WORK budget. Claims start at ${epochEconomyConfig.minClaimPi} Pi, dust rolls into the next Epoch, and unclaimed payouts expire after ${epochEconomyConfig.claimExpiryDays} days and return to their originating Pot.`,
  },
  {
    question: "How do Survival Escrow Local Bounties pay out?",
    answer: `Local Bounties of ${survivalEscrowConfig.defaultMinPi} Pi or more use Survival Escrow mode. After the ${taxPct}% deposit fee, net escrow splits ${plantingTranchePct}% planting, ${survival90TranchePct}% 90-day survival, and ${survival365TranchePct}% 1-year survival. Tranches unlock at the bounty end date, +${survivalEscrowConfig.day90UnlockOffsetDays} days, and +${survivalEscrowConfig.day365UnlockOffsetDays} days. A survival tranche with zero surviving Trees sweeps cleanly into the Planter / Verifier Rewards Pot. Bounties under ${survivalEscrowConfig.defaultMinPi} Pi may still use Quick Planting.`,
  },
  {
    question: "What are Ecosystem Points used for?",
    answer: `Ecosystem Points are operational credits and are not exchanged directly for Pi. New Users start with ${STARTER_POINTS} points. Planting stakes ${treeLogicConfig.minPlanterPoints} points, local verification stakes ${treeLogicConfig.minVerifierPoints}, jury verification stakes ${trustTierConfig.baseStakes.JURY_VERIFY}, Tree Recommendations cost ${TREE_RECOMMENDATION_COST} points, and Local Bounty creation costs ${localBountyLogicConfig.minCreatorPoints}. Authentic milestones refund the stake plus a small refill (+${operationalPointsConfig.plantingRefill} planting, +${operationalPointsConfig.verifyRefill} verification) soft-capped at ${operationalPointsConfig.activitySoftCap}. Below ${operationalPointsConfig.rescueRefillAmount} points, non-RESTRICTED Users with no pending Trees can claim a +${operationalPointsConfig.rescueRefillAmount} rescue refill once every ${operationalPointsConfig.rescueRefillCooldownDays} days.`,
    link: {
      href: "/app/exchange/ecosystem",
      label: "View Points Exchange archive",
    },
  },
  {
    question: "What does a Pi Supporter subscription include?",
    answer: `A ${subscriptionConfig.fee} Pi subscription routes 70/5/5/20 into the four Revenue Pots and grants +${subscriptionConfig.userPointsPerPi} operational points, ${operationalPointsConfig.supporterDurationDays} days of Supporter status, and ${operationalPointsConfig.supporterFreeAiRecs} free AI Tree Recommendations. It mints zero Epoch Shares.`,
  },
  {
    question: "What happens if a Tree fails verification or gets reported?",
    answer: `A milestone resolved VERIFIED_FAKE forfeits the planter's stake, and colluding authentic verifiers lose trust score. A Tree Report costs ${MIN_POLICING_POINTS} Policing Point and opens a ${verificationV2Config.disputePanelSize}-member Dispute Panel. Unanimous panel votes resolve low-value cases automatically; split votes, ${verificationV2Config.disputePanelTimeoutHours}-hour timeouts, or bounties of ${verificationV2Config.highValueBountyAdminThresholdPi} Pi or more escalate to Admin review. Upheld reports earn +${POLICING_REWARDS} Policing Points and ${epochShareWeights.policingReport} POLICING shares.`,
  },
];

export function FAQs() {
  return (
    <DepotCourse id="faq" tone="prose" className="py-10 sm:py-14">
      <div className="grid gap-8 lg:grid-cols-12 lg:gap-10">
        <div className="lg:col-span-4">
          <h2 className="depot-display text-3xl font-extrabold text-[var(--depot-calico-ink)] dark:text-[var(--depot-prose-ink)] sm:text-4xl">
            Frequently Asked Questions
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)] sm:text-base">
            Can&apos;t find what you need? Reach the community on{" "}
            <Link
              href="/telegram"
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-[var(--depot-green)] underline underline-offset-4 hover:opacity-80 dark:text-[var(--depot-yellow)]"
            >
              Telegram
            </Link>{" "}
            or browse the{" "}
            <Link
              href="/blog"
              className="font-semibold text-[var(--depot-green)] underline underline-offset-4 hover:opacity-80 dark:text-[var(--depot-yellow)]"
            >
              field guides
            </Link>
            .
          </p>
        </div>

        <div className="lg:col-span-8">
          <Accordion
            type="single"
            collapsible
            className="w-full border-y border-[var(--depot-green)]/25 dark:border-[#ffd200]/30"
          >
            {content.map((faq, i) => (
              <AccordionItem
                key={faq.question}
                value={`item-${i}`}
                className="border-b border-dashed border-[var(--depot-green)]/25 last:border-b-0 dark:border-[#ffd200]/25"
              >
                <AccordionTrigger className="py-4 text-left text-base font-semibold text-[var(--depot-calico-ink)] hover:text-[var(--depot-green)] hover:no-underline dark:text-[var(--depot-prose-ink)] dark:hover:text-[var(--depot-yellow)]">
                  {faq.question}
                </AccordionTrigger>
                <AccordionContent className="pb-5 text-sm leading-relaxed text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)] sm:text-base">
                  <p className="max-w-[65ch]">{faq.answer}</p>
                  {faq.link ? (
                    <Link
                      href={faq.link.href}
                      className="depot-label mt-3 inline-flex items-center gap-1 text-xs font-bold text-[var(--depot-green)] underline underline-offset-4 hover:opacity-80 dark:text-[var(--depot-yellow)]"
                    >
                      <span>{faq.link.label}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  ) : null}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </div>
    </DepotCourse>
  );
}
