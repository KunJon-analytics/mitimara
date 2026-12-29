import type { Metadata } from "next";
import { Suspense } from "react";

import {
  defaultMetadata,
  ogMetadata,
  twitterMetadata,
} from "@/app/shared-metadata";
import { PiProvider } from "@/components/providers/pi-provider";
import { JsonLd } from "@/components/seo/json-ld";
import { env } from "@/env.mjs";
import { buildBreadcrumbJsonLd } from "@/lib/seo/json-ld";
import { DonateHero } from "./_components/donate-hero";
import { ImpactStats } from "./_components/impact-stats";
import { PointsSystemExplainer } from "./_components/points-system-explainer";
import { TransparencySection } from "./_components/transparency-section";
import { DonationOptions } from "./_components/donation-options";
import { DepotCourse } from "@/components/marketing/depot-primitives";

export const revalidate = 18000;

const donateTitle = "Fund Real Trees With Pi";
const donateDescription =
  "Support real tree planting on Pi Mainnet. Every one-time Pi donation splits 100% across four open pools: 70% Planter and Verifier Rewards, 5% Community Policing, 5% Referrals, and 20% Platform Development.";
const donateOgImage = `/api/og?title=${encodeURIComponent(donateTitle)}&description=${encodeURIComponent(donateDescription)}`;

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
    images: [donateOgImage],
  },
};

export default function DonatePage() {
  return (
    <>
      <div className="flex w-full flex-col">
        <JsonLd
        data={buildBreadcrumbJsonLd(env.NEXT_PUBLIC_APP_URL, [
          { name: "Home", path: "/" },
          { name: "Donate", path: "/donate" },
        ])}
      />
      <DonateHero />

      <Suspense fallback={<ImpactStatsSkeleton />}>
        <ImpactStats />
      </Suspense>

      <PointsSystemExplainer />

      <DonationOptions />

        <TransparencySection />
      </div>
      <PiProvider />
    </>
  );
}

function ImpactStatsSkeleton() {
  return (
    <DepotCourse tone="green" className="py-8 sm:py-10">
      <div className="flex items-center justify-between pb-5">
        <div className="h-4 w-44 animate-pulse bg-[#ffd200]/25" />
        <div className="h-4 w-28 animate-pulse bg-[#f2efe6]/20" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="border border-[#ffd200]/30 bg-[#09271f]/55 px-4 py-4 sm:px-5 sm:py-5"
          >
            <div className="h-9 w-20 animate-pulse bg-[#ffd200]/25" />
            <div className="mt-2 h-3.5 w-24 animate-pulse bg-[#f2efe6]/20" />
          </div>
        ))}
      </div>
    </DepotCourse>
  );
}
