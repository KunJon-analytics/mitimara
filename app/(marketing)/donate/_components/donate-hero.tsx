import Link from "next/link";
import { ArrowDown, Check } from "lucide-react";

import { cn } from "@/lib/utils";
import PaymentButton from "@/components/payments/payment-button";
import {
  DepotButtonLabel,
  DepotCourse,
  depotOutlineOnCalicoBtnClass,
  depotPrimaryBtnOnCalicoClass,
} from "@/components/marketing/depot-primitives";
import { verificationV2Config } from "@/config/rules";

const proofLines = [
  "Real trees with live photos and locked map pins you can inspect on the public map.",
  `Nearby neighbors confirm each planting with a fresh photo from within ${verificationV2Config.maxPhysicalVerifyMeters} m.`,
  "Every one-time gift splits 100% across open Pi pools: 70% Planter & Verifier Rewards, 5% Community Policing, 5% Referrals, and 20% Platform Development.",
] as const;

export function DonateHero() {
  return (
    <DepotCourse tone="calico" seamTop={false} className="py-10 sm:py-14">
      <div className="grid gap-8 lg:grid-cols-12 lg:items-end lg:gap-10">
        <div className="space-y-6 lg:col-span-7">
          <h1 className="depot-display text-[clamp(2.6rem,8vw,4.5rem)] font-extrabold text-[var(--depot-calico-ink)] [text-wrap:balance]">
            Fund Real Trees With Pi
          </h1>

          <p className="max-w-[54ch] text-base leading-relaxed text-[var(--depot-calico-muted)] sm:text-lg">
            Your Pi goes straight into open pools that pay real planters and the
            neighbors who confirm their trees. Follow every tree, photo, and
            pool balance yourself on Pi Mainnet.
          </p>

          <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
            <PaymentButton
              purpose="donate"
              size="lg"
              className={cn(depotPrimaryBtnOnCalicoClass, "w-full sm:w-auto")}
              buttonText="Donate Pi Now"
            />
            <Link
              href="#transparency"
              className={cn(
                depotOutlineOnCalicoBtnClass,
                "inline-flex w-full items-center justify-center sm:w-auto"
              )}
            >
              <DepotButtonLabel>
                <span>See Where Pi Goes</span>
                <ArrowDown className="h-4 w-4" />
              </DepotButtonLabel>
            </Link>
          </div>
        </div>

        <ul className="divide-y divide-dashed divide-[#0e3a2e]/25 border-y border-[#0e3a2e]/25 text-sm lg:col-span-5">
          {proofLines.map((line) => (
            <li
              key={line}
              className="flex items-start gap-3 py-3.5 text-[var(--depot-calico-ink)]"
            >
              <Check
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--depot-green)]"
              />
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </div>
    </DepotCourse>
  );
}
