import { notFound } from "next/navigation";
import { type Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ChevronDown } from "lucide-react";

import {
  extractDocHeadings,
  formatDate,
  getDocPosts,
} from "@/lib/content/utils";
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
  const headings = extractDocHeadings(doc.content);
  const readingContent = doc.content.replace(/^#\s+.*(?:\r?\n)+/, "");
  const updatedAt = doc.metadata.updatedAt ?? doc.metadata.publishedAt;
  const updatedLabel = updatedAt ? formatDate(updatedAt) : null;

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
      <div className="relative left-1/2 w-full -translate-x-1/2 lg:w-[min(72rem,calc(100vw-2rem))] lg:max-w-none">
        <div className="not-prose">
          <Breadcrumbs
            tone="adaptive"
            items={[
              { label: "Home", href: "/" },
              { label: "Docs", href: "/docs" },
              { label: doc.metadata.title },
            ]}
          />
          <BackButton href="/docs">Back to Docs</BackButton>
        </div>

        <div className="grid gap-8 lg:grid-cols-[13rem_minmax(0,1fr)] lg:justify-center xl:grid-cols-[13rem_minmax(0,68ch)_13rem] xl:gap-10">
          <aside className="not-prose hidden lg:block" aria-label="All docs">
            <nav
              aria-label="All documentation"
              className="sticky top-24 flex flex-col gap-3"
            >
              <p className="text-xs font-medium text-muted-foreground">
                All docs
              </p>
              <ul className="flex flex-col gap-1 border-l border-border">
                {allDocs.map((item) => {
                  const active = item.slug === slug;
                  return (
                    <li key={item.slug}>
                      <Link
                        href={`/docs/${item.slug}`}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "-ml-px block border-l-2 py-1.5 pl-3 text-sm leading-snug transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                          active
                            ? "border-primary bg-accent font-medium text-foreground"
                            : "border-transparent text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {item.metadata.title}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
          </aside>

          <div className="min-w-0">
            <div className="not-prose mb-6 flex flex-col gap-2">
              <details className="group rounded-lg border border-border bg-card px-4 lg:hidden">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-3 text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background [&::-webkit-details-marker]:hidden">
                  <span>All docs</span>
                  <ChevronDown
                    className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <ul className="flex flex-col gap-1 border-t border-border py-3">
                  {allDocs.map((item) => {
                    const active = item.slug === slug;
                    return (
                      <li key={item.slug}>
                        <Link
                          href={`/docs/${item.slug}`}
                          aria-current={active ? "page" : undefined}
                          className={cn(
                            "block rounded-md px-2 py-1.5 text-sm leading-snug focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                            active
                              ? "bg-accent font-medium text-foreground"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {item.metadata.title}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </details>

              {headings.length > 0 ? (
                <details className="group rounded-lg border border-border bg-card px-4 xl:hidden">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-3 text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background [&::-webkit-details-marker]:hidden">
                    <span>On this page</span>
                    <ChevronDown
                      className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180"
                      aria-hidden="true"
                    />
                  </summary>
                  <ul className="flex flex-col gap-1 border-t border-border py-3">
                    {headings.map((heading) => (
                      <li key={heading.id}>
                        <a
                          href={`#${heading.id}`}
                          className={cn(
                            "block rounded-md py-1.5 text-sm leading-snug text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                            heading.level === 2 ? "pl-2" : "pl-5 text-xs",
                          )}
                        >
                          {heading.text}
                        </a>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </div>

            <div className="min-w-0 max-w-[68ch]">
              <header className="not-prose mb-8 border-b border-border pb-6">
                <h1 className="font-serif text-4xl font-semibold leading-tight tracking-tight text-foreground sm:text-5xl">
                  {doc.metadata.title}
                </h1>
                <p className="mt-3 max-w-[65ch] text-base leading-relaxed text-muted-foreground">
                  {doc.metadata.summary}
                </p>
                {updatedLabel ? (
                  <p className="mt-3 text-xs font-medium text-muted-foreground tabular-nums">
                    Last updated{" "}
                    <time dateTime={updatedAt}>{updatedLabel}</time>
                  </p>
                ) : null}
              </header>
              <CustomMDX source={readingContent} />
            </div>
          </div>

          <aside
            className="not-prose hidden xl:block"
            aria-label="On this page"
          >
            {headings.length > 0 ? (
              <nav
                aria-label="On this page"
                className="sticky top-24 flex flex-col gap-2"
              >
                <p className="text-xs font-medium text-muted-foreground">
                  On this page
                </p>
                <ul className="flex flex-col gap-1 border-l border-border">
                  {headings.map((heading) => (
                    <li key={heading.id}>
                      <a
                        href={`#${heading.id}`}
                        className={cn(
                          "-ml-px block border-l-2 border-transparent py-1 text-muted-foreground transition-colors hover:border-primary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                          heading.level === 2
                            ? "pl-3 text-sm"
                            : "pl-5 text-xs",
                        )}
                      >
                        {heading.text}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            ) : null}
          </aside>
        </div>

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
              <Link
                href="/revenue-pots"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Open Pi Pools
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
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
      </div>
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
