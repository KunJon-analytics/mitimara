import { Suspense } from "react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { LoginButton } from "@/components/marketing/layout/login-button";
import PaymentButton from "@/components/payments/payment-button";
import {
  DepotButtonLabel,
  DepotCourse,
  depotOutlineAdaptiveBtnClass,
  depotPrimaryBtnClass,
} from "@/components/marketing/depot-primitives";

export default function CTA({ className }: { className?: string }) {
  return (
    <DepotCourse tone="prose" className={cn("py-10 sm:py-14", className)}>
      <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
        <div className="max-w-[54ch]">
          <h2 className="depot-display text-3xl font-extrabold text-[var(--depot-calico-ink)] dark:text-[var(--depot-prose-ink)]">
            Fund or Join the Next Cycle
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)] sm:text-base">
            Plant and verify Trees in Pi Browser to earn Ecosystem Points, or
            donate Pi directly to keep Revenue Pots funded.
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:shrink-0">
          <Suspense
            fallback={
              <Button asChild className={cn(depotPrimaryBtnClass, "w-full sm:w-auto")}>
                <Link href="/app">
                  <DepotButtonLabel>Start in Pi Browser</DepotButtonLabel>
                </Link>
              </Button>
            }
          >
            <LoginButton
              buttonText="Start in Pi Browser"
              loggedInText="Open MitiMara App"
              className={cn(depotPrimaryBtnClass, "w-full sm:w-auto")}
            />
          </Suspense>
          <PaymentButton
            purpose="donate"
            size="lg"
            variant="outline"
            className={cn(depotOutlineAdaptiveBtnClass, "w-full sm:w-auto")}
            buttonText="Donate Pi"
          />
        </div>
      </div>
    </DepotCourse>
  );
}
