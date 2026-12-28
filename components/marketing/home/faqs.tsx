import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  STARTER_POINTS,
  epochEconomyConfig,
  localBountyLogicConfig,
  operationalPointsConfig,
  subscriptionConfig,
  survivalEscrowConfig,
  treeLogicConfig,
  verificationV2Config,
} from "@/config/rules";
import { DepotCourse } from "@/components/marketing/depot-primitives";

type FAQItem = {
  question: string;
  answer: string;
  link?: { href: string; label: string };
};

const content: FAQItem[] = [
  {
    question: "How do I earn Pi?",
    answer: `Plant a real tree and keep it alive, check a nearby tree with a fresh photo, or help review reports. Every ${epochEconomyConfig.epochDurationDays} days, up to a quarter of each active pool pays out to confirmed work. Local tree drives pay from their own Pi pool as trees reach each check-in.`,
    link: {
      href: "/docs/points-and-rewards",
      label: "Read the full payout rules",
    },
  },
  {
    question: "Do I need land to help?",
    answer: `No. You can check a nearby tree within ${treeLogicConfig.maxVerifierDistance} km from wherever you are, or fund real growth with a one-time gift or a local tree drive.`,
    link: {
      href: "/docs/verification-and-survival",
      label: "See how nearby checks work",
    },
  },
  {
    question: "How does a tree get checked?",
    answer: `After you plant and snap a live photo with the tree code, neighbors within ${treeLogicConfig.maxVerifierDistance} km see it on the map. A neighbor walks over and takes a fresh photo from within ${verificationV2Config.maxPhysicalVerifyMeters} m. Two matching checks confirm the tree. If nobody nearby can reach it within ${verificationV2Config.localVerificationWindowDays} days, trusted community reviewers step in.`,
    link: {
      href: "/docs/verification-and-survival",
      label: "Read the verification rules",
    },
  },
  {
    question: "What are starter points?",
    answer: `New users start with ${STARTER_POINTS} free starter points. Planting uses ${treeLogicConfig.minPlanterPoints} points and checking uses ${treeLogicConfig.minVerifierPoints}. When the work is confirmed, the points come back with a small top-up. Points help keep spam out and never convert to Pi.`,
    link: {
      href: "/docs/points-and-rewards",
      label: "Read how points work",
    },
  },
  {
    question: "Where does the Pi come from?",
    answer:
      "One-time donations and 1 Pi Supporter subscriptions split 100% across four open pools: 70% Planter and Verifier Rewards, 5% Community Policing, 5% Referrals, and 20% Platform Development. Each 28-day cycle pays confirmed work from the active pools. Local tree drives pay from their own pre-funded Pi pool.",
    link: {
      href: "/docs/points-and-rewards",
      label: "Read the exact pool rules",
    },
  },
  {
    question: "What do I get for 1 Pi Supporter?",
    answer: `A ${subscriptionConfig.fee} Pi Supporter subscription adds +${subscriptionConfig.userPointsPerPi} activity points, ${operationalPointsConfig.supporterDurationDays} days of Supporter status, and ${operationalPointsConfig.supporterFreeAiRecs} free AI tree tips. Its Pi splits across the four open pools like a donation. It adds no reward shares, so it never reduces what planters and checkers earn.`,
    link: {
      href: "/docs/pi-signin-and-payments",
      label: "See how Pi payments work",
    },
  },
  {
    question: "Can I sponsor a local tree drive?",
    answer: `Yes. You can fund a town, school, or neighborhood planting drive with its own Pi pool. It costs ${localBountyLogicConfig.minCreatorPoints} starter points to create. For drives of ${survivalEscrowConfig.defaultMinPi} Pi or more, payouts release in three stages tied to planting, 90-day survival, and one-year survival. Smaller drives can use a simple quick payout.`,
    link: {
      href: "/docs/local-bounties-and-escrow",
      label: "Read the local drive rules",
    },
  },
  {
    question: "Do I need Pi Browser?",
    answer:
      "You can browse the live trees map, open Pi pools, guides, Docs, and ask Mara in any browser. On-chain Pi payments, including donations, Supporter subscriptions, local tree drives, and reward claims, run inside Pi Browser.",
    link: {
      href: "/docs/pi-signin-and-payments",
      label: "See Pi sign-in and payment details",
    },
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
              Guides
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
