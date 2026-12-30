import { Suspense } from "react";
import Link from "next/link";

import { LoginButton } from "@/components/marketing/layout/login-button";
import PaymentButton from "@/components/payments/payment-button";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export default function CTA({ className }: { className?: string }) {
  return (
    <section className={cn("bg-background", className)}>
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <Card className="flex flex-col gap-6 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div className="flex max-w-[54ch] flex-col gap-2">
            <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Fund or join the next cycle
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
              Plant and check nearby trees in Pi Browser to earn Pi rewards, or
              give directly to keep the open pools funded.
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:shrink-0 sm:flex-row">
            <Suspense
              fallback={
                <Button asChild size="lg" className="w-full sm:w-auto">
                  <Link href="/app">Open in Pi Browser</Link>
                </Button>
              }
            >
              <LoginButton
                size="lg"
                buttonText="Open in Pi Browser"
                loggedInText="Open MitiMara App"
                className="w-full sm:w-auto"
              />
            </Suspense>
            <PaymentButton
              purpose="donate"
              variant="outline"
              size="lg"
              className="w-full sm:w-auto"
              buttonText="Donate Pi"
            />
          </div>
        </Card>
      </div>
    </section>
  );
}
