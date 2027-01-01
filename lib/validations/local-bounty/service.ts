import type { BountyBoundaryGeoJson } from "@/lib/geo/boundary";
import type { BountyHuntDetail } from "@/lib/queries/types";
import type { LocalBountyMode } from "@/lib/local-bounty/utils";

export type GetBountyHuntDetail = BountyHuntDetail | null;

export type BountyHuntModalParam = {
  id: string;
  title: string;
  startDate: Date;
  endDate: Date;
  description: string | null;
  location: string | null;
  radius: number;
  centerLongitude: number;
  centerLatitude: number;
  totalBounty: number;
  mode?: LocalBountyMode;
  bountyClaimed?: number;
  boundaryGeoJson?: BountyBoundaryGeoJson | null;
  h3Resolution?: number | null;
  h3CoverageCount?: number;
};
