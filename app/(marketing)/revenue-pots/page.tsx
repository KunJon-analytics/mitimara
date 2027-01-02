import type { Metadata } from "next";

import {
  defaultMetadata,
  ogMetadata,
  twitterMetadata,
} from "@/app/shared-metadata";
import { JsonLd } from "@/components/seo/json-ld";
import { env } from "@/env.mjs";
import { buildBreadcrumbJsonLd } from "@/lib/seo/json-ld";
import Pots from "./_components/pots";
import CTA from "./_components/cta";

const title = "Open Pi Pools";
const description =
  "See live balances in MitiMara's four open Pi pools, the 100% 70/5/5/20 split, and the current 28-day payout cycle on Pi Mainnet.";

export const revalidate = 7200;

const ogImage = {
  url: `/api/og?title=${encodeURIComponent(title)}&description=${encodeURIComponent(description)}`,
  width: 1200,
  height: 630,
  alt: title,
};

export const metadata: Metadata = {
  ...defaultMetadata,
  title,
  description,
  alternates: {
    canonical: "/revenue-pots",
  },
  twitter: {
    ...twitterMetadata,
    title,
    description,
    images: [ogImage],
  },
  openGraph: {
    ...ogMetadata,
    title,
    description,
    url: new URL("/revenue-pots", env.NEXT_PUBLIC_APP_URL).toString(),
    images: [ogImage],
  },
};

export default async function RevenuePotsPage() {
  return (
    <div className="flex w-full flex-col">
      <JsonLd
        data={buildBreadcrumbJsonLd(env.NEXT_PUBLIC_APP_URL, [
          { name: "Home", path: "/" },
          { name: "Open Pi Pools", path: "/revenue-pots" },
        ])}
      />
      <Pots />
      <CTA />
    </div>
  );
}
