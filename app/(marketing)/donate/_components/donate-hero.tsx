import Link from "next/link";
import { ArrowDown, ArrowRight, Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import PaymentButton from "@/components/payments/payment-button";
import { adoptionConfig, verificationV2Config } from "@/config/rules";

const treeRange = `${adoptionConfig.treeMinPi}–${adoptionConfig.treeMaxPi} Pi`;
const hexRange = `${adoptionConfig.hexMinPi}–${adoptionConfig.hexMaxPi} Pi`;
const treePotPct = Math.round(adoptionConfig.treePotFraction * 100);
const treeEscrowPct = Math.round(adoptionConfig.treeEscrowFraction * 100);

const proofLines = [
  `Adopt-a-Tree (${treeRange}) backs one tree's survival checks: ${treePotPct}% to open pools and ${treeEscrowPct}% to the planter's survival bonus.`,
  `Adopt-a-Hex (${hexRange}) guards a neighborhood cell on the Living Grid, with 100% routed to open pools.`,
  "Persistent Sponsor Groves group local tree drives under one public page with a Verified Impact Widget and audit pack.",
  "Every one-time gift splits 100% across open Pi pools: 70% Planter & Verifier Rewards, 5% Community Policing, 5% Referrals, and 20% Platform Development.",
] as const;

export function DonateHero() {
  return (
    <section className="border-b border-border bg-background">
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-16 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-end lg:gap-10">
          <div className="flex flex-col gap-6 lg:col-span-7">
            <h1 className="font-serif text-[clamp(2.5rem,7vw,4.5rem)] font-semibold leading-[1.06] tracking-[-0.025em] text-foreground [text-wrap:balance]">
              Adopt a tree, guard a hex, or fund open pools
            </h1>

            <p className="max-w-[54ch] text-base leading-relaxed text-muted-foreground sm:text-lg">
              Back one tree&apos;s survival checks, guard a neighborhood cell on
              the Living Grid, or sponsor a Grove with Pi. Or send a one-time
              gift straight into open pools that pay real planters and the
              neighbors who confirm their trees. Follow every tree, photo, and
              pool balance yourself on Pi Mainnet.
            </p>

            <p className="max-w-[54ch] text-sm leading-relaxed text-foreground">
              Pi KYC proves a real person — nearby{" "}
              {verificationV2Config.maxPhysicalVerifyMeters} m checks and
              survival escrow prove the work.
            </p>

            <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
              <PaymentButton
                purpose="donate"
                variant="pi"
                size="lg"
                className="w-full sm:w-auto"
                buttonText="Fund Open Pi Pools"
              />
              <Button
                asChild
                variant="outline"
                size="lg"
                className="w-full sm:w-auto"
              >
                <Link href="#adopt">
                  Adopt a Tree or Hex
                  <ArrowDown className="size-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="lg"
                className="w-full sm:w-auto"
              >
                <Link href="/groves">
                  Sponsor a Grove
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </div>

          <ul className="flex flex-col divide-y divide-border border-y border-border text-sm lg:col-span-5">
            {proofLines.map((line) => (
              <li
                key={line}
                className="flex items-start gap-3 py-3.5 text-foreground"
              >
                <Check
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-primary"
                />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
