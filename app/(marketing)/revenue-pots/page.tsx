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

const title = "Revenue Pots";
const description =
  "Explore how MitiMara shares revenue from Pi donations, subscriptions, and future initiatives to support tree planting and verification.";

export const revalidate = 7200;

const ogImage = `/api/og?title=${encodeURIComponent(title)}&description=${encodeURIComponent(description)}`;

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
    images: [ogImage],
  },
};

export default async function RevenuePotsPage() {
  return (
    <div className="flex w-full flex-col">
      <JsonLd
        data={buildBreadcrumbJsonLd(env.NEXT_PUBLIC_APP_URL, [
          { name: "Home", path: "/" },
          { name: "Revenue Pots", path: "/revenue-pots" },
        ])}
      />
      <Pots />
      <CTA />
    </div>
  );
}
