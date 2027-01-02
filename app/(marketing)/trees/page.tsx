import type { Metadata } from "next";

import {
  defaultMetadata,
  ogMetadata,
  twitterMetadata,
} from "@/app/shared-metadata";
import { JsonLd } from "@/components/seo/json-ld";
import { getTreesInitialView } from "@/config/map";
import { treeLogicConfig } from "@/config/rules";
import { env } from "@/env.mjs";
import {
  getLivingGridResolutionForZoom,
  type LivingGridCellItem,
} from "@/lib/geo/living-grid";
import { getLivingGridCells, getSiteStats, getTrees } from "@/lib/queries";
import type { TreeMapItemWithDistance } from "@/lib/queries/types";
import { buildTreesDirectoryJsonLd } from "@/lib/seo/json-ld";
import { PublicTreesContent } from "./_components/public-trees-content";

export const revalidate = 300;

const title = "Live Trees Map";
const description = `Explore real trees planted and checked by neighbors on Pi Mainnet. Filter by status, open live photos and pinned locations, or find trees within ${treeLogicConfig.maxVerifierDistance} km to check in person.`;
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
    canonical: "/trees",
  },
  openGraph: {
    ...ogMetadata,
    title,
    description,
    url: new URL("/trees", env.NEXT_PUBLIC_APP_URL).toString(),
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
  const [trees, siteStats] = await Promise.all([
    getTrees({ limit: 24 }).catch((error: unknown) => {
      console.error("PUBLIC_TREES_LOAD_ERROR", error);
      return [] as TreeMapItemWithDistance[];
    }),
    getSiteStats(),
  ]);
  const initialView = getTreesInitialView({ trees });
  const initialGridResolution = getLivingGridResolutionForZoom(
    initialView.zoom,
  );
  const initialGridCells = await getLivingGridCells({
    resolution: initialGridResolution,
    limit: 200,
  })
    .then((result) => result.cells)
    .catch((error: unknown) => {
      console.error("PUBLIC_TREES_GRID_LOAD_ERROR", error);
      return [] as LivingGridCellItem[];
    });

  const {
    activeCountries,
    treesSubmitted,
    treesPublicListed,
    treesConfirmedPlanting,
  } = siteStats;

  return (
    <>
      <JsonLd
        data={buildTreesDirectoryJsonLd(
          env.NEXT_PUBLIC_APP_URL,
          treesPublicListed,
        )}
      />
      <PublicTreesContent
        trees={trees}
        initialGridCells={initialGridCells}
        activeCountries={activeCountries}
        treesSubmitted={treesSubmitted}
        treesPublicListed={treesPublicListed}
        treesConfirmedPlanting={treesConfirmedPlanting}
      />
    </>
  );
}
