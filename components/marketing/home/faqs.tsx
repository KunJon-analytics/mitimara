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
  MIN_EXCHANGE_POINTS,
  REWARD_COOLDOWN_DAYS,
  treeLogicConfig,
} from "@/config/rules";
import { DepotCourse } from "@/components/marketing/depot-primitives";

type FAQItem = {
  question: string;
  answer: string;
  link?: { href: string; label: string };
};

const content: FAQItem[] = [
  {
    question: "How do I earn Pi tokens on MitiMara?",
    answer: `Plant geotagged Trees, complete Tree Verifications within ${treeLogicConfig.maxVerifierDistance} km, and join Local Bounties. Verified work earns Ecosystem Points convertible to Pi starting at ${MIN_EXCHANGE_POINTS} points (${REWARD_COOLDOWN_DAYS}-day cycle).`,
  },
  {
    question: "How does the 2-of-3 Verification Quorum work?",
    answer: `After you lock GPS coordinates and upload Tree Evidence, Users within ${treeLogicConfig.maxVerifierDistance} km inspect the Tree using its unique code. ${CUTOFF_VERIFICATIONS} matching assessments out of ${treeLogicConfig.maxNoOfTreeVerifications} mature the Tree and release rewards.`,
    link: {
      href: "/blog/how-to-verify-a-tree",
      label: "Read verification guide",
    },
  },
  {
    question: "What happens if my Tree fails verification?",
    answer: `Your staked ${treeLogicConfig.minPlanterPoints} Ecosystem Points are forfeited if the Tree fails Verification Quorum. To dispute a matured Tree's verdict, file a Tree Report for Admin review.`,
  },
  {
    question: "Can I edit a Tree's location after submitting?",
    answer:
      "No. Coordinates lock at submission so nearby verifiers always inspect the exact planting site.",
  },
  {
    question: "Where do Pi payouts come from?",
    answer:
      "Points Exchanges draw from open public Revenue Pots funded by a set share of Pi donations and subscriptions. Balances and split ratios stay public.",
    link: {
      href: "/revenue-pots",
      label: "Inspect open Revenue Pots",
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
