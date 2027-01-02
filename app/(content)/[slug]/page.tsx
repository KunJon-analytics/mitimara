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
import { JsonLd } from "@/components/seo/json-ld";
import { Button } from "@/components/ui/button";
import { buildBreadcrumbJsonLd } from "@/lib/seo/json-ld";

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
        className="not-prose mt-12 flex flex-col gap-4 border-t border-border pt-8 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex flex-col gap-1">
          <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
            See live proof on Pi Mainnet
          </h2>
          <p className="text-sm text-muted-foreground">
            Inspect geotagged Trees and open public Revenue Pots.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button asChild>
            <Link href="/trees">
              Explore Live Trees
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
          <Link
            href="/revenue-pots"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            Open Pi Pools
            <ArrowRight className="size-4" aria-hidden="true" />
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
