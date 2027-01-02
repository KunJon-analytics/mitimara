import { ArrowRight, Rss } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import {
  defaultMetadata,
  ogMetadata,
  twitterMetadata,
} from "@/app/shared-metadata";
import { Timeline } from "@/components/content/timeline";
import { JsonLd } from "@/components/seo/json-ld";
import { Button } from "@/components/ui/button";
import { env } from "@/env.mjs";
import { getBlogPosts } from "@/lib/content/utils";
import { buildBreadcrumbJsonLd } from "@/lib/seo/json-ld";

const ITEMS_PER_PAGE = 24;

export const revalidate = 36000;

const blogTitle = "Guides & Stories";
const blogDescription =
  "Plain-English guides for planting trees, checking nearby trees, funding local growth, and following MitiMara on Pi Mainnet.";
const blogOgImage = `/api/og?title=${encodeURIComponent(blogTitle)}&description=${encodeURIComponent(blogDescription)}`;

export const metadata: Metadata = {
  ...defaultMetadata,
  title: blogTitle,
  description: blogDescription,
  alternates: {
    canonical: "/blog",
  },
  openGraph: {
    ...ogMetadata,
    title: blogTitle,
    description: blogDescription,
    images: [blogOgImage],
  },
  twitter: {
    ...twitterMetadata,
    title: blogTitle,
    description: blogDescription,
    images: [blogOgImage],
  },
};

export default function Post() {
  const posts = getBlogPosts()
    .sort(
      (a, b) =>
        new Date(b.metadata.publishedAt).getTime() -
        new Date(a.metadata.publishedAt).getTime()
    )
    .slice(0, ITEMS_PER_PAGE);

  return (
    <section className="bg-background">
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <JsonLd
          data={buildBreadcrumbJsonLd(env.NEXT_PUBLIC_APP_URL, [
            { name: "Home", path: "/" },
            { name: "Guides", path: "/blog" },
          ])}
        />
        <Timeline
          title="Guides & Stories"
          description="Plain-English guides for planting trees, checking nearby trees, funding local growth, and following MitiMara on Pi Mainnet."
          actions={
            <Button variant="outline" size="icon" asChild>
              <a href="/blog/feed.xml" target="_blank" rel="noreferrer">
                <Rss className="size-4" aria-hidden="true" />
                <span className="sr-only">RSS feed</span>
              </a>
            </Button>
          }
        >
          {posts.map((post, i) => (
            <Timeline.Article
              key={post.slug}
              publishedAt={post.metadata.publishedAt}
              imageSrc={`/${post.metadata.image ?? "assets/og/blog/default.png"}`}
              title={post.metadata.title}
              href={`/blog/${post.slug}`}
              priority={i < 2}
            >
              <p className="max-w-[65ch] text-sm leading-relaxed text-muted-foreground sm:text-base">
                {post.metadata.summary}
              </p>
              <div>
                <Link
                  href={`/blog/${post.slug}`}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  Read guide
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </div>
            </Timeline.Article>
          ))}
        </Timeline>

        <div className="mt-8 border-t border-border pt-5">
          <p className="text-sm text-muted-foreground">
            Looking for exact rules and payout math? Read the{" "}
            <Link
              href="/docs"
              className="font-medium text-primary underline underline-offset-4 hover:text-primary/80"
            >
              full Docs
            </Link>
            .
          </p>
        </div>
      </div>
    </section>
  );
}
