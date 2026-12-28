import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight } from "lucide-react";

import {
  DepotButtonLabel,
  depotOutlineOnGreenBtnClass,
  depotPrimaryBtnClass,
} from "@/components/marketing/depot-primitives";
import { LoginButton } from "@/components/marketing/layout/login-button";
import { Button } from "@/components/ui/button";
import { getBlogPosts } from "@/lib/content/utils";
import { cn } from "@/lib/utils";

type RelatedGuidesCtaProps = {
  currentSlug: string;
};

export function RelatedGuidesCta({ currentSlug }: RelatedGuidesCtaProps) {
  const related = getBlogPosts()
    .filter((post) => post.slug !== currentSlug)
    .sort(
      (a, b) =>
        new Date(b.metadata.publishedAt).getTime() -
        new Date(a.metadata.publishedAt).getTime(),
    )
    .slice(0, 3);

  return (
    <section
      aria-labelledby="related-guides-heading"
      className="not-prose mt-14 space-y-8 border-t-2 border-dashed border-[#0e3a2e]/25 pt-10 dark:border-[#ffd200]/30"
    >
      <div className="depot-weave-green border border-[#0b2d23] p-6 text-[var(--depot-on-green)] sm:p-8 dark:border-[#ffd200]/45">
        <h2 className="depot-display text-2xl font-extrabold text-[var(--depot-yellow)] sm:text-3xl">
          See Real Trees on Pi Mainnet
        </h2>
        <p className="mt-2 max-w-[54ch] text-sm leading-relaxed text-[var(--depot-on-green-muted)] sm:text-base">
          Open the live map to see real plantings with photos and pinned
          locations, or sign in with Pi Browser to plant and check trees nearby.
        </p>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <Suspense
            fallback={
              <Button
                asChild
                className={cn(depotPrimaryBtnClass, "w-full sm:w-auto")}
              >
                <Link href="/app">
                  <DepotButtonLabel>Sign in with Pi</DepotButtonLabel>
                </Link>
              </Button>
            }
          >
            <LoginButton
              buttonText="Sign in with Pi"
              loggedInText="Open MitiMara App"
              className={cn(depotPrimaryBtnClass, "w-full sm:w-auto")}
            />
          </Suspense>
          <Link
            href="/trees"
            className={cn(
              depotOutlineOnGreenBtnClass,
              "inline-flex w-full items-center justify-center sm:w-auto",
            )}
          >
            <DepotButtonLabel>
              <span>Explore Live Trees</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </DepotButtonLabel>
          </Link>
        </div>
        <Link
          href="/docs"
          className="depot-label mt-4 inline-flex items-center gap-1 text-xs font-bold text-[var(--depot-yellow)] underline underline-offset-4 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]"
        >
          <span>Want the exact rules and payout math? Read the Docs</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {related.length > 0 ? (
        <div className="space-y-4">
          <h2
            id="related-guides-heading"
            className="depot-display text-2xl font-extrabold text-[var(--depot-calico-ink)] dark:text-[var(--depot-yellow)]"
          >
            More Guides
          </h2>
          <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-3">
            {related.map((post) => (
              <li
                key={post.slug}
                className="flex flex-col justify-between border border-[#0e3a2e]/25 bg-[#f7f4ec] p-4 text-[var(--depot-calico-ink)] dark:border-[#ffd200]/30 dark:bg-[#09271f]/65 dark:text-[var(--depot-on-green)]"
              >
                <div>
                  <h3 className="depot-display text-lg font-bold leading-snug">
                    {post.metadata.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--depot-calico-muted)] dark:text-[var(--depot-on-green-muted)]">
                    {post.metadata.summary}
                  </p>
                </div>
                <Link
                  href={`/blog/${post.slug}`}
                  className="depot-label mt-4 inline-flex items-center gap-1 text-xs font-bold text-[var(--depot-green)] underline-offset-4 hover:underline dark:text-[var(--depot-yellow)]"
                >
                  <span>Read Guide</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
