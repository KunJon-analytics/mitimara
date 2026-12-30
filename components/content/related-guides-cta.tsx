import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight } from "lucide-react";

import { LoginButton } from "@/components/marketing/layout/login-button";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getBlogPosts } from "@/lib/content/utils";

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
      className="not-prose mt-14 flex flex-col gap-8 border-t border-border pt-10"
    >
      <div className="rounded-xl border border-border bg-canopy p-6 text-canopy-foreground sm:p-8">
        <h2 className="font-serif text-2xl font-semibold tracking-tight text-canopy-foreground sm:text-3xl">
          See real trees on Pi Mainnet
        </h2>
        <p className="mt-2 max-w-[54ch] text-sm leading-relaxed text-canopy-muted sm:text-base">
          Open the live map to see real plantings with photos and pinned
          locations, or sign in with Pi Browser to plant and check trees nearby.
        </p>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <Suspense
            fallback={
              <Button
                asChild
                variant="pi"
                size="lg"
                className="w-full sm:w-auto"
              >
                <Link href="/app">Sign in with Pi</Link>
              </Button>
            }
          >
            <LoginButton
              variant="pi"
              size="lg"
              buttonText="Sign in with Pi"
              loggedInText="Open MitiMara App"
              className="w-full sm:w-auto"
            />
          </Suspense>
          <Button
            asChild
            variant="outline"
            size="lg"
            className="w-full border-canopy-foreground/30 bg-transparent text-canopy-foreground hover:bg-canopy-foreground/10 hover:text-canopy-foreground sm:w-auto"
          >
            <Link href="/trees">
              Explore Live Trees
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
        <Link
          href="/docs"
          className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-canopy-accent underline underline-offset-4 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-canopy-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canopy"
        >
          Want the exact rules and payout math? Read the Docs
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>

      {related.length > 0 ? (
        <div className="flex flex-col gap-4">
          <h2
            id="related-guides-heading"
            className="font-serif text-2xl font-semibold tracking-tight text-foreground"
          >
            More guides
          </h2>
          <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-3">
            {related.map((post) => (
              <li key={post.slug} className="min-w-0">
                <Card className="flex h-full flex-col justify-between gap-4 p-5">
                  <div className="flex flex-col gap-1.5">
                    <h3 className="font-serif text-lg font-semibold leading-snug tracking-tight text-foreground">
                      {post.metadata.title}
                    </h3>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {post.metadata.summary}
                    </p>
                  </div>
                  <Link
                    href={`/blog/${post.slug}`}
                    className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    Read guide
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </Card>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
