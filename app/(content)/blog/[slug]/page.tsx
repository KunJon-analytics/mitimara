import { notFound } from "next/navigation";
import { type Metadata } from "next";

import { getBlogPosts } from "@/lib/content/utils";
import { CustomMDX } from "@/components/content/mdx";
import {
  defaultMetadata,
  ogMetadata,
  twitterMetadata,
} from "@/app/shared-metadata";
import { env } from "@/env.mjs";
import { JsonLd } from "@/components/seo/json-ld";
import { buildBlogPostingJsonLd } from "@/lib/seo/json-ld";
import { blogComponents } from "@/content/blog/snippets";
import { BackButton } from "@/components/content/back-button";
import { Breadcrumbs } from "@/components/content/breadcrumbs";
import { RelatedGuidesCta } from "@/components/content/related-guides-cta";

type ContentPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({
  params,
}: ContentPageProps): Promise<Metadata | undefined> {
  const slug = (await params).slug;
  const blogPosts = getBlogPosts().find((post) => post.slug === slug);
  if (!blogPosts) {
    return;
  }
  const {
    metadata: {
      title,
      summary: description,
      publishedAt: publishedTime,
      image,
    },
  } = blogPosts;

  const ogImage = `${
    env.NEXT_PUBLIC_APP_URL
  }/api/og/post?title=${encodeURIComponent(
    title
  )}&description=${encodeURIComponent(description)}&image=${
    image ? image : ""
  }`;

  return {
    ...defaultMetadata,
    title,
    description,
    alternates: {
      canonical: `/blog/${slug}`,
    },
    openGraph: {
      ...ogMetadata,
      title,
      description,
      type: "article",
      publishedTime,
      url: `${env.NEXT_PUBLIC_APP_URL}/blog/${slug}`,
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
  const blogPosts = getBlogPosts().find((post) => post.slug === slug);

  if (!blogPosts) {
    notFound();
  }

  return (
    <>
      <JsonLd
        data={buildBlogPostingJsonLd(env.NEXT_PUBLIC_APP_URL, {
          slug,
          title: blogPosts.metadata.title,
          summary: blogPosts.metadata.summary,
          publishedAt: blogPosts.metadata.publishedAt,
          updatedAt: blogPosts.metadata.updatedAt,
          image: blogPosts.metadata.image,
        })}
      />
      <Breadcrumbs
        tone="adaptive"
        items={[
          { label: "Home", href: "/" },
          { label: "Blog", href: "/blog" },
          { label: blogPosts.metadata.title },
        ]}
      />
      <BackButton href="/blog" />
      <CustomMDX source={blogPosts.content} components={blogComponents} />
      <RelatedGuidesCta currentSlug={slug} />
    </>
  );
}

export async function generateStaticParams() {
  const blogPosts = getBlogPosts();

  return blogPosts.map((post) => ({
    slug: post.slug,
  }));
}

export const dynamicParams = false;
