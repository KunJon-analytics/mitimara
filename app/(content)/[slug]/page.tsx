import { notFound } from "next/navigation";
import { type Metadata } from "next";

import { getContentPosts } from "@/lib/content/utils";
import { CustomMDX } from "@/components/content/mdx";
import {
  defaultMetadata,
  ogMetadata,
  twitterMetadata,
} from "@/app/shared-metadata";
import { env } from "@/env.mjs";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Breadcrumbs } from "@/components/content/breadcrumbs";
import {
  DepotButtonLabel,
  depotOutlineAdaptiveBtnClass,
  depotPrimaryBtnClass,
} from "@/components/marketing/depot-primitives";
import { JsonLd } from "@/components/seo/json-ld";
import { buildBreadcrumbJsonLd } from "@/lib/seo/json-ld";
import { cn } from "@/lib/utils";

type ContentPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({
  params,
}: ContentPageProps): Promise<Metadata | undefined> {
  const slug = (await params).slug;
  const contentPost = getContentPosts().find((post) => post.slug === slug);
  if (!contentPost) {
    return;
  }
  const {
    metadata: {
      title,
      summary: description,
      // publishedAt: publishedTime,
      image,
    },
  } = contentPost;

  const ogImage = `${env.NEXT_PUBLIC_APP_URL}/api/og?title=${encodeURIComponent(
    title
  )}&description=${encodeURIComponent(description)}&image=${
    image ? image : ""
  }`;

  return {
    ...defaultMetadata,
    title,
    description,
    alternates: {
      canonical: `/${slug}`,
    },
    openGraph: {
      ...ogMetadata,
      title,
      description,
      // type: "website",
      // publishedTime,
      url: `${env.NEXT_PUBLIC_APP_URL}/${slug}`,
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

export default async function ContentPage({ params }: ContentPageProps) {
  const slug = (await params).slug;
  const contentPost = getContentPosts().find((post) => post.slug === slug);

  if (!contentPost) {
    notFound();
  }

  return (
    <>
      <JsonLd
        data={buildBreadcrumbJsonLd(env.NEXT_PUBLIC_APP_URL, [
          { name: "Home", path: "/" },
          { name: contentPost.metadata.title, path: `/${slug}` },
        ])}
      />
      <Breadcrumbs
        tone="adaptive"
        items={[
          { label: "Home", href: "/" },
          { label: contentPost.metadata.title },
        ]}
      />
      <CustomMDX source={contentPost.content} />
      <section
        aria-label="Explore MitiMara"
        className="not-prose mt-12 flex flex-col gap-4 border-t-2 border-dashed border-[#0e3a2e]/25 pt-8 sm:flex-row sm:items-center sm:justify-between dark:border-[#ffd200]/30"
      >
        <div>
          <h2 className="depot-display text-2xl font-extrabold text-[var(--depot-calico-ink)] dark:text-[var(--depot-yellow)]">
            See Live Proof on Pi Mainnet
          </h2>
          <p className="mt-1 text-sm text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)]">
            Inspect geotagged Trees and open public Revenue Pots.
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
      </section>
    </>
  );
}

export async function generateStaticParams() {
  const contentPosts = getContentPosts();

  return contentPosts.map((post) => ({
    slug: post.slug,
  }));
}

export const dynamicParams = false;
