import type { Metadata } from "next";
import { Suspense } from "react";

import { defaultMetadata, ogMetadata } from "@/app/shared-metadata";
import { JsonLd } from "@/components/seo/json-ld";
import { env } from "@/env.mjs";
import { buildHomeJsonLd } from "@/lib/seo/json-ld";
import { FAQs } from "@/components/marketing/home/faqs";
import { Hero } from "@/components/marketing/home/hero";
import {
  AccountabilitySkeleton,
  HomeAccountability,
} from "@/components/marketing/home/home-accountability";
import HowItWorks from "@/components/marketing/home/how-it-works";
import MaraSpotlight from "@/components/marketing/home/mara-spotlight";
import { RecentVerifiedTrees } from "@/components/marketing/home/recent-verified-trees";
import { Stats } from "@/components/marketing/home/stats";
import StatsSkeleton from "@/components/marketing/home/stats-skeleton";

export const revalidate = 18000;

export const metadata: Metadata = {
  ...defaultMetadata,
  alternates: {
    canonical: "/",
  },
  openGraph: {
    ...ogMetadata,
    url: new URL("/", env.NEXT_PUBLIC_APP_URL).toString(),
  },
};

export default async function Home() {
  return (
    <div className="flex w-full flex-col">
      <JsonLd data={buildHomeJsonLd(env.NEXT_PUBLIC_APP_URL)} />
      <Hero />
      <Suspense fallback={<StatsSkeleton />}>
        <Stats />
      </Suspense>
      <HowItWorks />
      <Suspense fallback={<AccountabilitySkeleton />}>
        <HomeAccountability />
      </Suspense>
      <Suspense fallback={null}>
        <RecentVerifiedTrees />
      </Suspense>
      <MaraSpotlight />
      <FAQs />
    </div>
  );
}
