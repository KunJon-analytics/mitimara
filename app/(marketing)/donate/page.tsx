import type { Metadata } from "next";
import { Suspense } from "react";

import {
  defaultMetadata,
  ogMetadata,
  twitterMetadata,
} from "@/app/shared-metadata";
import { JsonLd } from "@/components/seo/json-ld";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { env } from "@/env.mjs";
import { getRecentVerifiedTrees } from "@/lib/queries";
import { buildBreadcrumbJsonLd } from "@/lib/seo/json-ld";
import { AdoptionDiscovery } from "./_components/adoption-discovery";
import { DonateHero } from "./_components/donate-hero";
import { ImpactStats } from "./_components/impact-stats";
import { PointsSystemExplainer } from "./_components/points-system-explainer";
import { TransparencySection } from "./_components/transparency-section";
import { DonationOptions } from "./_components/donation-options";

export const revalidate = 300;

const donateTitle = "Fund Real Trees With Pi";
const donateDescription =
  "Support real tree planting on Pi Mainnet. Every one-time Pi donation splits 100% across four open pools: 70% Planter and Verifier Rewards, 5% Community Policing, 5% Referrals, and 20% Platform Development.";
const donateOgImage = {
  url: `/api/og?title=${encodeURIComponent(donateTitle)}&description=${encodeURIComponent(donateDescription)}`,
  width: 1200,
  height: 630,
  alt: donateTitle,
};

export const metadata: Metadata = {
  ...defaultMetadata,
  title: donateTitle,
  description: donateDescription,
  alternates: {
    canonical: "/donate",
  },
  twitter: {
    ...twitterMetadata,
    title: donateTitle,
    description: donateDescription,
    images: [donateOgImage],
  },
  openGraph: {
    ...ogMetadata,
    title: donateTitle,
    description: donateDescription,
    url: new URL("/donate", env.NEXT_PUBLIC_APP_URL).toString(),
    images: [donateOgImage],
  },
};

export default function DonatePage() {
  return (
    <div className="flex w-full flex-col">
      <JsonLd
        data={buildBreadcrumbJsonLd(env.NEXT_PUBLIC_APP_URL, [
          { name: "Home", path: "/" },
          { name: "Donate", path: "/donate" },
        ])}
      />
      <DonateHero />

      <Suspense fallback={<AdoptionDiscovery trees={[]} />}>
        <AdoptionDiscoveryWithTrees />
      </Suspense>

      <DonationOptions />

      <Suspense fallback={<ImpactStatsSkeleton />}>
        <ImpactStats />
      </Suspense>

      <PointsSystemExplainer />

      <TransparencySection />
    </div>
  );
}

async function AdoptionDiscoveryWithTrees() {
  const trees = await getRecentVerifiedTrees(4).catch(() => []);
  return <AdoptionDiscovery trees={trees} />;
}

function ImpactStatsSkeleton() {
  return (
    <section className="border-b border-border bg-background">
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-4 w-56" />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Card key={i} className="flex flex-col gap-3 p-5">
              <Skeleton className="h-9 w-24" />
              <Skeleton className="h-4 w-28" />
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
}
