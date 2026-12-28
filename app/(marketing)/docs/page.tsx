import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import {
  defaultMetadata,
  ogMetadata,
  twitterMetadata,
} from "@/app/shared-metadata";
import { Breadcrumbs } from "@/components/content/breadcrumbs";
import { JsonLd } from "@/components/seo/json-ld";
import {
  DepotButtonLabel,
  DepotCourse,
  depotOutlineAdaptiveBtnClass,
  depotPrimaryBtnClass,
} from "@/components/marketing/depot-primitives";
import { env } from "@/env.mjs";
import { getDocPosts } from "@/lib/content/utils";
import { buildDocsDirectoryJsonLd } from "@/lib/seo/json-ld";
import { cn } from "@/lib/utils";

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
  const docs = getDocPosts();

  return (
    <>
      <JsonLd
        data={buildDocsDirectoryJsonLd(env.NEXT_PUBLIC_APP_URL, docs.length)}
      />
      <DepotCourse tone="calico" seamTop={false} className="py-10 sm:py-14">
        <div className="mx-auto w-full max-w-4xl">
          <Breadcrumbs
            items={[
              { label: "Home", href: "/" },
              { label: "Docs" },
            ]}
          />
          <h1 className="depot-display text-4xl font-extrabold leading-none text-[var(--depot-calico-ink)] sm:text-5xl">
            Technical Documentation
          </h1>
          <p className="mt-4 max-w-[65ch] text-base leading-relaxed text-[var(--depot-calico-muted)] sm:text-lg">
            New to MitiMara? Start with the plain-English{" "}
            <Link
              href="/blog"
              className="font-bold text-[var(--depot-green)] underline underline-offset-4 hover:opacity-80"
            >
              Blog &amp; Field Guides
            </Link>
            , then see real plantings on the live{" "}
            <Link
              href="/trees"
              className="font-bold text-[var(--depot-green)] underline underline-offset-4 hover:opacity-80"
            >
              Trees Map
            </Link>
            . The pages below are the exact rules behind those trees — camera
            limits, quorum numbers, pot splits, and payout ceilings — for
            evaluators, Stewards, and anyone who wants the fine print.
          </p>
        </div>
      </DepotCourse>

      <DepotCourse tone="prose" seamTop={false} className="py-10 sm:py-14">
        <div className="mx-auto w-full max-w-4xl">
          <ul className="m-0 grid list-none gap-5 p-0">
            {docs.map((doc) => (
              <li
                key={doc.slug}
                className="flex flex-col justify-between gap-4 border border-[#0e3a2e]/25 bg-[#f7f4ec] p-6 text-[var(--depot-calico-ink)] dark:border-[#ffd200]/30 dark:bg-[#09271f]/65 dark:text-[var(--depot-on-green)]"
              >
                <div>
                  <h2 className="depot-display text-2xl font-bold leading-tight">
                    {doc.metadata.title}
                  </h2>
                  {doc.metadata.category ? (
                    <p className="depot-label mt-2 text-xs font-bold uppercase tracking-[0.08em] text-[var(--depot-calico-muted)] dark:text-[var(--depot-on-green-muted)]">
                      {doc.metadata.category}
                    </p>
                  ) : null}
                  <p className="mt-2 max-w-[65ch] text-sm leading-relaxed text-[var(--depot-calico-muted)] dark:text-[var(--depot-on-green-muted)] sm:text-base">
                    {doc.metadata.summary}
                  </p>
                </div>
                <div>
                  <Link
                    href={`/docs/${doc.slug}`}
                    className={cn(
                      depotOutlineAdaptiveBtnClass,
                      "inline-flex items-center justify-center",
                    )}
                  >
                    <DepotButtonLabel>
                      <span>Read Documentation</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </DepotButtonLabel>
                  </Link>
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-8 flex flex-wrap items-center gap-3">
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
              href="/blog"
              className={cn(
                depotOutlineAdaptiveBtnClass,
                "inline-flex items-center justify-center",
              )}
            >
              <DepotButtonLabel>Read Field Guides</DepotButtonLabel>
            </Link>
          </div>
        </div>
      </DepotCourse>
    </>
  );
}
