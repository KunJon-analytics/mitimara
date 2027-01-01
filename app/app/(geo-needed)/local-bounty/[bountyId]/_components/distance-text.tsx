import { formatDistanceKm } from "@/lib/app/status-mappers";
import {
  isPointWithinBountyBoundary,
  type BountyBoundaryGeoJson,
} from "@/lib/geo/boundary";
import { isWithinEvent, WithinEventParams } from "@/lib/local-bounty/utils";

const DistanceText = (props: {
  params: WithinEventParams;
  boundaryGeoJson?: BountyBoundaryGeoJson | null;
}) => {
  if (props.boundaryGeoJson) {
    const boundaryCheck = isPointWithinBountyBoundary({
      lat: props.params.userLat,
      lng: props.params.userLng,
      centerLatitude: props.params.eventLat,
      centerLongitude: props.params.eventLng,
      radius: props.params.eventRadius,
      boundaryGeoJson: props.boundaryGeoJson,
    });
    const distanceLabel =
      formatDistanceKm(boundaryCheck.distanceOutsideKm) ?? "0.00 km";
    const text = boundaryCheck.withinBoundary
      ? "You are within this Local Bounty territory. Trees you plant and verify here count toward this Local Bounty."
      : `You are ${distanceLabel} outside this Local Bounty territory. Move inside this Local Bounty territory to plant and verify Trees for this Local Bounty.`;

    return (
      <p className="text-xs leading-relaxed text-muted-foreground">{text}</p>
    );
  }

  const data = isWithinEvent(props.params);
  const distanceLabel =
    formatDistanceKm(data.distanceFromEventCenter) ?? "0.00 km";

  const text = data.withinEvent
    ? "You are within this Local Bounty's radius. Trees you plant and verify here count toward this Local Bounty."
    : `You are ${distanceLabel} from the Local Bounty center. Move within the Local Bounty radius to plant and verify Trees for this Local Bounty.`;

  return (
    <p className="text-xs leading-relaxed text-muted-foreground">{text}</p>
  );
};

export default DistanceText;
