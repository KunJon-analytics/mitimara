import { evaluateBountyLocationEligibility } from "@/lib/local-bounty/location-eligibility";
import type { BountyBoundaryGeoJson } from "@/lib/geo/boundary";
import type { WithinEventParams } from "@/lib/local-bounty/utils";

const DistanceText = (props: {
  params: WithinEventParams;
  boundaryGeoJson?: BountyBoundaryGeoJson | null;
}) => {
  const eligibility = evaluateBountyLocationEligibility({
    lat: props.params.userLat,
    lng: props.params.userLng,
    centerLatitude: props.params.eventLat,
    centerLongitude: props.params.eventLng,
    radius: props.params.eventRadius,
    boundaryGeoJson: props.boundaryGeoJson ?? null,
  });

  return (
    <p className="text-xs leading-relaxed text-muted-foreground">
      {eligibility.summary}
    </p>
  );
};

export default DistanceText;
