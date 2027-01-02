import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import {
  defaultMetadata,
  ogMetadata,
  twitterMetadata,
} from "@/app/shared-metadata";
import { Breadcrumbs } from "@/components/content/breadcrumbs";
import { DocsDirectory } from "@/components/marketing/docs-directory";
import { JsonLd } from "@/components/seo/json-ld";
import { Button } from "@/components/ui/button";
import { env } from "@/env.mjs";
import { extractDocHeadings, getDocPosts } from "@/lib/content/utils";
import { buildDocsDirectoryJsonLd } from "@/lib/seo/json-ld";

const docsTitle = "Technical Documentation";
const docsDescription =
  "Exact verification, economy, bounty, policing, and Pi payment rules for MitiMara on Pi Mainnet.";
const docsOgImage = `/api/og?title=${encodeURIComponent(docsTitle)}&description=${encodeURIComponent(docsDescription)}`;
const baseUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");

export const metadata: Metadata = {
  ...defaultMetadata,
  title: docsTitle,
  description: docsDescription,
  alternates: {
    canonical: "/docs",
  },
  openGraph: {
    ...ogMetadata,
    title: docsTitle,
    description: docsDescription,
    url: `${baseUrl}/docs`,
    images: [docsOgImage],
  },
  twitter: {
    ...twitterMetadata,
    title: docsTitle,
    description: docsDescription,
    images: [docsOgImage],
  },
};

export default function DocsPage() {
  const docs = getDocPosts().map((doc) => ({
    slug: doc.slug,
    title: doc.metadata.title,
    summary: doc.metadata.summary,
    category: doc.metadata.category,
    headings: extractDocHeadings(doc.content),
  }));

  return (
    <section className="bg-background">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-10 px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <JsonLd
          data={buildDocsDirectoryJsonLd(env.NEXT_PUBLIC_APP_URL, docs.length)}
        />
        <div className="flex flex-col gap-4">
          <Breadcrumbs
            items={[
              { label: "Home", href: "/" },
              { label: "Docs" },
            ]}
          />
          <h1 className="font-serif text-4xl font-semibold leading-tight tracking-tight text-foreground sm:text-5xl">
            Technical Documentation
          </h1>
          <p className="max-w-[65ch] text-base leading-relaxed text-muted-foreground sm:text-lg">
            New to MitiMara? Start with the plain-English{" "}
            <Link
              href="/blog"
              className="font-medium text-primary underline underline-offset-4 hover:text-primary/80"
            >
              Blog &amp; Field Guides
            </Link>
            , then see real plantings on the live{" "}
            <Link
              href="/trees"
              className="font-medium text-primary underline underline-offset-4 hover:text-primary/80"
            >
              Trees Map
            </Link>
            . The pages below are the exact rules behind those trees for
            evaluators, Stewards, and anyone who wants the fine print.
          </p>
        </div>

        <DocsDirectory docs={docs} />

        <div className="flex flex-wrap items-center gap-3">
          <Button asChild>
            <Link href="/trees">
              Explore Live Trees
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/blog">Read Field Guides</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
