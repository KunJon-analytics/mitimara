import Link from "next/link";
import { ArrowUpRight, ChevronDown } from "lucide-react";

import {
  adoptionConfig,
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
    answer: `No. You can adopt a living tree for ${adoptionConfig.treeMinPi}–${adoptionConfig.treeMaxPi} Pi, guard a neighborhood grid cell (hex) for ${adoptionConfig.hexMinPi}–${adoptionConfig.hexMaxPi} Pi on the Living Grid, back a Sponsor Grove, or check nearby trees within ${treeLogicConfig.maxVerifierDistance} km from wherever you are. Adoption and Grove support are stewardship only and do not convey legal land or tree ownership.`,
    link: {
      href: "/docs/groves-and-adoption",
      label: "Read the adoption and Grove rules",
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
      "One-time donations and one-time 1 Pi Supporter payments split 100% across four open pools: 70% Planter and Verifier Rewards, 5% Community Policing, 5% Referrals, and 20% Platform Development. Each 28-day cycle pays confirmed work from the active pools. Local tree drives pay from their own pre-funded Pi pool.",
    link: {
      href: "/docs/points-and-rewards",
      label: "Read the exact pool rules",
    },
  },
  {
    question: "What do I get for 1 Pi Supporter?",
    answer: `A one-time ${subscriptionConfig.fee} Pi Supporter payment adds +${subscriptionConfig.userPointsPerPi} activity points, ${operationalPointsConfig.supporterDurationDays} days of Supporter status, and ${operationalPointsConfig.supporterFreeAiRecs} free AI tree tips. It does not renew automatically. Its Pi splits across the four open pools like a donation. It adds no reward shares, so it never reduces what planters and checkers earn.`,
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
    question: "Can I back a specific tree, neighborhood, or group of drives?",
    answer: `Yes. Adopt-a-Tree backs one existing tree's survival checks with ${adoptionConfig.treeMinPi}–${adoptionConfig.treeMaxPi} Pi. Adopt-a-Hex supports guardianship of one neighborhood area with ${adoptionConfig.hexMinPi}–${adoptionConfig.hexMaxPi} Pi. Sponsor Groves group local tree drives under one public page for ${groveConfig.creationFeePi} Pi. All are one-time Pi payments made in Pi Browser, and adoption or Grove support does not convey legal land or tree ownership.`,
    link: {
      href: "/docs/groves-and-adoption",
      label: "Read the adoption and Grove rules",
    },
  },
  {
    question: "Do I need Pi Browser?",
    answer:
      "You can browse the live trees map, open Pi pools, guides, Docs, and ask Mara in any browser. On-chain Pi payments, including donations, Supporter payments, local tree drives, and reward claims, run inside Pi Browser.",
    link: {
      href: "/docs/pi-signin-and-payments",
      label: "See Pi sign-in and payment details",
    },
  },
];

export function FAQs() {
  return (
    <section id="faq" className="bg-background">
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-12 lg:gap-10">
          <div className="flex flex-col gap-3 lg:col-span-4">
            <h2 className="font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              Frequently asked questions
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
              Can&apos;t find what you need? Reach the community on{" "}
              <Link
                href="/telegram"
                target="_blank"
                rel="noreferrer"
                className="font-medium text-primary underline underline-offset-4 hover:text-primary/80"
              >
                Telegram
              </Link>{" "}
              or browse the{" "}
              <Link
                href="/blog"
                className="font-medium text-primary underline underline-offset-4 hover:text-primary/80"
              >
                Guides
              </Link>
              .
            </p>
          </div>

          <div className="lg:col-span-8">
            <div className="w-full rounded-xl border border-border bg-card px-4 text-card-foreground sm:px-6">
              {content.map((faq, index) => (
                <details
                  key={faq.question}
                  open={index === 0}
                  className="group border-b border-border last:border-b-0"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-left font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background [&::-webkit-details-marker]:hidden">
                    <span>{faq.question}</span>
                    <ChevronDown
                      className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180"
                      aria-hidden="true"
                    />
                  </summary>
                  <div className="pb-5 text-sm leading-relaxed text-muted-foreground">
                    <p className="max-w-[65ch]">{faq.answer}</p>
                    {faq.link ? (
                      <Link
                        href={faq.link.href}
                        className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary underline underline-offset-4 hover:text-primary/80"
                      >
                        <span>{faq.link.label}</span>
                        <ArrowUpRight className="size-4" aria-hidden="true" />
                      </Link>
                    ) : null}
                  </div>
                </details>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
