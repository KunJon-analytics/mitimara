import type { Metadata } from "next";

import {
  defaultMetadata,
  ogMetadata,
  twitterMetadata,
} from "@/app/shared-metadata";
import { JsonLd } from "@/components/seo/json-ld";
import { treeLogicConfig } from "@/config/rules";
import { env } from "@/env.mjs";
import { getSiteStats, getTrees } from "@/lib/queries";
import { buildTreesDirectoryJsonLd } from "@/lib/seo/json-ld";
import { PublicTreesContent } from "./_components/public-trees-content";

export const revalidate = 300;

const title = "Live Trees Map";
const description = `Explore real trees planted and checked by neighbors on Pi Mainnet. Filter by status, open live photos and pinned locations, or find trees within ${treeLogicConfig.maxVerifierDistance} km to check in person.`;
const ogImage = `/api/og?title=${encodeURIComponent(title)}&description=${encodeURIComponent(description)}`;

export const metadata: Metadata = {
  ...defaultMetadata,
  title,
  description,
  alternates: {
    canonical: "/trees",
  },
  openGraph: {
    ...ogMetadata,
    title,
    description,
    images: [ogImage],
  },
  twitter: {
    ...twitterMetadata,
    title,
    description,
    images: [ogImage],
  },
};

export default async function PublicTreesPage() {
  let trees: Awaited<ReturnType<typeof getTrees>> = [];
  try {
    trees = await getTrees({ limit: 500 });
  } catch (error) {
    console.error("PUBLIC_TREES_LOAD_ERROR", error);
  }

  const { activeCountries, treesSubmitted } = await getSiteStats();

  return (
    <>
      <JsonLd
        data={buildTreesDirectoryJsonLd(env.NEXT_PUBLIC_APP_URL, trees.length)}
      />
      <PublicTreesContent
        trees={trees}
        activeCountries={activeCountries}
        treesSubmitted={treesSubmitted}
      />
    </>
  );
}
