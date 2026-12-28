import { Rss } from "lucide-react";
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
import {
  DepotButtonLabel,
  DepotCourse,
  depotOutlineAdaptiveBtnClass,
} from "@/components/marketing/depot-primitives";
import { cn } from "@/lib/utils";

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
    <DepotCourse tone="prose" seamTop={false} className="py-10 sm:py-14">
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
          <Button
            variant="outline"
            size="icon"
            asChild
            className="h-10 w-10 rounded-none border-[1.5px] border-[var(--depot-green)] bg-transparent text-[var(--depot-green)] shadow-none hover:bg-[var(--depot-green)] hover:text-[var(--depot-yellow)] dark:border-[var(--depot-yellow)] dark:text-[var(--depot-yellow)] dark:hover:bg-[var(--depot-yellow)] dark:hover:text-[var(--depot-yellow-ink)]"
          >
            <a href="/blog/feed.xml" target="_blank" rel="noreferrer">
              <Rss className="h-4 w-4" />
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
            <p className="max-w-[65ch] text-sm leading-relaxed text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)] sm:text-base">
              {post.metadata.summary}
            </p>
            <div>
              <Link
                href={`/blog/${post.slug}`}
                className={cn(
                  depotOutlineAdaptiveBtnClass,
                  "inline-flex items-center justify-center"
                )}
              >
                <DepotButtonLabel>Read Guide</DepotButtonLabel>
              </Link>
            </div>
          </Timeline.Article>
        ))}
      </Timeline>

      <div className="mt-8 border-t border-dashed border-[var(--depot-green)]/25 pt-5 dark:border-[#ffd200]/25">
        <p className="text-sm text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)]">
          Looking for exact rules and payout math? Read the{" "}
          <Link
            href="/docs"
            className="font-semibold text-[var(--depot-green)] underline underline-offset-4 hover:opacity-80 dark:text-[var(--depot-yellow)]"
          >
            full Docs
          </Link>
          .
        </p>
      </div>
    </DepotCourse>
  );
}
