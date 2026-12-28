import { notFound } from "next/navigation";
import { type Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { getDocPosts } from "@/lib/content/utils";
import { CustomMDX } from "@/components/content/mdx";
import {
  defaultMetadata,
  ogMetadata,
  twitterMetadata,
} from "@/app/shared-metadata";
import { env } from "@/env.mjs";
import { JsonLd } from "@/components/seo/json-ld";
import { buildDocArticleJsonLd } from "@/lib/seo/json-ld";
import { BackButton } from "@/components/content/back-button";
import { Breadcrumbs } from "@/components/content/breadcrumbs";
import {
  DepotButtonLabel,
  depotOutlineAdaptiveBtnClass,
  depotPrimaryBtnClass,
} from "@/components/marketing/depot-primitives";
import { cn } from "@/lib/utils";

type DocPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({
  params,
}: DocPageProps): Promise<Metadata | undefined> {
  const slug = (await params).slug;
  const doc = getDocPosts().find((post) => post.slug === slug);
  if (!doc) {
    return;
  }
  const {
    metadata: { title, summary: description, publishedAt: publishedTime, image },
  } = doc;

  const baseUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
  const ogImage = `${baseUrl}/api/og?title=${encodeURIComponent(
    title,
  )}&description=${encodeURIComponent(description)}&image=${
    image ? image : ""
  }`;

  return {
    ...defaultMetadata,
    title,
    description,
    alternates: {
      canonical: `/docs/${slug}`,
    },
    openGraph: {
      ...ogMetadata,
      title,
      description,
      type: "article",
      publishedTime,
      url: `${baseUrl}/docs/${slug}`,
      images: [
        {
          url: ogImage,
        },
      ],
    },
    twitter: {
      ...twitterMetadata,
      title,
      description,
      images: [ogImage],
    },
  };
}

export default async function DocPage({ params }: DocPageProps) {
  const slug = (await params).slug;
  const allDocs = getDocPosts();
  const doc = allDocs.find((post) => post.slug === slug);

  if (!doc) {
    notFound();
  }

  const index = allDocs.findIndex((post) => post.slug === slug);
  const prevDoc = index > 0 ? allDocs[index - 1] : undefined;
  const nextDoc =
    index >= 0 && index < allDocs.length - 1 ? allDocs[index + 1] : undefined;
  const siblingDocs = allDocs.filter((post) => post.slug !== slug);

  return (
    <>
      <JsonLd
        data={buildDocArticleJsonLd(env.NEXT_PUBLIC_APP_URL, {
          slug,
          title: doc.metadata.title,
          summary: doc.metadata.summary,
          publishedAt: doc.metadata.publishedAt,
          image: doc.metadata.image,
          category: doc.metadata.category,
        })}
      />
      <Breadcrumbs
        tone="adaptive"
        items={[
          { label: "Home", href: "/" },
          { label: "Docs", href: "/docs" },
          { label: doc.metadata.title },
        ]}
      />
      <BackButton href="/docs">Back to Docs</BackButton>
      <CustomMDX source={doc.content} />

      <section
        aria-label="More technical documentation"
        className="not-prose mt-12 border-t-2 border-dashed border-[#0e3a2e]/25 pt-8 dark:border-[#ffd200]/30"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="depot-display text-2xl font-extrabold text-[var(--depot-calico-ink)] dark:text-[var(--depot-yellow)]">
              Keep Reading the Rules
            </h2>
            <p className="mt-1 text-sm text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)]">
              Sibling reference pages, then live proof on Pi Mainnet.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/trees"
              className={cn(
                depotPrimaryBtnClass,
                "inline-flex items-center justify-center",
              )}
            >
              <DepotButtonLabel>
                <span>Explore Live Trees</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </DepotButtonLabel>
            </Link>
            <Link
              href="/revenue-pots"
              className={cn(
                depotOutlineAdaptiveBtnClass,
                "inline-flex items-center justify-center",
              )}
            >
              <DepotButtonLabel>Open Revenue Pots</DepotButtonLabel>
            </Link>
          </div>
        </div>

        {(prevDoc || nextDoc) && (
          <nav
            aria-label="Previous and next documentation"
            className="mt-6 flex flex-wrap items-center gap-3"
          >
            {prevDoc ? (
              <Link
                href={`/docs/${prevDoc.slug}`}
                className={cn(
                  depotOutlineAdaptiveBtnClass,
                  "inline-flex items-center justify-center",
                )}
              >
                <DepotButtonLabel>Previous: {prevDoc.metadata.title}</DepotButtonLabel>
              </Link>
            ) : null}
            {nextDoc ? (
              <Link
                href={`/docs/${nextDoc.slug}`}
                className={cn(
                  depotOutlineAdaptiveBtnClass,
                  "inline-flex items-center justify-center",
                )}
              >
                <DepotButtonLabel>Next: {nextDoc.metadata.title}</DepotButtonLabel>
              </Link>
            ) : null}
          </nav>
        )}

        {siblingDocs.length > 0 ? (
          <ul className="m-0 mt-6 grid list-none gap-3 p-0 sm:grid-cols-2">
            {siblingDocs.map((sibling) => (
              <li key={sibling.slug}>
                <Link
                  href={`/docs/${sibling.slug}`}
                  className="depot-label inline-flex items-center gap-1 text-xs font-bold text-[var(--depot-green)] underline-offset-4 hover:underline dark:text-[var(--depot-yellow)]"
                >
                  <span>{sibling.metadata.title}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </>
  );
}

export async function generateStaticParams() {
  const docs = getDocPosts();

  return docs.map((doc) => ({
    slug: doc.slug,
  }));
}

export const dynamicParams = false;
