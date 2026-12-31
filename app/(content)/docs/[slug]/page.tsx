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
import { Button } from "@/components/ui/button";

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
          updatedAt: doc.metadata.updatedAt,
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
        className="not-prose mt-12 border-t border-border pt-8"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
              Keep reading the rules
            </h2>
            <p className="text-sm text-muted-foreground">
              Sibling reference pages, then live proof on Pi Mainnet.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button asChild>
              <Link href="/trees">
                Explore Live Trees
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/revenue-pots">Open Revenue Pots</Link>
            </Button>
          </div>
        </div>

        {(prevDoc || nextDoc) && (
          <nav
            aria-label="Previous and next documentation"
            className="mt-6 flex flex-wrap items-center gap-3"
          >
            {prevDoc ? (
              <Button asChild variant="outline">
                <Link href={`/docs/${prevDoc.slug}`}>
                  Previous: {prevDoc.metadata.title}
                </Link>
              </Button>
            ) : null}
            {nextDoc ? (
              <Button asChild variant="outline">
                <Link href={`/docs/${nextDoc.slug}`}>
                  Next: {nextDoc.metadata.title}
                </Link>
              </Button>
            ) : null}
          </nav>
        )}

        {siblingDocs.length > 0 ? (
          <ul className="m-0 mt-6 grid list-none gap-3 p-0 sm:grid-cols-2">
            {siblingDocs.map((sibling) => (
              <li key={sibling.slug}>
                <Link
                  href={`/docs/${sibling.slug}`}
                  className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  <span>{sibling.metadata.title}</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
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
