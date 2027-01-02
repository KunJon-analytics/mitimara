import { formatDistanceKm } from "@/lib/app/status-mappers";
import {
  isPointWithinBountyBoundary,
  type BountyBoundaryCheckParams,
} from "@/lib/geo/boundary";

export type BountyLocationEligibility = Readonly<{
  withinBoundary: boolean;
  distanceFromCenterKm: number;
  distanceOutsideKm: number;
  distanceLabel: string;
  outsideDistanceLabel: string;
  summary: string;
}>;

export function evaluateBountyLocationEligibility(
  params: BountyBoundaryCheckParams,
): BountyLocationEligibility {
  const check = isPointWithinBountyBoundary(params);
  const distanceLabel =
    formatDistanceKm(check.distanceFromCenterKm) ?? "0.00 km";
  const outsideDistanceLabel =
    formatDistanceKm(check.distanceOutsideKm) ?? "0.00 km";
  const summary = check.withinBoundary
    ? `You are inside this Local Bounty · ${distanceLabel} from the center. Trees planted and verified here count toward this Local Bounty.`
    : `You are ${outsideDistanceLabel} outside this Local Bounty territory. Move inside its territory to plant and verify Trees for this Local Bounty.`;

  return {
    ...check,
    distanceLabel,
    outsideDistanceLabel,
    summary,
  };
}
